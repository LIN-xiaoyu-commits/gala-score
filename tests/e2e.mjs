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
const PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'E2eHost-2027!';
const QR_HOST = process.env.E2E_QR_HOST || 'gala.test';
const QR_HOST_PATTERN = new RegExp(QR_HOST.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const EDGE_CANDIDATES = [
  process.env.E2E_BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].filter(Boolean);

mkdirSync(OUT, { recursive: true });
if (!EXTERNAL) {
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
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
    // The test deliberately submits a wrong host password once. Chrome logs
    // the resulting 401 resource error; it is expected and not a page defect.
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
      PUBLIC_URL: 'http://gala.test',
      DATABASE_PATH: DB_PATH,
    },
    stdio: 'inherit',
  });
  server.on('exit', () => {
    serverExited = true;
  });
}

async function waitForServer() {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (serverExited) throw new Error('Test server exited before becoming ready.');
    try {
      const response = await fetch(`${BASE}/api/health`);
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
const contexts = [];

function newContext(options, label) {
  const context = browser.newContext(options);
  contexts.push(context);
  return context;
}

async function waitForText(locator, expected, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  let last = '';
  while (Date.now() < deadline) {
    try {
      if ((await locator.count()) > 0) {
        last = await locator.first().innerText();
        if (last.includes(expected)) return;
      }
    } catch {
      // The element can be re-rendered while polling; try again.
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

async function audienceLogin(page, dept) {
  await page.locator(`.dept[data-dept="${dept}"]`).waitFor();
  await page.locator(`.dept[data-dept="${dept}"]`).click();
  await page.locator('[data-testid="enter-voting"]').click();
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

async function apiAdminLogin() {
  const api = await playwrightRequest.newContext({ baseURL: BASE });
  const response = await api.post('/api/admin/login', { data: { password: PASSWORD } });
  assert.equal(response.status(), 200);
  const { token } = await response.json();
  return { api, headers: { Authorization: `Bearer ${token}` } };
}

async function apiOpen(programId) {
  const response = await adminApi.post(`/api/admin/programs/${programId}/open`, {
    headers: adminHeaders,
  });
  assert.equal(response.status(), 200, `Could not open ${programId}`);
}

async function apiClose(programId) {
  const response = await adminApi.post(`/api/admin/programs/${programId}/close`, {
    headers: adminHeaders,
  });
  assert.equal(response.status(), 200, `Could not close ${programId}`);
}

async function apiVote(programId, departmentId, rating) {
  const voter = await playwrightRequest.newContext({ baseURL: BASE });
  try {
    const response = await voter.post('/api/votes', {
      data: { programId, departmentId, rating },
    });
    assert.equal(
      response.status(),
      201,
      `Vote failed for ${programId}/${departmentId}/${rating}: ${await response.text()}`,
    );
  } finally {
    await voter.dispose();
  }
}

let adminHeaders = {};

async function run() {
  await waitForServer();
  const executable = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
  browser = await chromium.launch(
    executable ? { executablePath: executable, headless: true } : { channel: 'msedge', headless: true },
  );

  const apiLogin = await apiAdminLogin();
  adminApi = apiLogin.api;
  adminHeaders = apiLogin.headers;

  // --- Initial states -------------------------------------------------------
  log('Checking initial playbill, pending results, and clean public state.');
  const publicBefore = await (await playwrightRequest.newContext({ baseURL: BASE })).get('/api/state');
  const publicBeforeBody = await publicBefore.json();
  assert.equal(publicBeforeBody.results, null);
  assert.equal(publicBeforeBody.resultsRevealed, false);
  assert.equal(publicBeforeBody.programs.every((program) => program.status === 'upcoming'), true);

  const stageContext = await newContext({ viewport: { width: 1600, height: 900 } }, 'stage');
  const stage = await stageContext.newPage();
  watch(stage, 'stage');
  await stage.goto(`${BASE}/stage`, { waitUntil: 'domcontentloaded' });
  await waitForText(stage.locator('.playbill-title'), '节目单');
  await assertNoOverflow(stage, 'stage playbill');

  const resultsContext = await newContext({ viewport: { width: 1440, height: 1000 } }, 'results');
  const resultsPage = await resultsContext.newPage();
  watch(resultsPage, 'results');
  await resultsPage.goto(`${BASE}/results`, { waitUntil: 'domcontentloaded' });
  await waitForText(resultsPage.locator('.pending__title'), '尚未公布');
  await assertNoOverflow(resultsPage, 'pending results');

  // --- Audience login at 390 px --------------------------------------------
  log('Checking the mobile login and the no-vote waiting state.');
  const tech = await mobilePage('tech');
  await tech.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await waitForText(tech.locator('.login__heading'), '选择你的部门');
  assert.equal(await tech.locator('[data-testid="enter-voting"]').isDisabled(), true);
  await assertNoOverflow(tech, 'mobile login');
  await audienceLogin(tech, 'tech');
  await waitForText(tech.locator('.interlude__title'), '节目单');
  await waitForText(tech.locator('.interlude__lead'), '评分尚未开始');
  await assertNoOverflow(tech, 'mobile idle');

  // --- Host login, including a wrong-password error and a reload -----------
  log('Logging into the host console, rejecting a wrong password, and reloading.');
  const hostContext = await newContext({ viewport: { width: 1440, height: 1000 } }, 'host');
  const host = await hostContext.newPage();
  watch(host, 'host');
  await host.goto(`${BASE}/host`, { waitUntil: 'domcontentloaded' });
  await waitForText(host.locator('.login-sheet__title'), '主持人登录');
  await host.locator('[data-testid="host-password"]').fill('wrong-password');
  await host.locator('[data-testid="host-login-submit"]').click();
  await waitForText(host.locator('.login-form__error'), '密码不正确');
  await host.locator('[data-testid="host-password"]').fill(PASSWORD);
  await host.locator('[data-testid="host-login-submit"]').click();
  await host.locator('.console').waitFor();
  await waitForText(host.locator('.console__title'), '主持人控台');
  await host.reload({ waitUntil: 'domcontentloaded' });
  await host.locator('.console').waitFor();
  await waitForText(host.locator('.console__title'), '主持人控台');

  // --- Start the first programme, check stage QR and audience ballot --------
  log('Starting 《江南》, checking the QR panel and the same-department ballot.');
  await host.locator('[data-program="jiangnan"]').getByRole('button', { name: '开始评分' }).click();
  await host.locator('[data-testid="close-current"]').waitFor();
  await waitForText(host.locator('.cue__title'), '江南');
  assert.equal(await host.locator('.qr-card__url').innerText(), QR_HOST);
  assert.equal(await host.locator('.cue__warn').count(), 0);

  await waitForText(stage.locator('.stage-title'), '江南');
  assert.equal(await stage.locator('.qr-card__url').innerText(), QR_HOST);
  assert.match(await stage.locator('.qr-card__frame img').getAttribute('alt'), QR_HOST_PATTERN);
  assert.equal(await stage.locator('.qr-card__count-value').innerText(), '0');
  assert.equal(await stage.locator('.stage-qr__warn').count(), 0);

  await waitForText(tech.locator('.ballot__title'), '江南');
  assert.equal(await tech.locator('.dept-warning').count(), 1);
  await waitForText(tech.locator('.dept-warning__text'), '不计入最终得分');
  await assertNoOverflow(tech, 'same-department ballot');

  // --- Cast a same-department vote and verify the receipt -------------------
  log('Casting an excluded same-department vote and reloading the receipt.');
  await tech.locator('[data-score="8"]').click();
  await waitForText(tech.locator('[data-testid="submit-vote"]'), '提交 8 分');
  await tech.locator('[data-testid="submit-vote"]').click();
  await tech.locator('.receipt').waitFor();
  assert.equal(await tech.locator('.receipt__score-value').innerText(), '8');
  await waitForText(tech.locator('.receipt__details'), '不计入');
  await waitForText(tech.locator('.receipt__note'), '不计入最终得分');
  await waitForText(tech.locator('.receipt__state'), '评分已记录');
  await tech.reload({ waitUntil: 'domcontentloaded' });
  await tech.locator('.receipt').waitFor();
  await waitForText(tech.locator('.receipt__details'), '不计入');
  assert.equal(await tech.locator('.receipt__score-value').innerText(), '8');

  // --- A valid vote from another department ---------------------------------
  log('Casting a valid vote from another department.');
  const media = await mobilePage('media');
  await media.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await audienceLogin(media, 'media');
  await waitForText(media.locator('.ballot__title'), '江南');
  assert.equal(await media.locator('.dept-warning').count(), 0);
  await media.locator('[data-score="9"]').click();
  await media.locator('[data-testid="submit-vote"]').click();
  await media.locator('.receipt').waitFor();
  assert.equal(await media.locator('.receipt__score-value').innerText(), '9');
  await waitForText(media.locator('.receipt__details'), '计入有效票');
  assert.equal(await media.locator('.receipt__note').count(), 0);
  await assertNoOverflow(media, 'counted receipt');

  await host.waitForFunction(
    () => (document.querySelector('.cue__stats')?.textContent || '').includes('9.00'),
    { timeout: 12_000 },
  );
  const liveStats = (await host.locator('.cue__stats dd').allInnerTexts()).map((text) => text.trim());
  assert.deepEqual(liveStats.slice(0, 3), ['2', '1', '1']);
  await stage.waitForFunction(
    () => document.querySelector('.qr-card__count-value')?.textContent?.trim() === '2',
    { timeout: 12_000 },
  );

  // --- Close, move to the second programme, and check state transitions -----
  log('Closing the round, checking the interlude, and moving to 《我会等》.');
  await host.locator('[data-testid="close-current"]').click();
  await stage.locator('.stage-next').waitFor({ timeout: 12_000 });
  await waitForText(stage.locator('.stage-next__title'), '我会等');
  await waitForText(tech.locator('.receipt__wait'), '等待下一首节目开始');
  await waitForText(media.locator('.receipt__wait'), '等待下一首节目开始');

  await host.locator('[data-program="wohuideng"]').getByRole('button', { name: '开始评分' }).click();
  await host.locator('[data-testid="close-current"]').waitFor();
  await waitForText(stage.locator('.stage-title'), '我会等');
  await waitForText(tech.locator('.ballot__title'), '我会等');
  await waitForText(media.locator('.ballot__title'), '我会等');
  assert.equal(await tech.locator('.dept-warning').count(), 0);
  assert.equal(await media.locator('.dept-warning').count(), 1);

  await tech.locator('[data-score="10"]').click();
  await tech.locator('[data-testid="submit-vote"]').click();
  await waitForText(tech.locator('.receipt__details'), '计入有效票');
  await media.locator('[data-score="9"]').click();
  await media.locator('[data-testid="submit-vote"]').click();
  await waitForText(media.locator('.receipt__details'), '不计入');
  await host.locator('[data-testid="close-current"]').click();
  await host.waitForFunction(
    () => !document.querySelector('[data-testid="close-current"]'),
    { timeout: 8000 },
  );

  // --- Seed the remaining five programmes through the API --------------------
  log('Seeding the remaining five programmes.');
  await apiOpen('longlidiansi');
  await apiVote('longlidiansi', 'tech', 8);
  await apiVote('longlidiansi', 'media', 9);

  await apiOpen('trouble-marker');
  await apiVote('trouble-marker', 'tech', 9);
  await apiVote('trouble-marker', 'media', 8);

  await apiOpen('womenlia');
  await apiVote('womenlia', 'tech', 9);
  await apiVote('womenlia', 'hr', 10);
  await apiVote('womenlia', 'media', 9);

  await apiOpen('daoxiang');
  await apiVote('daoxiang', 'media', 7);
  await apiVote('daoxiang', 'hr', 8);
  await apiVote('daoxiang', 'tech', 9);

  await apiOpen('zuixuanminzufeng');
  await apiVote('zuixuanminzufeng', 'tech', 9);
  await apiVote('zuixuanminzufeng', 'media', 9);
  await apiClose('zuixuanminzufeng');

  const publicBeforeReveal = await (await playwrightRequest.newContext({ baseURL: BASE })).get('/api/state');
  const publicBeforeRevealBody = await publicBeforeReveal.json();
  assert.equal(publicBeforeRevealBody.results, null);
  assert.equal(publicBeforeRevealBody.resultsRevealed, false);
  assert.equal(publicBeforeRevealBody.allClosed, true);

  // --- Reveal with a cancel step, then verify the result pages ---------------
  log('Cancelling the reveal dialog, then publishing and checking results on every surface.');
  await host.waitForFunction(
    () => {
      const button = document.querySelector('[data-testid="reveal-results"]');
      return button && !button.disabled;
    },
    { timeout: 12_000 },
  );
  await host.locator('[data-testid="reveal-results"]').click();
  await host.locator('dialog.confirm').waitFor();
  assert.equal(await host.locator('dialog.confirm').evaluate((element) => element.open), true);
  await host.locator('[data-testid="dialog-cancel"]').click();
  await host.waitForTimeout(250);
  assert.equal(await host.locator('dialog.confirm').evaluate((element) => element.open), false);
  assert.equal(await host.locator('[data-testid="retract-results"]').count(), 0);

  await host.locator('[data-testid="reveal-results"]').click();
  await host.locator('[data-testid="dialog-confirm"]').click();
  await host.locator('[data-testid="retract-results"]').waitFor();
  await waitForText(host.locator('.console__status'), '结果已公布');
  await assertNoOverflow(host, 'revealed console');

  await resultsPage.reload({ waitUntil: 'domcontentloaded' });
  await resultsPage.locator('.sheet').waitFor();
  await waitForText(resultsPage.locator('#winner-name'), '网新部');
  await waitForText(resultsPage.locator('.winner__label'), '第一名');
  assert.equal(await resultsPage.locator('.winner__score-value').innerText(), '9.75');
  const resultDepts = (await resultsPage.locator('.rank-row__dept').allInnerTexts()).map((text) => text.trim());
  assert.deepEqual(resultDepts, ['网新部', '宣传部', '外联部', '人事部', '技术部']);
  const resultRanks = (await resultsPage.locator('.rank-row__pos').allInnerTexts()).map((text) => text.trim());
  assert.deepEqual(resultRanks, ['01', '02', '03', '03', '05']);
  await waitForText(resultsPage.locator('.sheet__totals'), '有效票 12');
  await waitForText(resultsPage.locator('.sheet__totals'), '同部门未计入 4');
  await assertNoOverflow(resultsPage, 'desktop results');

  await stage.locator('.sheet').waitFor({ timeout: 12_000 });
  await waitForText(stage.locator('#winner-name'), '网新部');
  assert.equal(await stage.locator('.winner__score-value').innerText(), '9.75');

  const rootContext = await newContext({ viewport: { width: 1280, height: 900 } }, 'root');
  const rootPage = await rootContext.newPage();
  watch(rootPage, 'root');
  await rootPage.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await rootPage.waitForURL('**/results', { timeout: 8000 });
  await rootPage.locator('.sheet').waitFor();
  await waitForText(rootPage.locator('#winner-name'), '网新部');

  // --- Exports --------------------------------------------------------------
  log('Exporting vote detail and score CSVs.');
  const [votesDownload] = await Promise.all([
    host.waitForEvent('download'),
    host.getByRole('button', { name: '投票明细' }).click(),
  ]);
  assert.match(votesDownload.suggestedFilename(), /^gala-votes-\d{8}-\d{4}\.csv$/);
  const votesPath = await votesDownload.path();
  const votesCsv = readFileSync(votesPath, 'utf8');
  assert.ok(votesCsv.startsWith('\uFEFF'));
  assert.ok(votesCsv.includes('序号,节目,节目所属部门,表演形式,评分,投票部门,是否计入,投票时间'));
  assert.ok(votesCsv.includes('1,江南,技术部,合唱,9,网新部,计入,'));
  assert.ok(votesCsv.includes('1,江南,技术部,合唱,8,技术部,不计入（同部门）,'));

  const [scoresDownload] = await Promise.all([
    host.waitForEvent('download'),
    host.getByRole('button', { name: '得分表' }).click(),
  ]);
  assert.match(scoresDownload.suggestedFilename(), /^gala-scores-\d{8}-\d{4}\.csv$/);
  const scoresCsv = readFileSync(await scoresDownload.path(), 'utf8');
  assert.ok(scoresCsv.includes('部门得分'));
  assert.ok(scoresCsv.includes('网新部,9.75'));
  assert.ok(scoresCsv.includes('有效票,12'));

  // --- Reset ----------------------------------------------------------------
  log('Resetting the event and confirming the public pages return to their holding states.');
  await host.locator('[data-testid="reset-event"]').click();
  await host.locator('dialog.confirm').waitFor();
  await waitForText(host.locator('dialog.confirm'), '清空全部评分');
  await host.locator('[data-testid="dialog-confirm"]').click();
  await host.locator('.cue__empty-title').waitFor();
  await waitForText(host.locator('.cue__empty-title'), '尚未开始评分');
  assert.equal(await host.locator('.cue__title').count(), 0);
  assert.equal(await host.locator('[data-testid="reveal-results"]').isDisabled(), true);

  await resultsPage.reload({ waitUntil: 'domcontentloaded' });
  await waitForText(resultsPage.locator('.pending__title'), '尚未公布');
  await stage.waitForFunction(
    () => Boolean(document.querySelector('.playbill-title')),
    { timeout: 12_000 },
  );
  await waitForText(stage.locator('.playbill-title'), '节目单');

  const cleanState = await (await playwrightRequest.newContext({ baseURL: BASE })).get('/api/state');
  const cleanBody = await cleanState.json();
  assert.equal(cleanBody.resultsRevealed, false);
  assert.equal(cleanBody.results, null);
  assert.equal(cleanBody.currentProgramId, null);
  assert.equal(cleanBody.allClosed, false);
  assert.equal(cleanBody.programs.every((program) => program.status === 'upcoming'), true);

  log('All browser checks passed.');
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
      // already closed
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
    for (const suffix of ['', '-wal', '-shm']) {
      rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
  }
  process.exitCode = exitCode;
}
