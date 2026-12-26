import { departments, programs } from '../../server/src/event.js';
import { computeResults } from '../../server/src/scoring.js';
import { fileStamp, formatShanghai } from '../../server/src/time.js';
import {
  createAdminToken,
  createLoginLimiter,
  checkPassword,
  verifyAdminToken,
} from './auth.js';
import {
  ApiError,
  addSetCookie,
  badRequest,
  conflict,
  errorResponse,
  jsonResponse,
  notFound,
  readJson,
  toCsv,
  unauthorized,
} from './http.js';

const SCORE_MAX = 10;
const COOKIE_NAME = 'gala_voter';
const COOKIE_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PROGRAMS = [...programs].sort((a, b) => a.order - b.order);
const PROGRAM_BY_ID = new Map(programs.map((program) => [program.id, program]));
const DEPARTMENT_BY_ID = new Map(departments.map((department) => [department.id, department]));
const DEPARTMENT_NAME = new Map(departments.map((department) => [department.id, department.name]));

function defaultState() {
  return {
    currentProgramId: null,
    resultsRevealed: false,
    statuses: Object.fromEntries(programs.map((program) => [program.id, 'upcoming'])),
    votes: [],
    nextVoteId: 1,
  };
}

function normalizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object') return state;
  state.currentProgramId = PROGRAM_BY_ID.has(raw.currentProgramId) ? raw.currentProgramId : null;
  state.resultsRevealed = raw.resultsRevealed === true;
  if (raw.statuses && typeof raw.statuses === 'object') {
    for (const program of programs) {
      const value = raw.statuses[program.id];
      if (value === 'open' || value === 'closed' || value === 'upcoming') state.statuses[program.id] = value;
    }
  }
  state.votes = Array.isArray(raw.votes) ? raw.votes : [];
  const highestId = state.votes.reduce((highest, vote) => Math.max(highest, Number(vote.id) || 0), 0);
  state.nextVoteId = Math.max(Number(raw.nextVoteId) || 1, highestId + 1);
  return state;
}

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      cookies[key] = part.slice(index + 1).trim();
    }
  }
  return cookies;
}

function resolveVoter(request) {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const existing = cookies[COOKIE_NAME];
  if (existing && UUID_RE.test(existing)) return { voterId: existing, isNew: false };
  return { voterId: crypto.randomUUID(), isNew: true };
}

function voterCookie(voterId, url) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_NAME}=${voterId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(COOKIE_MAX_AGE_MS / 1000)}${secure}`;
}

function normalizePublicUrl(value) {
  if (!value) return null;
  const trimmed = String(value).trim().replace(/\/+$/, '');
  return trimmed || null;
}

export class GalaRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = null;
    this.loginLimiter = createLoginLimiter({
      maxFailures: LOGIN_MAX_FAILURES,
      windowMs: LOGIN_WINDOW_MS,
    });
    this.ctx.blockConcurrencyWhile(async () => {
      const stored = await this.ctx.storage.get('state');
      this.state = normalizeState(stored);
    });
  }

  event() {
    return {
      name: String(this.env.EVENT_NAME || '').trim() || '2027 元旦晚会',
      year: String(this.env.EVENT_YEAR || '').trim() || '2027',
    };
  }

  publicUrl() {
    return normalizePublicUrl(this.env.PUBLIC_URL);
  }

  async persist() {
    await this.ctx.storage.put('state', this.state);
  }

  computeResultsForState() {
    return computeResults({
      programs,
      departments,
      votes: this.state.votes,
      statuses: this.state.statuses,
      scoreMax: SCORE_MAX,
    });
  }

  currentProgram() {
    const currentId = this.state.currentProgramId;
    return currentId ? PROGRAM_BY_ID.get(currentId) || null : null;
  }

  isAllClosed() {
    return programs.every((program) => this.state.statuses[program.id] === 'closed');
  }

  buildPublicState({ includeMyVote = true, voterId = null } = {}) {
    const state = this.state;
    const results = this.computeResultsForState();
    const current = this.currentProgram();
    const currentStats = current ? results.programs.find((program) => program.id === current.id) : null;
    const allClosed = this.isAllClosed();

    let myVote = null;
    if (includeMyVote && current && voterId) {
      const row = state.votes.find(
        (vote) => vote.voter_id === voterId && vote.program_id === current.id,
      );
      if (row) {
        myVote = {
          programId: row.program_id,
          departmentId: row.department_id,
          departmentName: DEPARTMENT_NAME.get(row.department_id) || '',
          rating: row.rating,
          counted: row.counted === 1,
          createdAt: row.created_at,
        };
      }
    }

    return {
      event: this.event(),
      scoreMax: SCORE_MAX,
      departments,
      programs: PROGRAMS.map((program) => ({
        id: program.id,
        order: program.order,
        title: program.title,
        type: program.type || '',
        departmentId: program.departmentId,
        departmentName: DEPARTMENT_NAME.get(program.departmentId) || '',
        status: state.statuses[program.id] || 'upcoming',
      })),
      currentProgramId: current ? current.id : null,
      votingOpen: Boolean(current && state.statuses[current.id] === 'open'),
      resultsRevealed: state.resultsRevealed,
      allClosed,
      currentVoteCount: currentStats ? currentStats.totalVotes : 0,
      myVote,
      results: state.resultsRevealed ? results : null,
      publicUrl: this.publicUrl(),
      realtime: true,
      serverTime: new Date().toISOString(),
    };
  }

  buildBasePublicState() {
    const { myVote: _myVote, ...base } = this.buildPublicState({ includeMyVote: false });
    return base;
  }

  buildAdminOverview() {
    const state = this.state;
    const results = this.computeResultsForState();
    const current = this.currentProgram();
    const openPrograms = programs.filter((program) => state.statuses[program.id] === 'open');
    const allClosed = this.isAllClosed();
    const hasValidVotes = results.totals.countedVotes > 0;
    let revealBlockedReason = null;
    if (state.resultsRevealed) revealBlockedReason = '结果已经公布。';
    else if (openPrograms.length > 0) revealBlockedReason = '还有节目正在评分，请先结束。';
    else if (!allClosed) revealBlockedReason = '还有节目未结束评分。';
    else if (!hasValidVotes) revealBlockedReason = '暂无有效评分，无法公布结果。';
    const canReveal = !state.resultsRevealed && revealBlockedReason === null;
    const currentStats = current ? results.programs.find((program) => program.id === current.id) : null;

    return {
      event: this.event(),
      scoreMax: SCORE_MAX,
      publicUrl: this.publicUrl(),
      currentProgramId: current ? current.id : null,
      votingOpen: Boolean(current && state.statuses[current.id] === 'open'),
      resultsRevealed: state.resultsRevealed,
      allClosed,
      canReveal,
      revealBlockedReason,
      currentVoteCount: currentStats ? currentStats.totalVotes : 0,
      results,
      serverTime: new Date().toISOString(),
    };
  }

  broadcastState() {
    const sockets = this.ctx.getWebSockets();
    if (!sockets || sockets.length === 0) return;
    let message;
    try {
      message = JSON.stringify({ type: 'state', state: this.buildBasePublicState() });
    } catch (error) {
      console.error('[worker broadcast]', error);
      return;
    }
    for (const socket of sockets) {
      try {
        socket.send(message);
      } catch {
        // The socket is closing; the platform will clean it up.
      }
    }
  }

  async requireAdmin(request) {
    const password = this.env.ADMIN_PASSWORD;
    if (!password) throw new ApiError(500, 'ADMIN_NOT_CONFIGURED', '主持人密码未配置。');
    const header = request.headers.get('Authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match || !(await verifyAdminToken(match[1], password))) {
      throw unauthorized('登录已过期，请重新输入主持人密码。');
    }
  }

  findProgramOrThrow(programId) {
    const program = PROGRAM_BY_ID.get(programId);
    if (!program) throw notFound('PROGRAM_NOT_FOUND', '节目不存在。');
    return program;
  }

  async handleWebSocket(request) {
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      throw new ApiError(426, 'UPGRADE_REQUIRED', '需要 WebSocket 连接。');
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    try {
      server.send(JSON.stringify({ type: 'state', state: this.buildBasePublicState() }));
    } catch {
      // Ignore; the close handler will clean up.
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, message) {
    if (typeof message !== 'string') return;
    if (message === 'ping') {
      try {
        socket.send('pong');
      } catch {
        // ignore
      }
      return;
    }
    if (message === 'refresh') {
      try {
        socket.send(JSON.stringify({ type: 'state', state: this.buildBasePublicState() }));
      } catch {
        // ignore
      }
    }
  }

  webSocketClose() {
    // The hibernation API removes closed sockets automatically.
  }

  webSocketError() {
    // no-op
  }

  async handleVote(request) {
    const body = await readJson(request);
    const { programId, departmentId, rating } = body;

    const program = typeof programId === 'string' ? PROGRAM_BY_ID.get(programId) : null;
    if (!program) throw badRequest('INVALID_PROGRAM', '节目信息有误，请刷新后重试。');
    if (!DEPARTMENT_BY_ID.has(departmentId)) {
      throw badRequest('INVALID_DEPARTMENT', '请选择有效的部门。');
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > SCORE_MAX) {
      throw badRequest('INVALID_RATING', `请选择 1 到 ${SCORE_MAX} 分之间的整数。`);
    }

    const voter = resolveVoter(request);
    const state = this.state;
    const currentId = state.currentProgramId;
    if (!currentId || currentId !== program.id || state.statuses[program.id] !== 'open') {
      throw conflict('VOTING_CLOSED', '本轮评分已结束。');
    }
    if (state.votes.some((vote) => vote.voter_id === voter.voterId && vote.program_id === program.id)) {
      throw conflict('ALREADY_VOTED', '这个节目你已经评过分了。');
    }

    const counted = departmentId === program.departmentId ? 0 : 1;
    const createdAt = new Date().toISOString();
    state.votes.push({
      id: state.nextVoteId,
      program_id: program.id,
      department_id: departmentId,
      rating,
      counted,
      voter_id: voter.voterId,
      created_at: createdAt,
    });
    state.nextVoteId += 1;
    await this.persist();
    this.broadcastState();

    const response = jsonResponse(
      {
        vote: {
          programId: program.id,
          departmentId,
          departmentName: DEPARTMENT_NAME.get(departmentId) || '',
          rating,
          counted: counted === 1,
          createdAt,
        },
      },
      { status: 201 },
    );
    return voter.isNew ? addSetCookie(response, voterCookie(voter.voterId, new URL(request.url))) : response;
  }

  async handleAdminLogin(request) {
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const limit = this.loginLimiter.check(ip);
    if (limit.limited) {
      const response = jsonResponse(
        {
          error: {
            code: 'TOO_MANY_ATTEMPTS',
            message: `尝试次数过多，请在 ${Math.ceil(limit.retryAfterSeconds / 60)} 分钟后重试。`,
          },
        },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
      );
      return response;
    }

    const body = await readJson(request);
    const password = body.password;
    const expected = this.env.ADMIN_PASSWORD;
    if (!expected) throw new ApiError(500, 'ADMIN_NOT_CONFIGURED', '主持人密码未配置。');
    if (typeof password !== 'string' || !password || !(await checkPassword(password, expected))) {
      this.loginLimiter.fail(ip);
      throw new ApiError(401, 'INVALID_PASSWORD', '密码不正确。');
    }
    this.loginLimiter.succeed(ip);
    const { token, expiresAt } = await createAdminToken(expected, TOKEN_TTL_MS);
    return jsonResponse({ token, expiresAt });
  }

  async handleAdminOpen(request, programId) {
    const program = this.findProgramOrThrow(programId);
    const state = this.state;
    for (const item of programs) {
      if (state.statuses[item.id] === 'open') state.statuses[item.id] = 'closed';
    }
    state.statuses[program.id] = 'open';
    state.currentProgramId = program.id;
    state.resultsRevealed = false;
    await this.persist();
    this.broadcastState();
    return jsonResponse({ ok: true, overview: this.buildAdminOverview() });
  }

  async handleAdminClose(request, programId) {
    const program = this.findProgramOrThrow(programId);
    const state = this.state;
    if (state.statuses[program.id] === 'upcoming') {
      throw conflict('PROGRAM_NOT_OPEN', '该节目尚未开始评分。');
    }
    if (state.statuses[program.id] === 'open') {
      state.statuses[program.id] = 'closed';
      await this.persist();
      this.broadcastState();
    }
    return jsonResponse({ ok: true, overview: this.buildAdminOverview() });
  }

  async handleAdminSkip(request, programId) {
    const program = this.findProgramOrThrow(programId);
    const state = this.state;
    if (state.statuses[program.id] === 'open') {
      throw conflict('PROGRAM_IN_PROGRESS', '请先结束该节目的评分。');
    }
    if (state.statuses[program.id] === 'upcoming') {
      state.statuses[program.id] = 'closed';
      await this.persist();
      this.broadcastState();
    }
    return jsonResponse({ ok: true, overview: this.buildAdminOverview() });
  }

  async handleReveal(request) {
    const state = this.state;
    if (state.resultsRevealed) {
      return jsonResponse({ ok: true, overview: this.buildAdminOverview() });
    }
    if (programs.some((program) => state.statuses[program.id] === 'open')) {
      throw conflict('PROGRAM_IN_PROGRESS', '还有节目正在评分，请先结束。');
    }
    const overview = this.buildAdminOverview();
    if (!overview.allClosed) throw conflict('PROGRAM_NOT_CLOSED', '还有节目未结束评分。');
    if (overview.results.totals.countedVotes <= 0) {
      throw conflict('NO_VALID_VOTES', '暂无有效评分，无法公布结果。');
    }
    state.resultsRevealed = true;
    await this.persist();
    this.broadcastState();
    return jsonResponse({ ok: true, overview: this.buildAdminOverview() });
  }

  async handleRetract() {
    if (this.state.resultsRevealed) {
      this.state.resultsRevealed = false;
      await this.persist();
      this.broadcastState();
    }
    return jsonResponse({ ok: true, overview: this.buildAdminOverview() });
  }

  async handleReset() {
    this.state = defaultState();
    await this.persist();
    this.broadcastState();
    return jsonResponse({ ok: true, overview: this.buildAdminOverview() });
  }

  async handleVotesCsv() {
    const state = this.state;
    const order = new Map(PROGRAMS.map((program, index) => [program.id, index]));
    const votes = state.votes
      .filter((vote) => PROGRAM_BY_ID.has(vote.program_id))
      .slice()
      .sort((a, b) => {
        const programOrder = (order.get(a.program_id) || 0) - (order.get(b.program_id) || 0);
        return programOrder !== 0 ? programOrder : a.created_at.localeCompare(b.created_at) || a.id - b.id;
      });
    const rows = [
      ['序号', '节目', '节目所属部门', '表演形式', '评分', '投票部门', '是否计入', '投票时间'],
      ...votes.map((vote) => {
        const program = PROGRAM_BY_ID.get(vote.program_id);
        return [
          program.order,
          program.title,
          DEPARTMENT_NAME.get(program.departmentId) || '',
          program.type || '',
          vote.rating,
          DEPARTMENT_NAME.get(vote.department_id) || vote.department_id,
          vote.counted === 1 ? '计入' : '不计入（同部门）',
          formatShanghai(vote.created_at),
        ];
      }),
    ];
    return new Response(toCsv(rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="gala-votes-${fileStamp()}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  async handleScoresCsv() {
    const results = this.computeResultsForState();
    const rows = [
      [`${this.event().name}节目评分`, '', '', '', '', ''],
      ['统计时间', formatShanghai(new Date().toISOString()), '', '', '', ''],
      [
        '总票数',
        results.totals.totalVotes,
        '有效票',
        results.totals.countedVotes,
        '同部门未计入',
        results.totals.excludedVotes,
      ],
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
    return new Response(toCsv(rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="gala-scores-${fileStamp()}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  async handleRequest(request) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (pathname === '/api/ws') {
      return this.handleWebSocket(request);
    }

    if (pathname === '/api/state') {
      if (method !== 'GET') throw notFound('NOT_FOUND', '接口不存在。');
      const voter = resolveVoter(request);
      const response = jsonResponse(
        this.buildPublicState({ includeMyVote: true, voterId: voter.voterId }),
      );
      return voter.isNew ? addSetCookie(response, voterCookie(voter.voterId, url)) : response;
    }

    if (pathname === '/api/votes') {
      if (method !== 'POST') throw notFound('NOT_FOUND', '接口不存在。');
      return this.handleVote(request);
    }

    if (pathname === '/api/admin/login') {
      if (method !== 'POST') throw notFound('NOT_FOUND', '接口不存在。');
      return this.handleAdminLogin(request);
    }

    if (pathname === '/api/admin/overview') {
      if (method !== 'GET') throw notFound('NOT_FOUND', '接口不存在。');
      await this.requireAdmin(request);
      return jsonResponse(this.buildAdminOverview());
    }

    const programMatch = /^\/api\/admin\/programs\/([^/]+)\/(open|close|skip)$/.exec(pathname);
    if (programMatch) {
      if (method !== 'POST') throw notFound('NOT_FOUND', '接口不存在。');
      await this.requireAdmin(request);
      let programId;
      try {
        programId = decodeURIComponent(programMatch[1]);
      } catch {
        throw notFound('PROGRAM_NOT_FOUND', '节目不存在。');
      }
      if (programMatch[2] === 'open') return this.handleAdminOpen(request, programId);
      if (programMatch[2] === 'close') return this.handleAdminClose(request, programId);
      return this.handleAdminSkip(request, programId);
    }

    if (pathname === '/api/admin/results/reveal') {
      if (method !== 'POST') throw notFound('NOT_FOUND', '接口不存在。');
      await this.requireAdmin(request);
      return this.handleReveal(request);
    }

    if (pathname === '/api/admin/results/retract') {
      if (method !== 'POST') throw notFound('NOT_FOUND', '接口不存在。');
      await this.requireAdmin(request);
      return this.handleRetract();
    }

    if (pathname === '/api/admin/reset') {
      if (method !== 'POST') throw notFound('NOT_FOUND', '接口不存在。');
      await this.requireAdmin(request);
      return this.handleReset();
    }

    if (pathname === '/api/admin/export/votes.csv') {
      if (method !== 'GET') throw notFound('NOT_FOUND', '接口不存在。');
      await this.requireAdmin(request);
      return this.handleVotesCsv();
    }

    if (pathname === '/api/admin/export/scores.csv') {
      if (method !== 'GET') throw notFound('NOT_FOUND', '接口不存在。');
      await this.requireAdmin(request);
      return this.handleScoresCsv();
    }

    throw notFound('NOT_FOUND', '接口不存在。');
  }

  async fetch(request) {
    try {
      return await this.handleRequest(request);
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        return errorResponse(error, { 'Retry-After': '60' });
      }
      return errorResponse(error);
    }
  }
}
