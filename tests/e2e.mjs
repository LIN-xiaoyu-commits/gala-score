import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, request as playwrightRequest } from 'playwright-core';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = path.join(ROOT, 'tests', '.output');
const DB_PATH = path.join(OUT, 'e2e.db');
const PORT = 8790;
const EXTERNAL_BASE = (process.env.E2E_BASE_URL || '').replace(/\/+$/, '');
const EXTERNAL = Boolean(EXTERNAL_BASE);
const BASE = EXTERNAL_BASE || `http://127.0.0.1:${PORT}`;
const API_BASE = (process.env.E2E_API_BASE || BASE).replace(/\/+$/, '');
const PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'E2eHost-2027!';
const EDGE_CANDIDATES = [
  process.env.E2E_BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].filter(Boolean);

const PROGRAM_IDS = [
  'jiangnan',
  'wohuideng',
  'longlidiansi',
  'trouble-marker',
  'womenlia',
  'daoxiang',
  'zuixuanminzufeng',
];

const TECH_SCORES = {
  jiangnan: 8,
  wohuideng: 9,
  longlidiansi: 8,
  'trouble-marker': 7,
  womenlia: 9,
  daoxiang: 10,
  zuixuanminzufeng: 8,
};
const MEDIA_SCORES = {
  jiangnan: 9,
  wohuideng: 8,
  longlidiansi: 9,
  'trouble-marker': 8,
  womenlia: 8,
  daoxiang: 9,
  zuixuanminzufeng: 9,
};

mkdirSync(OUT, { recursive: true });
if (!EXTERNAL) {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${DB_PATH}${suffix}`, { force: true });
  assert.ok(existsSync(path.join(ROOT, 'client', 'dist', 'index.html')), 'Run `npm run build` first.');
}

const logs = [];
const errors = [];
function log(message) {
  logs.push(message);
  console.log(`  ${message}`);
}
function watch(page, label) {
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (/status of 401/i.test(message.text())) return;
    errors.push(`[${label}] console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`[${label}] pageerror: ${error.message}`));
}

let server = null;
let serverExited = false;
if (!EXTERNAL) {
  server = spawn(process.execPath, [path.join(ROOT, 'server', 'src', 'index.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      HOST: '127.0.0.1',
      ADMIN_PASSWORD: PASSWORD,
      EVENT_NAME: '2027 元旦晚会',
      EVENT_YEAR: '2027',
      PUBLIC_URL: `http://127.0.0.1:${PORT}`,
      DATABASE_PATH: DB_PATH,
    },
    stdio: 'inherit',
  });
  server.on('exit', () => {
    serverExited = true;
  });
}

async function waitForServer() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (serverExited) throw new Error('Test server exited before becoming ready.');
    try {
      const response = await fetch(`${API_BASE}/api/health`);
      if (response.ok) return;
    } catch {
      // keep waiting
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Test server did not become ready in time.');
}

let browser;
let adminApi;
let adminHeaders = {};
const contexts = [];

function newContext(options, label) {
  const context = browser.newContext(options);
  contexts.push(context);
  return context;
}

async function waitForText(locator, expected, timeout = 12_000) {
  const deadline = Date.now() + timeout;
  let last = '';
  while (Date.now() < deadline) {
    try {
      if ((await locator.count()) > 0) {
        last = await locator.first().innerText();
        if (last.includes(expected)) return;
      }
    } catch {
      // re-render while polling
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`Expected "${expected}" in "${last.replace(/\s+/g, ' ').trim()}"`);
}

async function assertNoOverflow(page, label) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    result.scrollWidth <= result.clientWidth + 1,
    `${label} overflows horizontally: ${result.scrollWidth} > ${result.clientWidth}`,
  );
}

async function mobilePage(label) {
  const context = await newContext(
    {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    },
    label,
  );
  const page = await context.newPage();
  watch(page, label);
  return page;
}

async function audienceLogin(page, dept) {
  await page.locator(`.dept[data-dept="${dept}"]`).click();
  await page.locator('[data-testid="enter-voting"]').click();
}

async function rateAll(page, scores) {
  for (const programId of PROGRAM_IDS) {
    const score = scores[programId];
    await page.locator(`.ballot-row[data-program="${programId}"] [data-score="${score}"]`).click();
  }
}

async function loginHost(page) {
  await page.locator('[data-testid="host-password"]').fill(PASSWORD);
  await page.locator('[data-testid="host-login-submit"]').click();
  await page.locator('.console__title').waitFor();
}

async function apiLogin() {
  const api = await playwrightRequest.newContext({ baseURL: API_BASE });
  const response = await api.post('/api/admin/login', { data: { password: PASSWORD } });
  assert.equal(response.status(), 200);
  const { token } = await response.json();
  return { api, headers: { Authorization: `Bearer ${token}` } };
}

async function apiReset() {
  const response = await adminApi.post('/api/admin/reset', { headers: adminHeaders });
  assert.equal(response.status(), 200);
}

async function run() {
  await waitForServer();
  const login = await apiLogin();
  adminApi = login.api;
  adminHeaders = login.headers;
  await apiReset();

  const executable = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
  browser = await chromium.launch(
    executable ? { executablePath: executable, headless: true } : { channel: 'msedge', headless: true },
  );

  log('Checking public ballot data and privacy.');
  const publicApi = await playwrightRequest.newContext({ baseURL: API_BASE });
  const initial = await publicApi.get('/api/ballot');
  assert.equal(initial.status(), 200);
  const initialBody = await initial.json();
  assert.deepEqual(initialBody.programs.map((program) => program.id), PROGRAM_IDS);
  assert.equal(initialBody.myBallot, null);
  assert.equal('results' in initialBody, false);
  assert.equal('currentVoteCount' in initialBody, false);
  const unauthorizedAdmin = await publicApi.get('/api/admin/overview');
  assert.equal(unauthorizedAdmin.status(), 401);

  log('Checking the mobile login page and the removed same-department note.');
  const tech = await mobilePage('tech');
  await tech.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await waitForText(tech.locator('.login__heading'), '选择你的部门');
  assert.equal(await tech.getByText('同部门评分会记录', { exact: false }).count(), 0);
  assert.equal(await tech.getByText('不计入该节目的最终得分', { exact: false }).count(), 0);
  assert.equal(await tech.locator('[data-testid="enter-voting"]').isDisabled(), true);
  await assertNoOverflow(tech, 'mobile login');

  log('Rating all seven programmes and submitting once.');
  await audienceLogin(tech, 'tech');
  await waitForText(tech.locator('.ballot-head__title'), '评分单');
  assert.equal(await tech.locator('.ballot-row').count(), 7);
  assert.equal(await tech.locator('[data-testid="submit-ballot"]').isDisabled(), true);
  await assertNoOverflow(tech, 'mobile ballot');

  for (const programId of PROGRAM_IDS.slice(0, 6)) {
    await tech.locator(`.ballot-row[data-program="${programId}"] [data-score="${TECH_SCORES[programId]}"]`).click();
  }
  assert.equal(await tech.locator('[data-testid="submit-ballot"]').isDisabled(), true);
  await tech.locator('.ballot-row[data-program="zuixuanminzufeng"] [data-score="8"]').click();
  assert.equal(await tech.locator('[data-testid="submit-ballot"]').isDisabled(), false);
  await tech.locator('[data-testid="submit-ballot"]').click();

  await waitForText(tech.locator('.submitted__title'), '评分已提交');
  assert.equal(await tech.locator('.submitted__row').count(), 7);
  assert.equal(await tech.getByText('部门得分', { exact: false }).count(), 0);
  await assertNoOverflow(tech, 'mobile submitted ballot');

  log('Reloading the submitted ballot and checking the restricted routes.');
  await tech.reload({ waitUntil: 'domcontentloaded' });
  await waitForText(tech.locator('.submitted__title'), '评分已提交');
  const voterId = await tech.evaluate(() => localStorage.getItem('gala.voter'));
  assert.ok(voterId, 'voter id should be stored in localStorage');
  const anonymousState = await publicApi.get('/api/ballot');
  const anonymousBody = await anonymousState.json();
  assert.equal(anonymousBody.myBallot, null);
  assert.equal('results' in anonymousBody, false);

  const duplicate = await playwrightRequest.newContext({
    baseURL: API_BASE,
    extraHTTPHeaders: { 'X-Voter-Id': voterId },
  });
  const ownState = await duplicate.get('/api/ballot');
  const ownBody = await ownState.json();
  assert.equal(ownBody.myBallot.ratings.length, 7);
  assert.equal('results' in ownBody, false);
  const duplicateResponse = await duplicate.post('/api/ballot', {
    data: { departmentId: 'tech', ratings: PROGRAM_IDS.map((programId) => ({ programId, rating: 8 })) },
  });
  assert.equal(duplicateResponse.status(), 409);
  assert.equal((await duplicateResponse.json()).error.code, 'ALREADY_SUBMITTED');

  await tech.goto(`${BASE}/results`, { waitUntil: 'domcontentloaded' });
  await waitForText(tech.locator('.submitted__title'), '评分已提交');
  assert.equal(await tech.locator('.rank-row').count(), 0);
  assert.equal(await tech.locator('.sheet').count(), 0);
  await tech.goto(`${BASE}/stage`, { waitUntil: 'domcontentloaded' });
  await waitForText(tech.locator('.submitted__title'), '评分已提交');

  log('Submitting a second ballot from another department.');
  const media = await mobilePage('media');
  await media.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await waitForText(media.locator('.login__heading'), '选择你的部门');
  await audienceLogin(media, 'media');
  await waitForText(media.locator('.ballot-head__title'), '评分单');
  await rateAll(media, MEDIA_SCORES);
  await media.locator('[data-testid="submit-ballot"]').click();
  await waitForText(media.locator('.submitted__title'), '评分已提交');

  log('Opening the host dashboard, checking auth, aggregates, exports, and reset.');
  const hostContext = await newContext({ viewport: { width: 1440, height: 1000 } }, 'host');
  const host = await hostContext.newPage();
  watch(host, 'host');
  await host.goto(`${BASE}/host`, { waitUntil: 'domcontentloaded' });
  await waitForText(host.locator('.login-sheet__title'), '主持人登录');
  await host.locator('[data-testid="host-password"]').fill('wrong-password');
  await host.locator('[data-testid="host-login-submit"]').click();
  await waitForText(host.locator('.login-form__error'), '密码不正确');
  await loginHost(host);
  await waitForText(host.locator('[data-testid="submission-count"]'), '2');
  await assertNoOverflow(host, 'host dashboard');

  const deptRows = await host.locator('.console__grid .data-table tbody tr').allInnerTexts();
  assert.equal(deptRows.length, 5);
  const deptText = deptRows.map((row) => row.replace(/\s+/g, ' ').trim()).join('\n');
  assert.match(deptText, /技术部\s+9\.00\s+2\s+2/);
  assert.match(deptText, /网新部\s+9\.00\s+2\s+2/);
  assert.match(deptText, /人事部\s+8\.50\s+2\s+0/);
  assert.match(deptText, /宣传部\s+8\.50\s+2\s+0/);
  assert.match(deptText, /外联部\s+7\.50\s+2\s+0/);

  const programRows = await host.locator('.data-table--programs tbody tr').allInnerTexts();
  assert.equal(programRows.length, 7);
  const programText = programRows.map((row) => row.replace(/\s+/g, ' ').trim()).join('\n');
  assert.match(programText, /江南.*9\.00.*1.*1.*2/);
  assert.match(programText, /我会等.*9\.00.*1.*1.*2/);
  assert.match(programText, /隆里电丝.*8\.50.*2.*0.*2/);
  assert.match(programText, /Trouble Marker.*7\.50.*2.*0.*2/);
  await waitForText(host.locator('.stats'), '有效票');
  const statsText = (await host.locator('.stats').innerText()).replace(/\s+/g, ' ');
  assert.match(statsText, /已提交\s*2/);
  assert.match(statsText, /有效票\s*10/);
  assert.match(statsText, /同部门未计入\s*4/);

  const [votesDownload] = await Promise.all([
    host.waitForEvent('download'),
    host.locator('[data-testid="export-votes"]').click(),
  ]);
  assert.match(votesDownload.suggestedFilename(), /^gala-votes-\d{8}-\d{4}\.csv$/);
  const votesCsv = readFileSync(await votesDownload.path(), 'utf8');
  assert.ok(votesCsv.startsWith('\uFEFF'));
  assert.ok(votesCsv.includes('序号,节目,节目所属部门,表演形式,评分,投票部门,是否计入,投票时间'));
  assert.ok(votesCsv.includes('1,江南,技术部,合唱,8,技术部,不计入（同部门）,'));
  assert.ok(votesCsv.includes('2,我会等,网新部,合唱,9,技术部,计入,'));

  const [scoresDownload] = await Promise.all([
    host.waitForEvent('download'),
    host.locator('[data-testid="export-scores"]').click(),
  ]);
  assert.match(scoresDownload.suggestedFilename(), /^gala-scores-\d{8}-\d{4}\.csv$/);
  const scoresCsv = readFileSync(await scoresDownload.path(), 'utf8');
  assert.ok(scoresCsv.includes('部门得分'));
  assert.ok(scoresCsv.includes('有效票,10'));
  assert.ok(scoresCsv.includes('网新部,9,'));
  assert.ok(scoresCsv.includes('Trouble Marker,外联部,双人舞,7.5,2,0,2'));

  await host.locator('[data-testid="reset-event"]').click();
  await host.locator('dialog.confirm').waitFor();
  await waitForText(host.locator('dialog.confirm'), '清空全部评分');
  await host.locator('[data-testid="dialog-confirm"]').click();
  await host.waitForFunction(
    () => (document.querySelector('[data-testid="submission-count"]')?.textContent || '').includes('0'),
    { timeout: 12_000 },
  );
  const afterReset = await publicApi.get('/api/ballot');
  assert.equal((await afterReset.json()).myBallot, null);

  await tech.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await waitForText(tech.locator('.ballot-head__title'), '评分单');
  assert.equal(await tech.locator('.submitted__title').count(), 0);

  await publicApi.dispose();
  await duplicate.dispose();
  log('All ballot browser checks passed.');
}

let exitCode = 0;
try {
  await run();
} catch (error) {
  exitCode = 1;
  console.error('\nE2E failed:', error);
} finally {
  if (errors.length > 0) {
    exitCode = 1;
    console.error('\nBrowser console errors:');
    for (const error of errors) console.error(`  ${error}`);
  }
  for (const context of contexts) {
    try {
      await context.close();
    } catch {
      // closed already
    }
  }
  if (browser) await browser.close().catch(() => {});
  if (adminApi) await adminApi.dispose().catch(() => {});
  if (server) {
    server.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 1500);
      server.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
  process.exitCode = exitCode;
}
