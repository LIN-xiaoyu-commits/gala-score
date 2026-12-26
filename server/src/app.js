import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import {
  ApiError,
  badRequest,
  conflict,
  notFound,
  unauthorized,
} from './errors.js';
import {
  getProgramStatuses,
  getSetting,
  getVoteForVoter,
  getVotes,
  getVotesForVoter,
  resetEvent,
  setProgramStatus,
  setSetting,
} from './db.js';
import { computeResults } from './scoring.js';
import {
  checkPassword,
  createAdminToken,
  createLoginLimiter,
  verifyAdminToken,
} from './auth.js';
import { fileStamp, formatShanghai } from './time.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "script-src 'self'",
  "connect-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(rows) {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function orderedPrograms(programs) {
  return [...programs].sort((a, b) => a.order - b.order);
}

export function createApp({ db, config }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const loginLimiter = createLoginLimiter({
    maxFailures: config.loginMaxFailures ?? 8,
    windowMs: config.loginWindowMs ?? 10 * 60 * 1000,
  });

  const deptName = new Map(config.departments.map((department) => [department.id, department.name]));
  const programById = new Map(config.programs.map((program) => [program.id, program]));
  const programsInOrder = orderedPrograms(config.programs);

  function logHostAction(message) {
    if (config.env !== 'test') console.log(`[host] ${new Date().toISOString()} ${message}`);
  }

  function readEventState() {
    const statuses = getProgramStatuses(db, config.programs);
    const currentRaw = getSetting(db, 'current_program_id') || '';
    const currentProgram = programById.get(currentRaw) || null;
    const votingOpen = Boolean(currentProgram && statuses[currentProgram.id] === 'open');
    const resultsRevealed = getSetting(db, 'results_revealed') === '1';
    const votes = getVotes(db);
    const results = computeResults({
      programs: config.programs,
      departments: config.departments,
      votes,
      statuses,
      scoreMax: config.scoreMax,
    });
    const openPrograms = config.programs.filter((program) => statuses[program.id] === 'open');
    const allClosed = config.programs.every((program) => statuses[program.id] === 'closed');
    const hasValidVotes = results.totals.countedVotes > 0;
    return {
      statuses,
      currentProgram,
      votingOpen,
      resultsRevealed,
      votes,
      results,
      openPrograms,
      allClosed,
      hasValidVotes,
    };
  }

  function buildPublicState(voterId) {
    const state = readEventState();
    let myVote = null;
    if (state.currentProgram) {
      const row = getVoteForVoter(db, voterId, state.currentProgram.id);
      if (row) {
        myVote = {
          programId: row.program_id,
          departmentId: row.department_id,
          departmentName: deptName.get(row.department_id) || '',
          rating: row.rating,
          counted: row.counted === 1,
          createdAt: row.created_at,
        };
      }
    }
    const currentStats = state.currentProgram
      ? state.results.programs.find((program) => program.id === state.currentProgram.id)
      : null;

    return {
      event: config.event,
      scoreMax: config.scoreMax,
      departments: config.departments,
      programs: programsInOrder.map((program) => ({
        id: program.id,
        order: program.order,
        title: program.title,
        type: program.type || '',
        departmentId: program.departmentId,
        departmentName: deptName.get(program.departmentId) || '',
        status: state.statuses[program.id],
      })),
      currentProgramId: state.currentProgram ? state.currentProgram.id : null,
      votingOpen: state.votingOpen,
      resultsRevealed: state.resultsRevealed,
      allClosed: state.allClosed,
      currentVoteCount: currentStats ? currentStats.totalVotes : 0,
      myVote,
      results: state.resultsRevealed ? state.results : null,
      publicUrl: config.publicUrl,
      realtime: false,
      serverTime: new Date().toISOString(),
    };
  }

  function buildBallotState(voterId) {
    const rows = getVotesForVoter(db, voterId).filter((row) => programById.has(row.program_id));
    let myBallot = null;
    if (rows.length > 0) {
      const first = rows[0];
      myBallot = {
        departmentId: first.department_id,
        departmentName: deptName.get(first.department_id) || '',
        ratings: rows
          .slice()
          .sort((a, b) => (programById.get(a.program_id)?.order ?? 0) - (programById.get(b.program_id)?.order ?? 0))
          .map((row) => ({
            programId: row.program_id,
            rating: row.rating,
            counted: row.counted === 1,
            createdAt: row.created_at,
          })),
        createdAt: first.created_at,
      };
    }

    return {
      event: config.event,
      scoreMax: config.scoreMax,
      departments: config.departments,
      programs: programsInOrder.map((program) => ({
        id: program.id,
        order: program.order,
        title: program.title,
        type: program.type || '',
        departmentId: program.departmentId,
        departmentName: deptName.get(program.departmentId) || '',
        status: 'open',
      })),
      myBallot,
      publicUrl: config.publicUrl,
      realtime: false,
      serverTime: new Date().toISOString(),
    };
  }

  function buildAdminOverview() {
    const state = readEventState();
    let revealBlockedReason = null;
    if (state.resultsRevealed) {
      revealBlockedReason = '结果已经公布。';
    } else if (state.openPrograms.length > 0) {
      revealBlockedReason = '还有节目正在评分，请先结束。';
    } else if (!state.allClosed) {
      revealBlockedReason = '还有节目未结束评分。';
    } else if (!state.hasValidVotes) {
      revealBlockedReason = '暂无有效评分，无法公布结果。';
    }
    const canReveal = !state.resultsRevealed && revealBlockedReason === null;
    const currentStats = state.currentProgram
      ? state.results.programs.find((program) => program.id === state.currentProgram.id)
      : null;
    const submissionCount = new Set(state.votes.map((vote) => vote.voter_id)).size;
    return {
      event: config.event,
      scoreMax: config.scoreMax,
      publicUrl: config.publicUrl,
      currentProgramId: state.currentProgram ? state.currentProgram.id : null,
      votingOpen: state.votingOpen,
      resultsRevealed: state.resultsRevealed,
      allClosed: state.allClosed,
      canReveal,
      revealBlockedReason,
      currentVoteCount: currentStats ? currentStats.totalVotes : 0,
      submissionCount,
      results: state.results,
      serverTime: new Date().toISOString(),
    };
  }

  function getOrCreateVoterId(req, res) {
    // Cross-origin frontends (for example GitHub Pages calling this API through
    // a tunnel) cannot rely on third-party cookies. Prefer a UUID the client
    // keeps in localStorage; fall back to the cookie for same-origin clients.
    const headerVoter = req.get('x-voter-id');
    const cookieVoter = req.cookies?.[config.cookieName];
    let voterId =
      typeof headerVoter === 'string' && UUID_RE.test(headerVoter)
        ? headerVoter
        : typeof cookieVoter === 'string' && UUID_RE.test(cookieVoter)
          ? cookieVoter
          : null;
    if (!voterId) voterId = crypto.randomUUID();
    const cookieOptions = {
      maxAge: config.cookieMaxAgeMs,
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      path: '/',
    };
    if (cookieVoter !== voterId) res.cookie(config.cookieName, voterId, cookieOptions);
    return voterId;
  }

  function requireAdmin(req, _res, next) {
    const header = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match || !verifyAdminToken(match[1], config.adminPassword)) {
      return next(unauthorized('登录已过期，请重新输入主持人密码。'));
    }
    return next();
  }

  function findProgramOrThrow(programId) {
    const program = programById.get(programId);
    if (!program) throw notFound('PROGRAM_NOT_FOUND', '节目不存在。');
    return program;
  }

  function realtime(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    next();
  }

  const api = express.Router();
  api.use(realtime);

  api.get('/health', (_req, res) => {
    res.json({ ok: true, event: config.event.name, time: new Date().toISOString() });
  });

  api.get('/ballot', (req, res) => {
    const voterId = getOrCreateVoterId(req, res);
    res.json(buildBallotState(voterId));
  });

  api.post('/ballot', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { departmentId, ratings } = body;
    if (!config.departments.some((department) => department.id === departmentId)) {
      throw badRequest('INVALID_DEPARTMENT', '请选择有效的部门。');
    }
    if (!Array.isArray(ratings) || ratings.length !== config.programs.length) {
      throw badRequest(
        'INCOMPLETE_BALLOT',
        `请给全部 ${config.programs.length} 个节目评分后再提交。`,
      );
    }

    const seen = new Set();
    const normalized = [];
    for (const entry of ratings) {
      const program =
        entry && typeof entry === 'object' && typeof entry.programId === 'string'
          ? programById.get(entry.programId)
          : null;
      if (!program) throw badRequest('INVALID_PROGRAM', '节目信息有误，请刷新后重试。');
      if (seen.has(program.id)) throw badRequest('DUPLICATE_PROGRAM', '节目评分重复。');
      const rating = entry.rating;
      if (!Number.isInteger(rating) || rating < 1 || rating > config.scoreMax) {
        throw badRequest('INVALID_RATING', `请选择 1 到 ${config.scoreMax} 分之间的整数。`);
      }
      seen.add(program.id);
      normalized.push({ program, rating });
    }
    if (seen.size !== config.programs.length) {
      throw badRequest(
        'INCOMPLETE_BALLOT',
        `请给全部 ${config.programs.length} 个节目评分后再提交。`,
      );
    }

    const voterId = getOrCreateVoterId(req, res);
    const createdAt = new Date().toISOString();
    const submit = db.transaction(() => {
      if (getVotesForVoter(db, voterId).length > 0) {
        throw conflict('ALREADY_SUBMITTED', '这台设备已经提交过评分了。');
      }
      const insert = db.prepare(
        `INSERT INTO votes (program_id, department_id, rating, counted, voter_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const { program, rating } of normalized) {
        const counted = departmentId === program.departmentId ? 0 : 1;
        insert.run(program.id, departmentId, rating, counted, voterId, createdAt);
      }
    });
    submit();

    res.status(201).json({ ballot: buildBallotState(voterId).myBallot });
  });

  api.get('/state', (req, res) => {
    const voterId = getOrCreateVoterId(req, res);
    res.json(buildPublicState(voterId));
  });

  api.post('/votes', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { programId, departmentId, rating } = body;

    const program = typeof programId === 'string' ? programById.get(programId) : null;
    if (!program) throw badRequest('INVALID_PROGRAM', '节目信息有误，请刷新后重试。');
    if (!config.departments.some((department) => department.id === departmentId)) {
      throw badRequest('INVALID_DEPARTMENT', '请选择有效的部门。');
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > config.scoreMax) {
      throw badRequest('INVALID_RATING', `请选择 1 到 ${config.scoreMax} 分之间的整数。`);
    }

    const voterId = getOrCreateVoterId(req, res);
    const counted = departmentId === program.departmentId ? 0 : 1;
    const createdAt = new Date().toISOString();

    const castVote = db.transaction(() => {
      const currentId = getSetting(db, 'current_program_id') || '';
      const statuses = getProgramStatuses(db, config.programs);
      if (currentId !== program.id || statuses[program.id] !== 'open') {
        throw conflict('VOTING_CLOSED', '本轮评分已结束。');
      }
      const existing = getVoteForVoter(db, voterId, program.id);
      if (existing) {
        throw conflict('ALREADY_VOTED', '这个节目你已经评过分了。');
      }
      db.prepare(
        `INSERT INTO votes (program_id, department_id, rating, counted, voter_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(program.id, departmentId, rating, counted, voterId, createdAt);
    });
    castVote();

    res.status(201).json({
      vote: {
        programId: program.id,
        departmentId,
        departmentName: deptName.get(departmentId) || '',
        rating,
        counted: counted === 1,
        createdAt,
      },
    });
  });

  api.post('/admin/login', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const limit = loginLimiter.check(ip);
    if (limit.limited) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      throw new ApiError(
        429,
        'TOO_MANY_ATTEMPTS',
        `尝试次数过多，请在 ${Math.ceil(limit.retryAfterSeconds / 60)} 分钟后重试。`,
      );
    }
    const password = req.body && typeof req.body === 'object' ? req.body.password : undefined;
    if (typeof password !== 'string' || !password || !checkPassword(password, config.adminPassword)) {
      loginLimiter.fail(ip);
      throw new ApiError(401, 'INVALID_PASSWORD', '密码不正确。');
    }
    loginLimiter.succeed(ip);
    const { token, expiresAt } = createAdminToken(config.adminPassword, config.adminTokenTtlMs);
    res.json({ token, expiresAt });
  });

  api.get('/admin/overview', requireAdmin, (_req, res) => {
    res.json(buildAdminOverview());
  });

  api.post('/admin/programs/:id/open', requireAdmin, (req, res) => {
    const program = findProgramOrThrow(req.params.id);
    const open = db.transaction(() => {
      const now = new Date().toISOString();
      db.prepare(`UPDATE program_status SET status = 'closed', updated_at = ? WHERE status = 'open'`).run(now);
      setProgramStatus(db, program.id, 'open', now);
      setSetting(db, 'current_program_id', program.id);
      setSetting(db, 'results_revealed', '0');
    });
    open();
    logHostAction(`open ${program.id} (${program.title})`);
    res.json({ ok: true, overview: buildAdminOverview() });
  });

  api.post('/admin/programs/:id/close', requireAdmin, (req, res) => {
    const program = findProgramOrThrow(req.params.id);
    const close = db.transaction(() => {
      const status = getProgramStatuses(db, config.programs)[program.id];
      if (status === 'upcoming') throw conflict('PROGRAM_NOT_OPEN', '该节目尚未开始评分。');
      if (status === 'open') setProgramStatus(db, program.id, 'closed');
    });
    close();
    logHostAction(`close ${program.id} (${program.title})`);
    res.json({ ok: true, overview: buildAdminOverview() });
  });

  api.post('/admin/programs/:id/skip', requireAdmin, (req, res) => {
    const program = findProgramOrThrow(req.params.id);
    const skip = db.transaction(() => {
      const status = getProgramStatuses(db, config.programs)[program.id];
      if (status === 'open') throw conflict('PROGRAM_IN_PROGRESS', '请先结束该节目的评分。');
      if (status === 'upcoming') setProgramStatus(db, program.id, 'closed');
    });
    skip();
    logHostAction(`skip ${program.id} (${program.title})`);
    res.json({ ok: true, overview: buildAdminOverview() });
  });

  api.post('/admin/results/reveal', requireAdmin, (_req, res) => {
    const reveal = db.transaction(() => {
      const state = readEventState();
      if (state.resultsRevealed) return;
      if (state.openPrograms.length > 0) {
        throw conflict('PROGRAM_IN_PROGRESS', '还有节目正在评分，请先结束。');
      }
      if (!state.allClosed) throw conflict('PROGRAM_NOT_CLOSED', '还有节目未结束评分。');
      if (!state.hasValidVotes) throw conflict('NO_VALID_VOTES', '暂无有效评分，无法公布结果。');
      setSetting(db, 'results_revealed', '1');
    });
    reveal();
    logHostAction('reveal results');
    res.json({ ok: true, overview: buildAdminOverview() });
  });

  api.post('/admin/results/retract', requireAdmin, (_req, res) => {
    setSetting(db, 'results_revealed', '0');
    logHostAction('retract results');
    res.json({ ok: true, overview: buildAdminOverview() });
  });

  api.post('/admin/reset', requireAdmin, (_req, res) => {
    resetEvent(db, { programs: config.programs });
    logHostAction('reset event');
    res.json({ ok: true, overview: buildAdminOverview() });
  });

  api.get('/admin/export/votes.csv', requireAdmin, (_req, res) => {
    const state = readEventState();
    const order = new Map(programsInOrder.map((program, index) => [program.id, index]));
    const votes = state.votes
      .filter((vote) => programById.has(vote.program_id))
      .slice()
      .sort((a, b) => {
        const programOrder = order.get(a.program_id) - order.get(b.program_id);
        return programOrder !== 0 ? programOrder : a.created_at.localeCompare(b.created_at) || a.id - b.id;
      });
    const rows = [
      ['序号', '节目', '节目所属部门', '表演形式', '评分', '投票部门', '是否计入', '投票时间'],
      ...votes.map((vote) => {
        const program = programById.get(vote.program_id);
        return [
          program.order,
          program.title,
          deptName.get(program.departmentId) || '',
          program.type || '',
          vote.rating,
          deptName.get(vote.department_id) || vote.department_id,
          vote.counted === 1 ? '计入' : '不计入（同部门）',
          formatShanghai(vote.created_at),
        ];
      }),
    ];
    const filename = `gala-votes-${fileStamp()}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(toCsv(rows));
  });

  api.get('/admin/export/scores.csv', requireAdmin, (_req, res) => {
    const state = readEventState();
    const results = state.results;
    const rows = [
      [`${config.event.name}节目评分`, '', '', '', '', ''],
      ['统计时间', formatShanghai(new Date().toISOString()), '', '', '', ''],
      ['总票数', results.totals.totalVotes, '有效票', results.totals.countedVotes, '同部门未计入', results.totals.excludedVotes],
      [],
      ['部门得分'],
      ['名次', '部门', '部门得分', '已评分节目数', '有效票数', '同部门未计入票数'],
      ...results.departments.map((department) => [
        department.rank ?? '未排名',
        department.name,
        department.score ?? '',
        department.scoredProgramCount,
        department.validVotes,
        department.excludedVotes,
      ]),
      [],
      ['节目得分'],
      ['序号', '节目', '部门', '表演形式', '平均分', '有效票数', '同部门未计入票数', '总票数'],
      ...results.programs.map((program) => [
        program.order,
        program.title,
        program.departmentName,
        program.type,
        program.average ?? '',
        program.countedVotes,
        program.excludedVotes,
        program.totalVotes,
      ]),
    ];
    const filename = `gala-scores-${fileStamp()}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(toCsv(rows));
  });

  api.use((_req, _res, next) => {
    next(notFound('NOT_FOUND', '接口不存在。'));
  });

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', CSP);
    next();
  });

  // Allow the static GitHub Pages frontend to call this API through the public
  // tunnel. Only configured origins are allowed; same-origin requests are
  // unaffected.
  const corsOrigins = new Set(config.corsOrigins || []);
  app.use((req, res, next) => {
    const origin = req.get('origin');
    const allowed = Boolean(origin && corsOrigins.has(origin));
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Voter-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    }
    if (req.method === 'OPTIONS') {
      res.status(204);
      res.end();
      return;
    }
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', api);

  const indexFile = path.join(config.clientDist, 'index.html');
  if (fs.existsSync(indexFile)) {
    app.use(
      '/assets',
      express.static(path.join(config.clientDist, 'assets'), {
        immutable: true,
        maxAge: '1y',
        fallthrough: true,
      }),
    );
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h', fallthrough: true }));

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api')) return next();
      if (req.path.startsWith('/assets/') || path.extname(req.path)) {
        return res.status(404).type('text/plain; charset=utf-8').send('Not found');
      }
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(indexFile);
    });
  } else {
    app.get('/', (_req, res) => {
      res
        .status(503)
        .type('text/plain; charset=utf-8')
        .send('前端还没有构建。请先在项目根目录运行 npm run build，然后再启动。');
    });
  }

  // API errors and unexpected failures. Keep responses JSON and never leak
  // stack traces. body-parser failures arrive here too.
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof ApiError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: '请求格式有误。' } });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '请求内容过大。' } });
    }
    console.error('[server error]', err);
    return res
      .status(500)
      .json({ error: { code: 'INTERNAL_ERROR', message: '服务器开小差了，请稍后再试。' } });
  });

  return app;
}
