import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { openDatabase } from '../src/db.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const HOST_PASSWORD = 'test-host-password';

function makeContext() {
  const config = loadConfig({
    NODE_ENV: 'test',
    ADMIN_PASSWORD: HOST_PASSWORD,
    EVENT_NAME: '测试元旦晚会',
    EVENT_YEAR: '2027',
    DATABASE_PATH: ':memory:',
    PUBLIC_URL: 'https://gala.test/',
    CLIENT_DIST: 'does-not-exist',
  });
  const db = openDatabase(':memory:', { programs: config.programs });
  const app = createApp({ db, config });
  return { config, db, app };
}

function auth(requestBuilder, token) {
  return requestBuilder.set('Authorization', `Bearer ${token}`);
}

async function loginHost(app) {
  const response = await request(app).post('/api/admin/login').send({ password: HOST_PASSWORD });
  expect(response.status).toBe(200);
  return response.body.token;
}

async function openProgram(app, token, programId) {
  const response = await auth(
    request(app).post(`/api/admin/programs/${programId}/open`),
    token,
  );
  expect(response.status).toBe(200);
  return response.body.overview;
}

async function adminAction(app, token, path, expectedStatus = 200) {
  const response = await auth(request(app).post(path), token);
  expect(response.status).toBe(expectedStatus);
  return response.body;
}

function castVote(agent, programId, departmentId, rating) {
  return agent.post('/api/votes').send({ programId, departmentId, rating });
}

describe('public API', () => {
  let ctx;
  beforeEach(() => {
    ctx = makeContext();
  });
  afterEach(() => {
    ctx.db.close();
  });

  it('starts clean, exposes the programme, and issues an anonymous voter cookie', async () => {
    const response = await request(ctx.app).get('/api/state').expect(200);
    const state = response.body;

    expect(state.event).toEqual({ name: '测试元旦晚会', year: '2027' });
    expect(state.scoreMax).toBe(10);
    expect(state.publicUrl).toBe('https://gala.test');
    expect(state.departments.map((department) => department.name)).toEqual([
      '技术部',
      '网新部',
      '外联部',
      '宣传部',
      '人事部',
    ]);
    expect(state.programs.map((program) => program.title)).toEqual([
      '江南',
      '我会等',
      '隆里电丝',
      'Trouble Marker',
      '我们俩',
      '稻香',
      '最炫民族风',
    ]);
    expect(state.programs.every((program) => program.status === 'upcoming')).toBe(true);
    expect(state.currentProgramId).toBeNull();
    expect(state.votingOpen).toBe(false);
    expect(state.resultsRevealed).toBe(false);
    expect(state.results).toBeNull();
    expect(state.myVote).toBeNull();
    expect(state.currentVoteCount).toBe(0);
    expect(state.allClosed).toBe(false);

    const cookies = (response.headers['set-cookie'] || []).join(';');
    expect(cookies).toContain('gala_voter=');
    expect(cookies).toMatch(/HttpOnly/i);
    expect(cookies).toMatch(/SameSite=Lax/i);
  });

  it('enforces open-program voting, same-department exclusion, and one vote per device per programme', async () => {
    const token = await loginHost(ctx.app);
    const agentA = request.agent(ctx.app);
    const agentT = request.agent(ctx.app);
    const agentB = request.agent(ctx.app);

    const beforeOpen = await castVote(agentB, 'jiangnan', 'media', 8).expect(409);
    expect(beforeOpen.body.error.code).toBe('VOTING_CLOSED');

    await openProgram(ctx.app, token, 'jiangnan');

    const valid = await castVote(agentA, 'jiangnan', 'media', 8).expect(201);
    expect(valid.body.vote).toMatchObject({
      programId: 'jiangnan',
      departmentId: 'media',
      departmentName: '网新部',
      rating: 8,
      counted: true,
    });

    const excluded = await castVote(agentT, 'jiangnan', 'tech', 10).expect(201);
    expect(excluded.body.vote.counted).toBe(false);

    const stateA = await agentA.get('/api/state').expect(200);
    expect(stateA.body.currentVoteCount).toBe(2);
    expect(stateA.body.myVote).toMatchObject({
      programId: 'jiangnan',
      departmentId: 'media',
      rating: 8,
      counted: true,
    });
    expect(stateA.body.results).toBeNull();
    expect(stateA.body.programs.find((program) => program.id === 'jiangnan')).not.toHaveProperty('average');

    const duplicate = await castVote(agentA, 'jiangnan', 'media', 9).expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_VOTED');

    const invalidRatings = await Promise.all([
      castVote(agentB, 'jiangnan', 'media', 0),
      castVote(agentB, 'jiangnan', 'media', 11),
      castVote(agentB, 'jiangnan', 'media', 7.5),
      castVote(agentB, 'jiangnan', 'media', '8'),
    ]);
    for (const response of invalidRatings) {
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_RATING');
    }

    const invalidDepartment = await castVote(agentB, 'jiangnan', 'unknown', 8).expect(400);
    expect(invalidDepartment.body.error.code).toBe('INVALID_DEPARTMENT');
    const invalidProgram = await castVote(agentB, 'missing', 'media', 8).expect(400);
    expect(invalidProgram.body.error.code).toBe('INVALID_PROGRAM');

    const badJson = await request(ctx.app)
      .post('/api/votes')
      .set('Content-Type', 'application/json')
      .send('{"programId":')
      .expect(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');

    const overview = await auth(request(ctx.app).get('/api/admin/overview'), token).expect(200);
    const jiangnan = overview.body.results.programs.find((program) => program.id === 'jiangnan');
    expect(jiangnan).toMatchObject({
      average: 8,
      countedVotes: 1,
      totalVotes: 2,
      excludedVotes: 1,
    });

    await adminAction(ctx.app, token, '/api/admin/programs/jiangnan/close');
    const closedVote = await castVote(agentB, 'jiangnan', 'media', 8).expect(409);
    expect(closedVote.body.error.code).toBe('VOTING_CLOSED');

    // Moving to the next programme resets `myVote`; returning shows the old vote
    // and still blocks a second one for that programme.
    await openProgram(ctx.app, token, 'daoxiang');
    const stateBetween = await agentA.get('/api/state').expect(200);
    expect(stateBetween.body.currentProgramId).toBe('daoxiang');
    expect(stateBetween.body.myVote).toBeNull();

    await castVote(agentA, 'daoxiang', 'media', 9).expect(201);
    await openProgram(ctx.app, token, 'jiangnan');
    const stateBack = await agentA.get('/api/state').expect(200);
    expect(stateBack.body.myVote).toMatchObject({ programId: 'jiangnan', rating: 8 });
    expect(stateBack.body.currentVoteCount).toBe(2);
    const stillDuplicate = await castVote(agentA, 'jiangnan', 'media', 7).expect(409);
    expect(stillDuplicate.body.error.code).toBe('ALREADY_VOTED');

    const stateT = await agentT.get('/api/state').expect(200);
    expect(stateT.body.myVote).toMatchObject({ programId: 'jiangnan', counted: false, rating: 10 });
  });
});

describe('event flow and results', () => {
  let ctx;
  beforeEach(() => {
    ctx = makeContext();
  });
  afterEach(() => {
    ctx.db.close();
  });

  it('calculates valid programme averages, department averages and tied ranks, then reveals them', async () => {
    const token = await loginHost(ctx.app);
    const v1 = request.agent(ctx.app);
    const v2 = request.agent(ctx.app);
    const v3 = request.agent(ctx.app);
    const v4 = request.agent(ctx.app);
    const v5 = request.agent(ctx.app);

    await openProgram(ctx.app, token, 'jiangnan');
    await castVote(v1, 'jiangnan', 'media', 8).expect(201);
    await castVote(v2, 'jiangnan', 'media', 9).expect(201);
    await castVote(v3, 'jiangnan', 'hr', 10).expect(201);
    await castVote(v4, 'jiangnan', 'tech', 10).expect(201); // excluded: same department
    await castVote(v5, 'jiangnan', 'outreach', 9).expect(201);

    await openProgram(ctx.app, token, 'wohuideng');
    await castVote(v1, 'wohuideng', 'tech', 9).expect(201);
    await castVote(v3, 'wohuideng', 'hr', 8).expect(201);
    await castVote(v2, 'wohuideng', 'media', 10).expect(201); // excluded

    await openProgram(ctx.app, token, 'longlidiansi');
    await castVote(v1, 'longlidiansi', 'tech', 8).expect(201);
    await castVote(v2, 'longlidiansi', 'media', 8).expect(201);

    await openProgram(ctx.app, token, 'trouble-marker');
    await castVote(v1, 'trouble-marker', 'tech', 9).expect(201);
    await castVote(v2, 'trouble-marker', 'media', 9).expect(201);

    await openProgram(ctx.app, token, 'womenlia');
    await castVote(v1, 'womenlia', 'tech', 10).expect(201);
    await castVote(v3, 'womenlia', 'hr', 9).expect(201);
    await castVote(v2, 'womenlia', 'media', 8).expect(201); // excluded

    await openProgram(ctx.app, token, 'daoxiang');
    await castVote(v1, 'daoxiang', 'media', 7).expect(201);
    await castVote(v3, 'daoxiang', 'hr', 8).expect(201);
    await castVote(v4, 'daoxiang', 'tech', 9).expect(201); // excluded

    await openProgram(ctx.app, token, 'zuixuanminzufeng');
    await castVote(v1, 'zuixuanminzufeng', 'tech', 10).expect(201);
    await castVote(v2, 'zuixuanminzufeng', 'media', 8).expect(201);

    const blockedReveal = await auth(request(ctx.app).post('/api/admin/results/reveal'), token).expect(409);
    expect(blockedReveal.body.error.code).toBe('PROGRAM_IN_PROGRESS');

    await adminAction(ctx.app, token, '/api/admin/programs/zuixuanminzufeng/close');

    const liveOverview = await auth(request(ctx.app).get('/api/admin/overview'), token).expect(200);
    expect(liveOverview.body).toMatchObject({
      resultsRevealed: false,
      allClosed: true,
      canReveal: true,
      revealBlockedReason: null,
    });
    expect(liveOverview.body.results.totals).toMatchObject({
      totalVotes: 20,
      countedVotes: 16,
      excludedVotes: 4,
      scoredPrograms: 7,
    });

    const expectedPrograms = {
      jiangnan: { average: 9, countedVotes: 4, totalVotes: 5, excludedVotes: 1 },
      wohuideng: { average: 8.5, countedVotes: 2, totalVotes: 3, excludedVotes: 1 },
      longlidiansi: { average: 8, countedVotes: 2, totalVotes: 2, excludedVotes: 0 },
      'trouble-marker': { average: 9, countedVotes: 2, totalVotes: 2, excludedVotes: 0 },
      womenlia: { average: 9.5, countedVotes: 2, totalVotes: 3, excludedVotes: 1 },
      daoxiang: { average: 7.5, countedVotes: 2, totalVotes: 3, excludedVotes: 1 },
      zuixuanminzufeng: { average: 9, countedVotes: 2, totalVotes: 2, excludedVotes: 0 },
    };
    for (const [id, expected] of Object.entries(expectedPrograms)) {
      const program = liveOverview.body.results.programs.find((item) => item.id === id);
      expect(program).toMatchObject(expected);
    }

    const beforeReveal = await request.agent(ctx.app).get('/api/state').expect(200);
    expect(beforeReveal.body.results).toBeNull();
    expect(beforeReveal.body.resultsRevealed).toBe(false);

    await adminAction(ctx.app, token, '/api/admin/results/reveal');
    const publicAfterReveal = await request.agent(ctx.app).get('/api/state').expect(200);
    expect(publicAfterReveal.body.resultsRevealed).toBe(true);
    expect(publicAfterReveal.body.programs[0]).not.toHaveProperty('average');
    const results = publicAfterReveal.body.results;
    expect(results.totals).toMatchObject({ totalVotes: 20, countedVotes: 16, excludedVotes: 4 });

    const expectedDepartmentRanking = [
      { name: '网新部', score: 9, rank: 1, validVotes: 4, scoredProgramCount: 2 },
      { name: '外联部', score: 9, rank: 1, validVotes: 2, scoredProgramCount: 1 },
      { name: '宣传部', score: 9, rank: 1, validVotes: 2, scoredProgramCount: 1 },
      { name: '技术部', score: 8.25, rank: 4, validVotes: 6, scoredProgramCount: 2 },
      { name: '人事部', score: 8, rank: 5, validVotes: 2, scoredProgramCount: 1 },
    ];
    expect(
      results.departments.map((department) => ({
        name: department.name,
        score: department.score,
        rank: department.rank,
        validVotes: department.validVotes,
        scoredProgramCount: department.scoredProgramCount,
      })),
    ).toEqual(expectedDepartmentRanking);

    const tech = results.departments.find((department) => department.id === 'tech');
    expect(tech.programs.map((program) => program.title)).toEqual(['江南', '稻香']);
    expect(tech.excludedVotes).toBe(2);
    expect(tech.totalVotes).toBe(8);

    const postRevealVote = await castVote(request.agent(ctx.app), 'jiangnan', 'media', 8).expect(409);
    expect(postRevealVote.body.error.code).toBe('VOTING_CLOSED');

    await adminAction(ctx.app, token, '/api/admin/results/retract');
    const afterRetract = await request.agent(ctx.app).get('/api/state').expect(200);
    expect(afterRetract.body.resultsRevealed).toBe(false);
    expect(afterRetract.body.results).toBeNull();
  });

  it('requires every programme to be closed and at least one valid vote before revealing', async () => {
    const token = await loginHost(ctx.app);
    const agent = request.agent(ctx.app);

    await openProgram(ctx.app, token, 'jiangnan');
    const whileOpen = await auth(request(ctx.app).post('/api/admin/results/reveal'), token).expect(409);
    expect(whileOpen.body.error.code).toBe('PROGRAM_IN_PROGRESS');

    const skipOpen = await auth(request(ctx.app).post('/api/admin/programs/jiangnan/skip'), token).expect(409);
    expect(skipOpen.body.error.code).toBe('PROGRAM_IN_PROGRESS');

    await castVote(agent, 'jiangnan', 'tech', 9).expect(201); // only a same-department vote
    await adminAction(ctx.app, token, '/api/admin/programs/jiangnan/close');

    const notClosed = await auth(request(ctx.app).post('/api/admin/results/reveal'), token).expect(409);
    expect(notClosed.body.error.code).toBe('PROGRAM_NOT_CLOSED');

    for (const id of [
      'wohuideng',
      'longlidiansi',
      'trouble-marker',
      'womenlia',
      'daoxiang',
      'zuixuanminzufeng',
    ]) {
      await adminAction(ctx.app, token, `/api/admin/programs/${id}/skip`);
    }

    const allClosed = await auth(request(ctx.app).get('/api/admin/overview'), token).expect(200);
    expect(allClosed.body).toMatchObject({
      allClosed: true,
      canReveal: false,
      resultsRevealed: false,
      revealBlockedReason: '暂无有效评分，无法公布结果。',
    });
    expect(allClosed.body.results.totals).toMatchObject({ totalVotes: 1, countedVotes: 0, excludedVotes: 1 });

    const noValidVotes = await auth(request(ctx.app).post('/api/admin/results/reveal'), token).expect(409);
    expect(noValidVotes.body.error.code).toBe('NO_VALID_VOTES');

    // Reopening a skipped programme is allowed; a real vote makes the reveal possible.
    await openProgram(ctx.app, token, 'daoxiang');
    await castVote(agent, 'daoxiang', 'media', 8).expect(201);
    await adminAction(ctx.app, token, '/api/admin/programs/daoxiang/close');

    const ready = await auth(request(ctx.app).get('/api/admin/overview'), token).expect(200);
    expect(ready.body).toMatchObject({ allClosed: true, canReveal: true, revealBlockedReason: null });
    await adminAction(ctx.app, token, '/api/admin/results/reveal');

    const results = (await request.agent(ctx.app).get('/api/state').expect(200)).body.results;
    expect(results.departments[0]).toMatchObject({
      name: '技术部',
      score: 8,
      rank: 1,
      scoredProgramCount: 1,
      validVotes: 1,
    });
    const skipped = results.programs.filter((program) => program.status === 'closed');
    expect(skipped).toHaveLength(7);
    expect(results.programs.find((program) => program.id === 'jiangnan').average).toBeNull();
  });
});

describe('host console', () => {
  let ctx;
  beforeEach(() => {
    ctx = makeContext();
  });
  afterEach(() => {
    ctx.db.close();
  });

  it('guards admin endpoints with a password token and rate-limits repeated failures', async () => {
    await request(ctx.app).get('/api/admin/overview').expect(401);
    await auth(request(ctx.app).get('/api/admin/overview'), 'not.a.token').expect(401);
    await request(ctx.app).post('/api/admin/reset').expect(401);
    await auth(request(ctx.app).post('/api/admin/programs/jiangnan/open'), 'not.a.token').expect(401);

    const wrong = await request(ctx.app).post('/api/admin/login').send({ password: 'wrong-password' }).expect(401);
    expect(wrong.body.error.code).toBe('INVALID_PASSWORD');

    const success = await request(ctx.app).post('/api/admin/login').send({ password: HOST_PASSWORD }).expect(200);
    expect(typeof success.body.token).toBe('string');
    expect(success.body.expiresAt).toBeGreaterThan(Date.now());

    const overview = await auth(request(ctx.app).get('/api/admin/overview'), success.body.token).expect(200);
    expect(overview.body.results).toBeTruthy();

    // The successful login above reset the failure counter; eight fresh failures
    // are still answered with 401, then the next attempt is blocked.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await request(ctx.app).post('/api/admin/login').send({ password: 'wrong-password' }).expect(401);
    }
    const limited = await request(ctx.app).post('/api/admin/login').send({ password: 'wrong-password' }).expect(429);
    expect(limited.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);

    const stillLimited = await request(ctx.app).post('/api/admin/login').send({ password: HOST_PASSWORD }).expect(429);
    expect(stillLimited.body.error.code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('exports detailed votes and score sheets as UTF-8 CSV for authenticated hosts', async () => {
    const token = await loginHost(ctx.app);
    const media = request.agent(ctx.app);
    const tech = request.agent(ctx.app);
    const hr = request.agent(ctx.app);

    await openProgram(ctx.app, token, 'jiangnan');
    await castVote(media, 'jiangnan', 'media', 8).expect(201);
    await castVote(tech, 'jiangnan', 'tech', 10).expect(201);
    await castVote(hr, 'jiangnan', 'hr', 9).expect(201);
    await adminAction(ctx.app, token, '/api/admin/programs/jiangnan/close');

    await request(ctx.app).get('/api/admin/export/votes.csv').expect(401);
    await auth(request(ctx.app).get('/api/admin/export/scores.csv'), 'bad.token').expect(401);

    const votes = await auth(request(ctx.app).get('/api/admin/export/votes.csv'), token).expect(200);
    expect(votes.headers['content-type']).toMatch(/text\/csv/);
    expect(votes.headers['content-disposition']).toMatch(/attachment; filename="gala-votes-\d{8}-\d{4}\.csv"/);
    expect(votes.text.startsWith('\uFEFF')).toBe(true);
    expect(votes.text).toContain('序号,节目,节目所属部门,表演形式,评分,投票部门,是否计入,投票时间');
    expect(votes.text).toContain('1,江南,技术部,合唱,8,网新部,计入,');
    expect(votes.text).toContain('1,江南,技术部,合唱,10,技术部,不计入（同部门）,');
    expect(votes.text).toContain('1,江南,技术部,合唱,9,人事部,计入,');

    const scores = await auth(request(ctx.app).get('/api/admin/export/scores.csv'), token).expect(200);
    expect(scores.headers['content-type']).toMatch(/text\/csv/);
    expect(scores.headers['content-disposition']).toMatch(/attachment; filename="gala-scores-\d{8}-\d{4}\.csv"/);
    expect(scores.text.startsWith('\uFEFF')).toBe(true);
    expect(scores.text).toContain('测试元旦晚会节目评分');
    expect(scores.text).toContain('总票数,3,有效票,2,同部门未计入,1');
    expect(scores.text).toContain('部门得分');
    expect(scores.text).toContain('节目得分');
    expect(scores.text).toContain('1,技术部,8.5,1,2,1');
    expect(scores.text).toContain('1,江南,技术部,合唱,8.5,2,1,3');
  });

  it('resets all voting state, including programme statuses, and allows a clean restart', async () => {
    const token = await loginHost(ctx.app);
    const agent = request.agent(ctx.app);

    await openProgram(ctx.app, token, 'jiangnan');
    await castVote(agent, 'jiangnan', 'media', 8).expect(201);
    await adminAction(ctx.app, token, '/api/admin/programs/jiangnan/close');
    await adminAction(ctx.app, token, '/api/admin/results/reveal', 409);

    await adminAction(ctx.app, token, '/api/admin/reset');
    const clean = await request(ctx.app).get('/api/state').expect(200);
    expect(clean.body.currentProgramId).toBeNull();
    expect(clean.body.votingOpen).toBe(false);
    expect(clean.body.resultsRevealed).toBe(false);
    expect(clean.body.results).toBeNull();
    expect(clean.body.programs.every((program) => program.status === 'upcoming')).toBe(true);
    expect(clean.body.currentVoteCount).toBe(0);

    const overview = await auth(request(ctx.app).get('/api/admin/overview'), token).expect(200);
    expect(overview.body.allClosed).toBe(false);
    expect(overview.body.results.totals.totalVotes).toBe(0);

    await openProgram(ctx.app, token, 'jiangnan');
    await castVote(agent, 'jiangnan', 'media', 8).expect(201);
    const overviewAfterRestart = await auth(request(ctx.app).get('/api/admin/overview'), token).expect(200);
    expect(overviewAfterRestart.body.results.totals.totalVotes).toBe(1);
  });
});
