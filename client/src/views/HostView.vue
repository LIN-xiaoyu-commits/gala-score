<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  PhArrowSquareOut,
  PhDownloadSimple,
  PhWarningCircle,
  PhX,
} from '@phosphor-icons/vue';
import BrandMark from '../components/BrandMark.vue';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import PageError from '../components/PageError.vue';
import PageLoading from '../components/PageLoading.vue';
import QrPanel from '../components/QrPanel.vue';
import {
  ApiError,
  adminProgramAction,
  downloadAdminCsv,
  errorMessage,
  getAdminOverview,
  isUnauthorized,
  loginHost,
  resetEvent,
  retractResults,
  revealResults,
} from '../api';
import { usePolling } from '../composables/usePolling';
import { hasLatinTitle, pad2, scoreText, setPageTitle } from '../format';
import { readHostToken, storeHostToken } from '../storage';
import { appBaseUrl, isLocalAddress } from '../url';
import type { AdminOverview, ProgramResult, ProgramStatus } from '../types';

type DialogState =
  | { type: 'reveal' }
  | { type: 'retract' }
  | { type: 'reset' }
  | { type: 'skip'; program: ProgramResult }
  | { type: 'reopen'; program: ProgramResult };

const token = ref<string | null>(readHostToken());
const password = ref('');
const loginBusy = ref(false);
const authError = ref('');
const loginNotice = ref('');
const actionError = ref('');
const busyAction = ref<string | null>(null);
const exporting = ref<'votes' | 'scores' | null>(null);
const dialog = ref<DialogState | null>(null);
const dialogBusy = ref(false);
const dialogError = ref('');

const { data, error, loading, stale, refresh, start, stop } = usePolling<AdminOverview>(
  () => getAdminOverview(token.value as string),
  {
    interval: 3000,
    autoStart: false,
    onError: (caught) => handlePollError(caught),
  },
);

const audienceBase = computed(() => appBaseUrl(data.value?.publicUrl ?? null));
const localQr = computed(() => isLocalAddress(audienceBase.value));
const anyOpen = computed(() => Boolean(data.value?.votingOpen));
const isRevealed = computed(() => Boolean(data.value?.resultsRevealed));

const current = computed<ProgramResult | null>(() => {
  const overview = data.value;
  if (!overview?.currentProgramId) return null;
  return overview.results.programs.find((program) => program.id === overview.currentProgramId) ?? null;
});

const topStatus = computed(() => {
  if (!data.value) return { text: '', live: false };
  if (data.value.votingOpen) return { text: '评分进行中', live: true };
  if (data.value.resultsRevealed) return { text: '结果已公布', live: false };
  if (data.value.allClosed) return { text: '评分已结束，待公布', live: false };
  return { text: '等待开始', live: false };
});

const currentStatus = computed(() => {
  if (!current.value) return '尚未开始';
  if (current.value.status === 'open') return '评分进行中';
  if (isRevealed.value) return '结果已公布';
  if (data.value?.allClosed) return '评分已结束';
  return '本轮已结束';
});

const currentHint = computed(() => {
  if (!current.value) return '在节目流程中选择一个节目，点击「开始评分」。';
  if (current.value.status === 'open') return '';
  if (isRevealed.value) return '结果已公布。需要修改时，可在节目流程中重新开放任一节目。';
  if (data.value?.allClosed) {
    return '全部节目已结束，可在下方公布最终结果；需要修改时可在节目流程中重新开放。';
  }
  return '可在节目流程中重新开放其他节目，或开始尚未评分的节目。';
});

const dialogCopy = computed(() => {
  const state = dialog.value;
  if (!state) {
    return { title: '', description: '', confirmLabel: '确定', danger: false };
  }
  switch (state.type) {
    case 'reveal':
      return {
        title: '公布最终结果？',
        description: '公布后，所有观众打开结果页都会看到部门排名。公布后仍可撤回，建议先核对数据。',
        confirmLabel: '公布最终结果',
        danger: false,
      };
    case 'retract':
      return {
        title: '撤回已公布的结果？',
        description: '观众的结果页会立即隐藏排名，直到再次公布。',
        confirmLabel: '撤回结果',
        danger: true,
      };
    case 'reset':
      return {
        title: '清空全部评分？',
        description: '将删除所有投票、重置节目状态并隐藏已公布的结果，无法恢复。建议先导出投票明细。',
        confirmLabel: '清空并重置',
        danger: true,
      };
    case 'skip':
      return {
        title: `跳过《${state.program.title}》？`,
        description: '该节目会标记为已结束，不参与部门平均分；之后仍可重新开放，让观众评分。',
        confirmLabel: '跳过节目',
        danger: true,
      };
    case 'reopen':
      return {
        title: `重新开放《${state.program.title}》？`,
        description: '重新开放会撤回已公布的最终结果，并重新接收该节目的评分。',
        confirmLabel: '重新开放并撤回',
        danger: false,
      };
    default:
      return { title: '', description: '', confirmLabel: '确定', danger: false };
  }
});

watch(
  () => data.value?.event.name,
  (name) => setPageTitle(name, '主持人控台'),
  { immediate: true },
);

onMounted(() => {
  if (token.value) start();
});

function handlePollError(caught: unknown) {
  if (isUnauthorized(caught)) clearSession('登录已过期，请重新输入主持人密码。');
}

function clearSession(notice = '') {
  stop();
  token.value = null;
  storeHostToken(null);
  data.value = null;
  error.value = null;
  stale.value = false;
  loading.value = true;
  password.value = '';
  authError.value = '';
  loginNotice.value = notice;
  actionError.value = '';
  busyAction.value = null;
  exporting.value = null;
  dialog.value = null;
  dialogError.value = '';
}

function logout() {
  clearSession('');
}

function handleUnauthorized() {
  clearSession('登录已过期，请重新输入主持人密码。');
}

async function submitLogin() {
  if (loginBusy.value || !password.value) return;
  loginBusy.value = true;
  authError.value = '';
  loginNotice.value = '';
  try {
    const response = await loginHost(password.value);
    token.value = response.token;
    storeHostToken(response.token);
    password.value = '';
    data.value = null;
    error.value = null;
    stale.value = false;
    loading.value = true;
    start();
  } catch (caught) {
    authError.value = errorMessage(caught, '登录失败，请稍后再试。');
    if (caught instanceof ApiError && caught.code === 'INVALID_PASSWORD') password.value = '';
  } finally {
    loginBusy.value = false;
  }
}

function onPasswordInput() {
  authError.value = '';
  loginNotice.value = '';
}

function applyOverview(overview: AdminOverview) {
  data.value = overview;
  // Invalidate any poll that was already in flight before this action.
  stop();
  start();
}

async function runDirect(key: string, action: () => Promise<AdminOverview>) {
  if (!token.value || busyAction.value) return;
  actionError.value = '';
  busyAction.value = key;
  try {
    const overview = await action();
    if (!token.value) return;
    applyOverview(overview);
  } catch (caught) {
    if (isUnauthorized(caught)) handleUnauthorized();
    else actionError.value = errorMessage(caught, '操作失败，请重试。');
  } finally {
    busyAction.value = null;
  }
}

function startProgram(program: ProgramResult) {
  if (!token.value || anyOpen.value) return;
  void runDirect(`open:${program.id}`, () => adminProgramAction(token.value as string, program.id, 'open'));
}

function reopenProgram(program: ProgramResult) {
  if (!token.value || anyOpen.value) return;
  if (isRevealed.value) {
    openReopenDialog(program);
    return;
  }
  void runDirect(`open:${program.id}`, () => adminProgramAction(token.value as string, program.id, 'open'));
}

function closeCurrent() {
  if (!token.value || !current.value || current.value.status !== 'open') return;
  const programId = current.value.id;
  void runDirect('close', () => adminProgramAction(token.value as string, programId, 'close'));
}

function openSkipDialog(program: ProgramResult) {
  dialogError.value = '';
  dialog.value = { type: 'skip', program };
}

function openReopenDialog(program: ProgramResult) {
  dialogError.value = '';
  dialog.value = { type: 'reopen', program };
}

function openRevealDialog() {
  dialogError.value = '';
  dialog.value = { type: 'reveal' };
}

function openRetractDialog() {
  dialogError.value = '';
  dialog.value = { type: 'retract' };
}

function openResetDialog() {
  dialogError.value = '';
  dialog.value = { type: 'reset' };
}

function closeDialog() {
  if (dialogBusy.value) return;
  dialog.value = null;
  dialogError.value = '';
}

async function confirmDialog() {
  const state = dialog.value;
  if (!state || !token.value || dialogBusy.value) return;
  dialogBusy.value = true;
  dialogError.value = '';
  const authToken = token.value;
  try {
    let overview: AdminOverview;
    if (state.type === 'reveal') overview = await revealResults(authToken);
    else if (state.type === 'retract') overview = await retractResults(authToken);
    else if (state.type === 'reset') overview = await resetEvent(authToken);
    else if (state.type === 'skip') overview = await adminProgramAction(authToken, state.program.id, 'skip');
    else overview = await adminProgramAction(authToken, state.program.id, 'open');

    if (!token.value) return;
    dialog.value = null;
    dialogError.value = '';
    applyOverview(overview);
  } catch (caught) {
    if (isUnauthorized(caught)) {
      dialog.value = null;
      handleUnauthorized();
    } else {
      dialogError.value = errorMessage(caught, '操作失败，请重试。');
    }
  } finally {
    dialogBusy.value = false;
  }
}

async function exportCsv(kind: 'votes' | 'scores') {
  if (!token.value || exporting.value) return;
  actionError.value = '';
  exporting.value = kind;
  try {
    const { blob, filename } = await downloadAdminCsv(token.value, kind);
    triggerDownload(blob, filename);
  } catch (caught) {
    if (isUnauthorized(caught)) handleUnauthorized();
    else actionError.value = errorMessage(caught, '导出失败，请重试。');
  } finally {
    exporting.value = null;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function statusLabel(status: ProgramStatus): string {
  if (status === 'open') return '评分中';
  if (status === 'closed') return '已结束';
  return '未开始';
}
</script>

<template>
  <div class="host-page">
    <!-- Login -->
    <template v-if="!token">
      <header class="host-top">
        <BrandMark label="节目评分" meta="主持人控台" />
        <a class="host-link" href="/" target="_blank" rel="noopener">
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
                @input="onPasswordInput"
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
              {{ loginBusy ? '正在验证…' : '进入控台' }}
            </button>
          </form>
        </section>
      </main>
    </template>

    <!-- Console -->
    <template v-else-if="data">
      <header class="host-top">
        <BrandMark :label="data.event.name" meta="节目评分" />
        <nav class="host-nav" aria-label="控台导航">
          <a class="host-link" href="/" target="_blank" rel="noopener">
            <span>观众页</span>
            <PhArrowSquareOut :size="13" />
          </a>
          <a class="host-link" href="/stage" target="_blank" rel="noopener">
            <span>舞台大屏</span>
            <PhArrowSquareOut :size="13" />
          </a>
          <button type="button" class="host-link host-link--button" @click="logout">退出</button>
        </nav>
      </header>

      <main id="main" class="console" tabindex="-1">
        <div class="console__head">
          <h1 class="console__title">主持人控台</h1>
          <span class="console__status" :class="{ 'is-live': topStatus.live }">
            <i class="dot" aria-hidden="true"></i>
            {{ topStatus.text }}
          </span>
        </div>

        <div v-if="stale" class="net-banner" role="status">网络波动，正在重连…</div>

        <div v-if="actionError" class="alert" role="alert">
          <span>{{ actionError }}</span>
          <button type="button" class="alert__dismiss" aria-label="关闭提示" @click="actionError = ''">
            <PhX :size="14" />
          </button>
        </div>

        <section class="cue" aria-labelledby="current-heading">
          <header class="cue__head">
            <h2 id="current-heading">当前节目</h2>
            <span class="cue__state" :class="{ 'is-live': current?.status === 'open' }">
              <i class="dot" aria-hidden="true"></i>
              {{ currentStatus }}
            </span>
          </header>

          <div v-if="current" class="cue__grid">
            <div class="cue__info">
              <p class="cue__order">第 {{ current.order }} 首 / 共 {{ data.results.programs.length }} 首</p>
              <h3 class="cue__title" :class="{ 'is-latin': hasLatinTitle(current.title) }">
                {{ current.title }}
              </h3>
              <p class="cue__byline">
                {{ current.departmentName }}<template v-if="current.type"> · {{ current.type }}</template>
              </p>

              <dl class="cue__stats">
                <div>
                  <dt>已参与</dt>
                  <dd class="numeral">{{ current.totalVotes }}</dd>
                </div>
                <div>
                  <dt>有效票</dt>
                  <dd class="numeral">{{ current.countedVotes }}</dd>
                </div>
                <div>
                  <dt>同部门未计入</dt>
                  <dd class="numeral">{{ current.excludedVotes }}</dd>
                </div>
                <div>
                  <dt>有效平均分</dt>
                  <dd class="numeral">{{ scoreText(current.average) }}</dd>
                </div>
              </dl>

              <div class="cue__actions">
                <button
                  v-if="current.status === 'open'"
                  type="button"
                  class="btn btn--accent cue__close"
                  data-testid="close-current"
                  :disabled="busyAction !== null"
                  @click="closeCurrent"
                >
                  {{ busyAction === 'close' ? '正在结束…' : '结束评分' }}
                </button>
                <p v-else class="cue__hint">{{ currentHint }}</p>
              </div>
            </div>

            <aside v-if="current.status === 'open'" class="cue__qr">
              <QrPanel
                :url="audienceBase"
                label="扫码进入评分"
                :count="data.currentVoteCount"
                count-unit="人参与"
                size="compact"
                show-url
              />
              <p v-if="localQr" class="cue__warn" role="note">
                <PhWarningCircle :size="14" />
                <span>当前二维码指向本机地址，手机无法扫码。请通过公网域名访问，或在 .env 设置 PUBLIC_URL。</span>
              </p>
            </aside>

            <aside v-else class="cue__aside">
              <p class="cue__aside-label">{{ current.status === 'closed' ? '本轮已结束' : '尚未开始' }}</p>
              <p class="cue__aside-text">
                {{
                  current.status === 'closed'
                    ? isRevealed
                      ? '最终结果已公布。'
                      : '重新开放后，这里会再次出现现场二维码。'
                    : '开始评分后，这里会显示现场二维码。'
                }}
              </p>
            </aside>
          </div>

          <div v-else class="cue__empty">
            <p class="cue__empty-title">尚未开始评分</p>
            <p class="cue__empty-text">{{ currentHint }}</p>
          </div>
        </section>

        <div class="console__grid">
          <section class="schedule" aria-labelledby="schedule-heading">
            <header class="section-head">
              <h2 id="schedule-heading">节目流程</h2>
              <span class="section-head__note">共 {{ data.results.programs.length }} 首</span>
            </header>

            <ol class="cue-list">
              <li
                v-for="program in data.results.programs"
                :key="program.id"
                class="row"
                :class="`is-${program.status}`"
                :data-program="program.id"
              >
                <span class="row__order numeral" aria-hidden="true">{{ pad2(program.order) }}</span>
                <div class="row__main">
                  <div class="row__title-line">
                    <h3 class="row__title" :class="{ 'is-latin': hasLatinTitle(program.title) }">
                      {{ program.title }}
                    </h3>
                    <span class="row__status">
                      <i class="dot" aria-hidden="true"></i>
                      {{ statusLabel(program.status) }}
                    </span>
                  </div>
                  <p class="row__meta">
                    {{ program.departmentName }}<template v-if="program.type"> · {{ program.type }}</template>
                    <span v-if="program.average !== null" class="row__avg">
                      · 平均 {{ program.average.toFixed(2) }}
                    </span>
                  </p>
                </div>
                <div class="row__actions">
                  <template v-if="program.status === 'upcoming'">
                    <button
                      type="button"
                      class="btn btn--ghost btn--sm"
                      :disabled="anyOpen || busyAction !== null"
                      @click="startProgram(program)"
                    >
                      {{ busyAction === `open:${program.id}` ? '处理中' : '开始评分' }}
                    </button>
                    <button
                      type="button"
                      class="quiet-btn"
                      :disabled="busyAction !== null"
                      @click="openSkipDialog(program)"
                    >
                      跳过
                    </button>
                  </template>
                  <button
                    v-else-if="program.status === 'closed'"
                    type="button"
                    class="btn btn--ghost btn--sm"
                    :disabled="anyOpen || busyAction !== null"
                    @click="reopenProgram(program)"
                  >
                    {{ busyAction === `open:${program.id}` ? '处理中' : '重新开放' }}
                  </button>
                </div>
              </li>
            </ol>

            <p v-if="anyOpen" class="schedule__note">同一时间只开放一个节目，请先结束当前评分。</p>
            <p v-else-if="isRevealed" class="schedule__note">重新开放任一节目会撤回已公布的结果。</p>
          </section>

          <section class="preview" aria-labelledby="preview-heading">
            <header class="section-head">
              <h2 id="preview-heading">得分预览</h2>
              <span class="section-head__note">仅控台可见</span>
            </header>

            <div class="preview__totals">
              <span>有效票 <strong class="numeral">{{ data.results.totals.countedVotes }}</strong></span>
              <span>同部门未计入 <strong class="numeral">{{ data.results.totals.excludedVotes }}</strong></span>
            </div>

            <ol class="score-list">
              <li
                v-for="department in data.results.departments"
                :key="department.id"
                class="score-row"
                :class="{ 'is-unranked': department.rank === null, 'is-first': department.rank === 1 }"
              >
                <span class="score-row__rank numeral" aria-hidden="true">{{ department.rank ?? '未' }}</span>
                <div class="score-row__main">
                  <div class="score-row__line">
                    <h3 class="score-row__dept">{{ department.name }}</h3>
                    <span class="score-row__score numeral">{{ scoreText(department.score) }}</span>
                  </div>
                  <ul class="score-row__programs" :aria-label="`${department.name}各节目得分`">
                    <li v-for="program in department.programs" :key="program.id">
                      <span>{{ program.title }}</span>
                      <span class="numeral">{{ program.average === null ? '暂无' : program.average.toFixed(2) }}</span>
                      <span>{{ program.countedVotes }} 票</span>
                    </li>
                  </ul>
                </div>
              </li>
            </ol>
          </section>
        </div>

        <section class="publish" aria-labelledby="publish-heading">
          <div class="publish__copy">
            <h2 id="publish-heading">最终结果</h2>
            <p class="publish__desc">
              {{
                isRevealed
                  ? '结果已公布，观众可在结果页查看。'
                  : data.canReveal
                    ? '所有节目已结束，可以公布最终排名。'
                    : data.revealBlockedReason || ''
              }}
            </p>
          </div>
          <div class="publish__action">
            <button
              type="button"
              class="btn"
              :class="isRevealed ? 'btn--ghost' : 'btn--accent'"
              :data-testid="isRevealed ? 'retract-results' : 'reveal-results'"
              :disabled="(!isRevealed && !data.canReveal) || busyAction !== null"
              @click="isRevealed ? openRetractDialog() : openRevealDialog()"
            >
              {{ isRevealed ? '撤回公布' : '公布最终结果' }}
            </button>
          </div>
        </section>

        <footer class="tools">
          <div class="tools__exports">
            <span class="tools__label">导出</span>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              :disabled="exporting !== null"
              @click="exportCsv('votes')"
            >
              <PhDownloadSimple :size="15" />
              <span>{{ exporting === 'votes' ? '导出中…' : '投票明细' }}</span>
            </button>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              :disabled="exporting !== null"
              @click="exportCsv('scores')"
            >
              <PhDownloadSimple :size="15" />
              <span>{{ exporting === 'scores' ? '导出中…' : '得分表' }}</span>
            </button>
          </div>
          <button type="button" class="danger-link" data-testid="reset-event" @click="openResetDialog">
            清空重置
          </button>
        </footer>
      </main>

      <ConfirmDialog
        :open="Boolean(dialog)"
        :title="dialogCopy.title"
        :description="dialogCopy.description"
        :confirm-label="dialogCopy.confirmLabel"
        :danger="dialogCopy.danger"
        :busy="dialogBusy"
        :error="dialogError"
        @confirm="confirmDialog"
        @cancel="closeDialog"
      />
    </template>

    <!-- Network error with a token still present -->
    <PageError
      v-else-if="error && !loading"
      title="读取控台失败"
      :message="errorMessage(error, '请检查网络后再试一次。')"
      @retry="refresh"
    />

    <PageLoading v-else label="正在读取控台" />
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

/* Host login ------------------------------------------------------------- */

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

.field__input::placeholder {
  color: var(--paper-muted);
}

.field__input:hover:not(:disabled) {
  border-color: rgba(19, 24, 17, 0.52);
}

.field__input:focus {
  outline: none;
  border-color: var(--paper-ink);
  box-shadow: 0 0 0 3px rgba(19, 24, 17, 0.14);
}

.field__input:focus-visible {
  outline: none;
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

/* Console ---------------------------------------------------------------- */

.console {
  width: 100%;
  max-width: 1320px;
  margin: 0 auto;
  padding: 4px var(--page-pad) calc(44px + env(safe-area-inset-bottom));
}

.console__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 24px;
  margin-bottom: clamp(16px, 2.4vw, 26px);
}

.console__title {
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(1.8rem, 3vw, 2.25rem);
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: 0.025em;
}

.console__status,
.cue__state {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--bone-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.09em;
  white-space: nowrap;
}

.dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--bone-faint);
  flex: none;
}

.console__status.is-live,
.cue__state.is-live {
  color: var(--accent-bright);
}

.console__status.is-live .dot,
.cue__state.is-live .dot {
  background: var(--accent-bright);
  animation: live-pulse 2s ease-in-out infinite;
}

.net-banner {
  margin-bottom: 14px;
  padding: 8px 12px;
  border-left: 2px solid var(--accent);
  background: rgba(182, 53, 32, 0.1);
  color: var(--bone-soft);
  font-size: 12px;
  line-height: 1.5;
}

.alert {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  padding: 10px 12px;
  border-left: 2px solid var(--accent);
  background: var(--accent-wash);
  color: var(--bone-soft);
  font-size: 12.5px;
  line-height: 1.65;
}

.alert__dismiss {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -3px -4px -3px 0;
  color: var(--bone-muted);
  transition: color 0.18s ease;
}

.alert__dismiss:hover {
  color: var(--bone);
}

.cue {
  padding: 16px 0 22px;
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line);
}

.cue__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.cue__head h2,
.section-head h2,
.publish__copy h2 {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.035em;
}

.cue__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(210px, 252px);
  align-items: start;
  gap: clamp(24px, 4vw, 56px);
  margin-top: 14px;
}

.cue__order {
  color: var(--bone-faint);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.11em;
}

.cue__title {
  margin-top: 5px;
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(2.2rem, 4.2vw, 3.1rem);
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.025em;
  text-wrap: balance;
}

.cue__title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  line-height: 1.05;
  letter-spacing: -0.01em;
}

.cue__byline {
  margin-top: 8px;
  color: var(--bone-soft);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.cue__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px 20px;
  max-width: 560px;
  margin-top: 18px;
}

.cue__stats dt {
  color: var(--bone-faint);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.1em;
}

.cue__stats dd {
  margin-top: 3px;
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.01em;
}

.cue__actions {
  margin-top: 18px;
}

.cue__close {
  min-height: 44px;
  padding: 0 22px;
  font-size: 14px;
}

.cue__hint {
  color: var(--bone-muted);
  font-size: 12.5px;
  line-height: 1.65;
}

.cue__qr {
  justify-self: end;
  width: 100%;
  max-width: 252px;
}

.cue__warn {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 10px;
  color: var(--accent-bright);
  font-size: 11px;
  line-height: 1.65;
}

.cue__warn svg {
  flex: none;
  margin-top: 3px;
}

.cue__aside {
  justify-self: end;
  width: 100%;
  max-width: 252px;
  padding-left: 16px;
  border-left: 1px solid var(--line);
}

.cue__aside-label {
  color: var(--bone-faint);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.12em;
}

.cue__aside-text {
  margin-top: 7px;
  color: var(--bone-muted);
  font-size: 12px;
  line-height: 1.7;
}

.cue__empty {
  margin-top: 14px;
}

.cue__empty-title {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 20px;
  font-weight: 600;
}

.cue__empty-text {
  margin-top: 6px;
  color: var(--bone-muted);
  font-size: 12.5px;
  line-height: 1.65;
}

.console__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
  align-items: start;
  gap: clamp(28px, 4vw, 56px);
  margin-top: clamp(24px, 3.4vw, 40px);
}

.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 9px;
}

.section-head__note {
  color: var(--bone-faint);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.08em;
}

.cue-list {
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 10px;
  padding: 11px 0;
}

.row + .row {
  border-top: 1px solid var(--line);
}

.row__order {
  color: var(--bone-faint);
  font-size: 11px;
  letter-spacing: 0.04em;
}

.row.is-open .row__order {
  color: var(--accent-bright);
}

.row__main {
  min-width: 0;
}

.row__title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
}

.row__title {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.015em;
}

.row__title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 18px;
  letter-spacing: 0.01em;
}

.row__status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--bone-faint);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

.row.is-open .row__status {
  color: var(--accent-bright);
}

.row.is-open .row__status .dot {
  background: var(--accent-bright);
  animation: live-pulse 2s ease-in-out infinite;
}

.row.is-closed .row__status .dot {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--bone-faint);
}

.row.is-closed .row__title {
  color: var(--bone-soft);
}

.row__meta {
  margin-top: 1px;
  color: var(--bone-muted);
  font-size: 11.5px;
  line-height: 1.6;
  letter-spacing: 0.015em;
}

.row__avg {
  color: var(--bone-soft);
}

.row__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 2px 6px;
}

.quiet-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 6px;
  color: var(--bone-faint);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  transition: color 0.18s ease;
}

.quiet-btn:hover:not(:disabled) {
  color: var(--accent-bright);
}

.quiet-btn:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.schedule__note {
  margin-top: 10px;
  color: var(--bone-faint);
  font-size: 11.5px;
  line-height: 1.65;
}

.preview__totals {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin-bottom: 9px;
  color: var(--bone-muted);
  font-size: 11px;
  line-height: 1.6;
  letter-spacing: 0.03em;
}

.preview__totals strong {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 600;
  margin-left: 3px;
}

.score-list {
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.score-row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr);
  column-gap: 8px;
  padding: 11px 0;
}

.score-row + .score-row {
  border-top: 1px solid var(--line);
}

.score-row__rank {
  padding-top: 3px;
  color: var(--bone-faint);
  font-size: 17px;
  line-height: 1.1;
}

.score-row.is-first .score-row__rank {
  color: var(--accent-bright);
}

.score-row__line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
}

.score-row__dept {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.02em;
}

.score-row__score {
  flex: none;
  color: var(--bone-strong);
  font-size: 20px;
  line-height: 1;
}

.score-row.is-unranked .score-row__dept,
.score-row.is-unranked .score-row__score {
  color: var(--bone-muted);
}

.score-row__programs {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 14px;
  margin-top: 3px;
}

.score-row__programs li {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  color: var(--bone-muted);
  font-size: 10.5px;
  line-height: 1.65;
  letter-spacing: 0.01em;
}

.score-row__programs li .numeral {
  color: var(--bone-soft);
  font-family: var(--font-serif);
  font-size: 11.5px;
  font-weight: 600;
}

.publish {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px 28px;
  margin-top: clamp(26px, 3.4vw, 38px);
  padding-top: 18px;
  border-top: 1px solid var(--line-strong);
}

.publish__desc {
  margin-top: 5px;
  color: var(--bone-muted);
  font-size: 12.5px;
  line-height: 1.65;
}

.publish__action .btn {
  min-width: 150px;
}

.tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 24px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.tools__exports {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.tools__label {
  margin-right: 4px;
  color: var(--bone-faint);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.13em;
}

.danger-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 2px;
  color: var(--bone-faint);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  border-bottom: 1px solid transparent;
  transition:
    color 0.18s ease,
    border-color 0.18s ease;
}

.danger-link:hover {
  color: var(--accent-bright);
  border-color: var(--accent-line);
}

@media (max-width: 1040px) {
  .console__grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 30px;
  }
}

@media (max-width: 820px) {
  .cue__grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }

  .cue__qr,
  .cue__aside {
    justify-self: start;
    max-width: 260px;
  }

  .cue__aside {
    padding-left: 14px;
  }

  .cue__title {
    font-size: clamp(2rem, 8vw, 2.8rem);
  }
}

@media (max-width: 560px) {
  .host-top {
    padding-bottom: 6px;
  }

  .console {
    padding-top: 2px;
  }

  .cue {
    padding-bottom: 18px;
  }

  .cue__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 18px;
  }

  .cue__stats dd {
    font-size: 23px;
  }

  .row {
    grid-template-columns: 22px minmax(0, 1fr);
    align-items: start;
    row-gap: 6px;
    padding: 12px 0;
  }

  .row__order {
    padding-top: 3px;
  }

  .row__actions {
    grid-column: 2;
    justify-content: flex-start;
    margin-left: -4px;
  }

  .quiet-btn {
    min-height: 44px;
    padding: 0 8px;
  }

  .row__status {
    font-size: 10px;
  }

  .publish {
    align-items: stretch;
  }

  .publish__action {
    width: 100%;
  }

  .publish__action .btn {
    width: 100%;
  }

  .tools {
    align-items: flex-start;
  }

  .danger-link {
    padding-left: 0;
  }

  .host-login {
    align-items: flex-start;
    padding-top: clamp(20px, 5vh, 40px);
  }
}
</style>
