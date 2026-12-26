import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { openDatabase } from '../src/db.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const HOST_PASSWORD = 'test-host-password';
const PROGRAM_IDS = [
  'jiangnan',
  'wohuideng',
  'longlidiansi',
  'trouble-marker',
  'womenlia',
  'daoxiang',
  'zuixuanminzufeng',
];
const VOTER_ID = '11111111-1111-4111-8111-111111111111';
const PAGES_ORIGIN = 'https://lin-xiaoyu-commits.github.io';

function makeContext() {
  const config = loadConfig({
    NODE_ENV: 'test',
    ADMIN_PASSWORD: HOST_PASSWORD,
    EVENT_NAME: '测试元旦晚会',
    EVENT_YEAR: '2027',
    DATABASE_PATH: ':memory:',
    PUBLIC_URL: 'https://lin-xiaoyu-commits.github.io/gala-score',
    CORS_ORIGIN: PAGES_ORIGIN,
    CLIENT_DIST: 'does-not-exist',
  });
  const db = openDatabase(':memory:', { programs: config.programs });
  const app = createApp({ db, config });
  return { config, db, app };
}

function fullRatings(overrides = {}) {
  return PROGRAM_IDS.map((programId) => ({ programId, rating: overrides[programId] ?? 8 }));
}

describe('ballot API', () => {
  let ctx;
  beforeEach(() => {
    ctx = makeContext();
  });
  afterEach(() => {
    ctx.db.close();
  });

  it('exposes only the ballot data and stores one complete ballot per device', async () => {
    const agent = request.agent(ctx.app);

    const initial = await agent.get('/api/ballot').expect(200);
    expect(initial.body.programs.map((program) => program.id)).toEqual(PROGRAM_IDS);
    expect(initial.body.programs.every((program) => program.status === 'open')).toBe(true);
    expect(initial.body.departments).toHaveLength(5);
    expect(initial.body.myBallot).toBeNull();
    expect(initial.body).not.toHaveProperty('results');
    expect(initial.body).not.toHaveProperty('currentVoteCount');

    const incomplete = await agent
      .post('/api/ballot')
      .send({ departmentId: 'media', ratings: fullRatings().slice(0, 6) })
      .expect(400);
    expect(incomplete.body.error.code).toBe('INCOMPLETE_BALLOT');

    const invalid = await agent
      .post('/api/ballot')
      .send({ departmentId: 'media', ratings: fullRatings({ jiangnan: 11 }) })
      .expect(400);
    expect(invalid.body.error.code).toBe('INVALID_RATING');

    const created = await agent
      .post('/api/ballot')
      .send({ departmentId: 'media', ratings: fullRatings({ wohuideng: 9, womenlia: 10 }) })
      .expect(201);
    expect(created.body.ballot.departmentName).toBe('网新部');
    expect(created.body.ballot.ratings).toHaveLength(7);
    expect(created.body.ballot.ratings.find((item) => item.programId === 'wohuideng')).toMatchObject({
      rating: 9,
      counted: false,
    });
    expect(created.body.ballot.ratings.find((item) => item.programId === 'jiangnan')).toMatchObject({
      counted: true,
    });

    const reload = await agent.get('/api/ballot').expect(200);
    expect(reload.body.myBallot.departmentId).toBe('media');
    expect(reload.body.myBallot.ratings).toHaveLength(7);
    expect(reload.body).not.toHaveProperty('results');

    const duplicate = await agent
      .post('/api/ballot')
      .send({ departmentId: 'media', ratings: fullRatings() })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_SUBMITTED');

    const login = await request(ctx.app)
      .post('/api/admin/login')
      .send({ password: HOST_PASSWORD })
      .expect(200);
    const headers = { Authorization: `Bearer ${login.body.token}` };
    const overview = await request(ctx.app).get('/api/admin/overview').set(headers).expect(200);
    expect(overview.body.submissionCount).toBe(1);
    expect(overview.body.results.totals.totalVotes).toBe(7);
    expect(overview.body.results.totals.countedVotes).toBe(5);
    expect(overview.body.results.totals.excludedVotes).toBe(2);
  });

  it('accepts the cross-origin voter header and supports CORS preflight', async () => {
    const header = { 'X-Voter-Id': VOTER_ID };

    const preflight = await request(ctx.app)
      .options('/api/ballot')
      .set('Origin', PAGES_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-voter-id')
      .expect(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(PAGES_ORIGIN);
    expect(preflight.headers['access-control-allow-headers']).toMatch(/X-Voter-Id/i);
    expect(preflight.headers['access-control-allow-methods']).toMatch(/POST/);

    const start = await request(ctx.app).get('/api/ballot').set(header).set('Origin', PAGES_ORIGIN).expect(200);
    expect(start.headers['access-control-allow-origin']).toBe(PAGES_ORIGIN);
    expect(start.body.myBallot).toBeNull();

    await request(ctx.app)
      .post('/api/ballot')
      .set(header)
      .send({ departmentId: 'tech', ratings: fullRatings({ jiangnan: 10, daoxiang: 9 }) })
      .expect(201);

    const reload = await request(ctx.app).get('/api/ballot').set(header).expect(200);
    expect(reload.body.myBallot.departmentId).toBe('tech');
    expect(reload.body.myBallot.ratings.find((item) => item.programId === 'jiangnan').counted).toBe(false);
    expect(reload.body.myBallot.ratings.find((item) => item.programId === 'daoxiang').counted).toBe(false);

    const disallowed = await request(ctx.app)
      .get('/api/ballot')
      .set('Origin', 'https://evil.example')
      .expect(200);
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });
});
