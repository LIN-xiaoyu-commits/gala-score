<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { PhArrowSquareOut, PhDownloadSimple } from '@phosphor-icons/vue';
import BrandMark from '../components/BrandMark.vue';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import PageError from '../components/PageError.vue';
import PageLoading from '../components/PageLoading.vue';
import QrPanel from '../components/QrPanel.vue';
import {
  downloadAdminCsv,
  errorMessage,
  getAdminOverview,
  isUnauthorized,
  loginHost,
  resetEvent,
} from '../api';
import { usePolling } from '../composables/usePolling';
import { pad2, scoreText, setPageTitle } from '../format';
import { readHostToken, storeHostToken } from '../storage';
import { appBaseUrl, isLocalAddress } from '../url';
import type { AdminOverview } from '../types';

const token = ref<string | null>(readHostToken());
const password = ref('');
const loginBusy = ref(false);
const authError = ref('');
const loginNotice = ref('');
const exporting = ref<'votes' | 'scores' | null>(null);
const resetOpen = ref(false);
const resetBusy = ref(false);
const resetError = ref('');

const { data, error, loading, stale, refresh, start, stop } = usePolling<AdminOverview>(
  () => getAdminOverview(token.value as string),
  {
    interval: 3000,
    autoStart: false,
    onError: handlePollError,
  },
);

const audienceBase = computed(() => appBaseUrl(data.value?.publicUrl ?? null));
const localQr = computed(() => isLocalAddress(audienceBase.value));
const submissionCount = computed(() => data.value?.submissionCount ?? 0);

watch(
  () => data.value?.event.name,
  (name) => setPageTitle(name, '数据后台'),
  { immediate: true },
);

function handlePollError(caught: unknown) {
  if (isUnauthorized(caught)) {
    stop();
    token.value = null;
    storeHostToken(null);
    loginNotice.value = '登录已过期，请重新输入主持人密码。';
  }
}

function clearSession() {
  stop();
  token.value = null;
  storeHostToken(null);
  password.value = '';
  authError.value = '';
  exporting.value = null;
  resetOpen.value = false;
}

function logout() {
  clearSession();
}

async function submitLogin() {
  if (!password.value || loginBusy.value) return;
  loginBusy.value = true;
  authError.value = '';
  loginNotice.value = '';
  try {
    const response = await loginHost(password.value);
    storeHostToken(response.token);
    token.value = response.token;
    password.value = '';
    start();
  } catch (caught) {
    authError.value = errorMessage(caught, '登录失败，请稍后重试。');
  } finally {
    loginBusy.value = false;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function exportCsv(kind: 'votes' | 'scores') {
  if (!token.value || exporting.value) return;
  exporting.value = kind;
  try {
    const { blob, filename } = await downloadAdminCsv(token.value, kind);
    triggerDownload(blob, filename);
  } catch (caught) {
    if (isUnauthorized(caught)) handlePollError(caught);
    else authError.value = errorMessage(caught, '导出失败，请稍后重试。');
  } finally {
    exporting.value = null;
  }
}

function openReset() {
  resetError.value = '';
  resetOpen.value = true;
}

async function confirmReset() {
  if (!token.value || resetBusy.value) return;
  resetBusy.value = true;
  resetError.value = '';
  try {
    await resetEvent(token.value);
    resetOpen.value = false;
    await refresh();
  } catch (caught) {
    if (isUnauthorized(caught)) {
      resetOpen.value = false;
      handlePollError(caught);
    } else {
      resetError.value = errorMessage(caught, '清空失败，请稍后重试。');
    }
  } finally {
    resetBusy.value = false;
  }
}

onMounted(() => {
  if (token.value) start();
});
</script>

<template>
  <div class="host-page">
    <template v-if="!token">
      <header class="host-top">
        <BrandMark label="节目评分" meta="数据后台" />
        <a class="host-link" :href="audienceBase" target="_blank" rel="noopener">
          <span>观众入口</span>
          <PhArrowSquareOut :size="13" />
        </a>
      </header>

      <main id="main" class="host-login" tabindex="-1">
        <section class="login-sheet on-paper" aria-labelledby="host-login-heading">
          <p class="login-sheet__eyebrow">主持人入口</p>
          <h1 id="host-login-heading" class="login-sheet__title">主持人登录</h1>

          <form class="login-form" @submit.prevent="submitLogin">
            <label class="field" for="host-password">
              <span class="field__label">访问密码</span>
              <input
                id="host-password"
                v-model="password"
                class="field__input"
                type="password"
                name="password"
                data-testid="host-password"
                autocomplete="current-password"
                :disabled="loginBusy"
                :aria-invalid="Boolean(authError)"
                aria-describedby="host-login-error"
                autofocus
              />
            </label>

            <p v-if="authError || loginNotice" id="host-login-error" class="login-form__error" role="alert">
              {{ authError || loginNotice }}
            </p>

            <button
              type="submit"
              class="btn btn--ink btn--block login-form__submit"
              data-testid="host-login-submit"
              :disabled="!password || loginBusy"
            >
              {{ loginBusy ? '正在验证…' : '进入后台' }}
            </button>
          </form>
        </section>
      </main>
    </template>

    <template v-else-if="data">
      <header class="host-top">
        <BrandMark :label="data.event.name" meta="数据后台" />
        <nav class="host-nav" aria-label="后台导航">
          <a class="host-link" :href="audienceBase" target="_blank" rel="noopener">
            <span>观众页</span>
            <PhArrowSquareOut :size="13" />
          </a>
          <button type="button" class="host-link host-link--button" data-testid="logout" @click="logout">
            退出
          </button>
        </nav>
      </header>

      <main id="main" class="console" tabindex="-1">
        <div class="console__head">
          <div>
            <p class="console__eyebrow">节目评分</p>
            <h1 class="console__title">数据后台</h1>
          </div>
          <p class="console__status" data-testid="submission-count">
            已收到 <strong>{{ submissionCount }}</strong> 份评分
          </p>
        </div>

        <div v-if="stale" class="net-banner" role="status">网络波动，正在重连…</div>

        <section class="summary" aria-label="评分概览">
          <dl class="stats">
            <div class="stats__item">
              <dt>已提交</dt>
              <dd class="numeral">{{ submissionCount }}</dd>
            </div>
            <div class="stats__item">
              <dt>有效票</dt>
              <dd class="numeral">{{ data.results.totals.countedVotes }}</dd>
            </div>
            <div class="stats__item">
              <dt>同部门未计入</dt>
              <dd class="numeral">{{ data.results.totals.excludedVotes }}</dd>
            </div>
            <div class="stats__item">
              <dt>节目数</dt>
              <dd class="numeral">{{ data.results.programs.length }}</dd>
            </div>
          </dl>
        </section>

        <div class="console__grid">
          <section class="panel qr-panel" aria-labelledby="audience-qr-heading">
            <div class="panel__head">
              <div>
                <p class="panel__eyebrow">观众入口</p>
                <h2 id="audience-qr-heading" class="panel__title">扫码评分</h2>
              </div>
            </div>
            <QrPanel
              :url="audienceBase"
              label="观众扫码进入评分"
              :count="submissionCount"
              count-unit="人已提交"
              size="compact"
              show-url
            />
            <p v-if="localQr" class="local-warning" role="note">
              当前是本机地址，手机无法扫码；请用公网地址打开后台，并在后端设置 PUBLIC_URL。
            </p>
          </section>

          <section class="panel" aria-labelledby="dept-heading">
            <div class="panel__head">
              <div>
                <p class="panel__eyebrow">排名</p>
                <h2 id="dept-heading" class="panel__title">部门得分</h2>
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">名次</th>
                    <th scope="col">部门</th>
                    <th scope="col">得分</th>
                    <th scope="col">有效票</th>
                    <th scope="col">不计入</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="department in data.results.departments" :key="department.id">
                    <td class="numeral">{{ department.rank === null ? '—' : pad2(department.rank) }}</td>
                    <th scope="row">{{ department.name }}</th>
                    <td class="numeral data-table__score">{{ scoreText(department.score) }}</td>
                    <td class="numeral">{{ department.validVotes }}</td>
                    <td class="numeral">{{ department.excludedVotes }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section class="panel panel--programs" aria-labelledby="programs-heading">
          <div class="panel__head">
            <div>
              <p class="panel__eyebrow">明细</p>
              <h2 id="programs-heading" class="panel__title">节目平均分</h2>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table data-table--programs">
              <thead>
                <tr>
                  <th scope="col">序号</th>
                  <th scope="col">节目</th>
                  <th scope="col">部门</th>
                  <th scope="col">表演形式</th>
                  <th scope="col">平均分</th>
                  <th scope="col">有效票</th>
                  <th scope="col">不计入</th>
                  <th scope="col">总票数</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="program in data.results.programs" :key="program.id">
                  <td class="numeral">{{ pad2(program.order) }}</td>
                  <th scope="row" class="data-table__program">{{ program.title }}</th>
                  <td>{{ program.departmentName }}</td>
                  <td>{{ program.type || '—' }}</td>
                  <td class="numeral data-table__score">{{ scoreText(program.average) }}</td>
                  <td class="numeral">{{ program.countedVotes }}</td>
                  <td class="numeral">{{ program.excludedVotes }}</td>
                  <td class="numeral">{{ program.totalVotes }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="tools" aria-labelledby="tools-heading">
          <div>
            <p class="panel__eyebrow">数据</p>
            <h2 id="tools-heading" class="panel__title">导出与重置</h2>
          </div>
          <div class="tools__actions">
            <div class="tools__exports">
              <button
                type="button"
                class="btn btn--ghost"
                data-testid="export-votes"
                :disabled="exporting !== null"
                @click="exportCsv('votes')"
              >
                <PhDownloadSimple :size="15" />
                <span>{{ exporting === 'votes' ? '导出中…' : '投票明细' }}</span>
              </button>
              <button
                type="button"
                class="btn btn--ghost"
                data-testid="export-scores"
                :disabled="exporting !== null"
                @click="exportCsv('scores')"
              >
                <PhDownloadSimple :size="15" />
                <span>{{ exporting === 'scores' ? '导出中…' : '得分表' }}</span>
              </button>
            </div>
            <button type="button" class="danger-link" data-testid="reset-event" @click="openReset">
              清空全部评分
            </button>
          </div>
        </section>
      </main>

      <ConfirmDialog
        :open="resetOpen"
        title="清空全部评分？"
        description="将删除所有观众提交的评分，无法恢复。建议先导出投票明细和得分表。"
        confirm-label="清空并重置"
        danger
        :busy="resetBusy"
        :error="resetError"
        @confirm="confirmReset"
        @cancel="resetOpen = false"
      />
    </template>

    <template v-else-if="error && !loading">
      <main id="main" class="host-login" tabindex="-1">
        <PageError
          title="暂时读不到数据"
          :message="errorMessage(error, '请检查网络后再试一次。')"
          @retry="refresh"
        />
      </main>
    </template>

    <PageLoading v-else label="正在读取后台数据" />
  </div>
</template>

<style scoped>
.host-page {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
}

.host-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 24px;
  width: 100%;
  max-width: 1320px;
  margin: 0 auto;
  padding: calc(18px + env(safe-area-inset-top)) var(--page-pad) 12px;
}

.host-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 18px;
}

.host-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 44px;
  padding: 0;
  color: var(--bone-soft);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.02em;
  transition: color 0.18s ease;
}

.host-link:hover {
  color: var(--bone-strong);
}

.host-link--button {
  color: var(--bone-faint);
}

.host-link--button:hover {
  color: var(--accent-bright);
}

/* Login ----------------------------------------------------------------- */

.host-login {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: clamp(24px, 6vh, 64px) var(--page-pad) calc(48px + env(safe-area-inset-bottom));
}

.login-sheet {
  width: min(100%, 410px);
  padding: clamp(28px, 4vw, 38px) clamp(22px, 3.2vw, 34px) clamp(24px, 3vw, 30px);
  border-top: 3px solid var(--accent);
  border-radius: var(--radius);
  background: var(--paper);
  box-shadow:
    0 40px 110px rgba(0, 0, 0, 0.42),
    0 1px 0 rgba(255, 255, 255, 0.32) inset;
  animation: rise 0.65s var(--ease-out) both;
}

.login-sheet__eyebrow {
  color: var(--paper-soft);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.16em;
}

.login-sheet__title {
  margin-top: 8px;
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: clamp(1.7rem, 3.4vw, 2rem);
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.02em;
}

.login-form {
  margin-top: 24px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field__label {
  color: var(--paper-soft);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.12em;
}

.field__input {
  width: 100%;
  height: 50px;
  padding: 0 14px;
  border: 1px solid var(--paper-line-strong);
  border-radius: var(--radius);
  background: var(--paper-raised);
  color: var(--paper-ink);
  font-size: 16px;
  line-height: 1.4;
  letter-spacing: 0.04em;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease;
}

.field__input:hover:not(:disabled) {
  border-color: rgba(19, 24, 17, 0.52);
}

.field__input:focus {
  outline: none;
  border-color: var(--paper-ink);
  box-shadow: 0 0 0 3px rgba(19, 24, 17, 0.14);
}

.field__input:disabled {
  opacity: 0.6;
}

.login-form__error {
  margin-top: 12px;
  color: var(--accent-deep);
  font-size: 12.5px;
  line-height: 1.65;
}

.login-form__submit {
  min-height: 52px;
  margin-top: 20px;
  font-size: 15px;
}

.net-banner {
  margin-bottom: 18px;
  padding: 8px 12px;
  border: 1px solid var(--accent-line);
  color: var(--bone-soft);
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: 0.02em;
}

/* Dashboard ------------------------------------------------------------- */

.console {
  width: 100%;
  max-width: 1320px;
  margin: 0 auto;
  padding: 4px var(--page-pad) calc(44px + env(safe-area-inset-bottom));
}

.console__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px 24px;
  margin-bottom: clamp(18px, 2.6vw, 28px);
}

.console__eyebrow {
  color: var(--accent-bright);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.16em;
}

.console__title {
  margin-top: 6px;
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(1.8rem, 3vw, 2.25rem);
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: 0.025em;
}

.console__status {
  color: var(--bone-muted);
  font-size: 12px;
  line-height: 1.6;
  letter-spacing: 0.04em;
}

.console__status strong {
  color: var(--bone-strong);
  font-family: var(--font-display);
  font-size: 1.45em;
  font-weight: 600;
  font-style: italic;
  line-height: 1;
  padding: 0 2px;
}

.summary {
  margin-bottom: clamp(16px, 2.4vw, 24px);
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.stats__item {
  padding: 15px 0 16px;
}

.stats__item + .stats__item {
  padding-left: clamp(14px, 2vw, 24px);
  border-left: 1px solid var(--line);
}

.stats dt {
  color: var(--bone-faint);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.1em;
}

.stats dd {
  margin-top: 6px;
  color: var(--bone-strong);
  font-size: clamp(1.6rem, 3vw, 2rem);
  line-height: 1;
}

.console__grid {
  display: grid;
  grid-template-columns: minmax(0, 0.78fr) minmax(0, 1.22fr);
  align-items: start;
  gap: clamp(22px, 3vw, 34px);
}

.panel {
  min-width: 0;
}

.panel__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.panel__eyebrow {
  color: var(--bone-faint);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.14em;
}

.panel__title {
  margin-top: 5px;
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.05em;
}

.qr-panel {
  padding: 16px;
  border: 1px solid var(--line);
}

.local-warning {
  margin-top: 12px;
  color: var(--accent-bright);
  font-size: 11.5px;
  line-height: 1.65;
}

.table-wrap {
  overflow-x: auto;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.data-table {
  width: 100%;
  min-width: 470px;
  border-collapse: collapse;
  text-align: left;
}

.data-table--programs {
  min-width: 760px;
}

.data-table th,
.data-table td {
  padding: 11px 10px;
  border-bottom: 1px solid var(--line);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
  vertical-align: baseline;
}

.data-table thead th {
  color: var(--bone-faint);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.data-table tbody th {
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.data-table tbody tr:last-child th,
.data-table tbody tr:last-child td {
  border-bottom: 0;
}

.data-table td {
  color: var(--bone-soft);
}

.data-table .numeral {
  font-variant-numeric: tabular-nums;
}

.data-table__score {
  color: var(--bone-strong) !important;
  font-family: var(--font-display);
  font-size: 16px;
  font-style: italic;
  font-weight: 600;
}

.data-table__program {
  white-space: normal !important;
}

.panel--programs {
  margin-top: clamp(26px, 4vw, 38px);
}

.tools {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px 24px;
  margin-top: clamp(28px, 4vw, 42px);
  padding-top: 20px;
  border-top: 1px solid var(--line);
}

.tools__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px 22px;
}

.tools__exports {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.tools__exports .btn {
  gap: 7px;
  min-height: 42px;
  padding: 0 14px;
  font-size: 12.5px;
}

.danger-link {
  min-height: 44px;
  color: var(--bone-faint);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.03em;
  transition: color 0.18s ease;
}

.danger-link:hover {
  color: var(--accent-bright);
}

@media (max-width: 900px) {
  .console__grid {
    grid-template-columns: 1fr;
  }

  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .stats__item:nth-child(3) {
    padding-left: 0;
    border-left: 0;
    border-top: 1px solid var(--line);
  }

  .stats__item:nth-child(4) {
    border-top: 1px solid var(--line);
  }

  .stats__item:nth-child(n + 3) {
    padding-top: 13px;
  }
}

@media (max-width: 520px) {
  .console__head {
    align-items: flex-start;
  }

  .console__status {
    padding-bottom: 2px;
  }

  .qr-panel {
    padding: 12px;
  }

  .data-table th,
  .data-table td {
    padding: 10px 8px;
  }
}
</style>
