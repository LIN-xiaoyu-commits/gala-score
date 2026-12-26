<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { PhArrowRight } from '@phosphor-icons/vue';
import AudienceLogin from '../components/AudienceLogin.vue';
import BrandMark from '../components/BrandMark.vue';
import PageError from '../components/PageError.vue';
import PageLoading from '../components/PageLoading.vue';
import ProgramBill from '../components/ProgramBill.vue';
import VoteReceipt from '../components/VoteReceipt.vue';
import { ApiError, castVote, errorMessage, getPublicState } from '../api';
import { usePolling } from '../composables/usePolling';
import { hasLatinTitle, setPageTitle } from '../format';
import { readDepartment, storeDepartment } from '../storage';
import type { PublicState } from '../types';

const router = useRouter();

const { data, error, loading, stale, refresh } = usePolling<PublicState>(getPublicState, {
  interval: 3000,
});

const departmentId = ref<string | null>(readDepartment());
const showLogin = ref(!departmentId.value);
const selected = ref<number | null>(null);
const submitting = ref(false);
const submitError = ref('');
const justVoted = ref(false);

const currentProgram = computed(() => {
  const state = data.value;
  if (!state?.currentProgramId) return null;
  return state.programs.find((program) => program.id === state.currentProgramId) ?? null;
});

const currentDepartment = computed(
  () => data.value?.departments.find((department) => department.id === departmentId.value) ?? null,
);

const isVoting = computed(() => Boolean(data.value?.votingOpen && currentProgram.value?.status === 'open'));
const myVote = computed(() => data.value?.myVote ?? null);
const sameDept = computed(
  () => Boolean(currentProgram.value && departmentId.value === currentProgram.value.departmentId),
);
const showLoginScreen = computed(
  () => showLogin.value || !departmentId.value || !currentDepartment.value,
);

const submitLabel = computed(() => {
  if (submitting.value) return '正在提交';
  if (selected.value !== null) return `提交 ${selected.value} 分`;
  return '选择分数后提交';
});

const ballotTitleClass = computed(() => {
  const title = currentProgram.value?.title ?? '';
  if (hasLatinTitle(title)) return ['is-latin'];
  const length = Array.from(title).length;
  if (length <= 2) return ['title--short'];
  if (length === 3) return ['title--medium'];
  if (length >= 5) return ['title--long'];
  return [];
});

const interludeLead = computed(() => {
  if (!data.value) return '';
  if (currentProgram.value) {
    return data.value.allClosed
      ? '全部节目已结束评分，等待主持人公布结果。'
      : '下一首节目开始后，这里会自动出现评分。';
  }
  return data.value.allClosed ? '评分已结束，等待主持人公布结果。' : '评分尚未开始，请等候主持人开启。';
});

watch(
  () => data.value?.event.name,
  (name) => {
    setPageTitle(name, '节目评分');
  },
  { immediate: true },
);

watch(
  () => data.value?.resultsRevealed,
  (revealed) => {
    if (revealed) void router.replace({ name: 'results' });
  },
  { immediate: true },
);

watch(
  data,
  (state) => {
    if (!state) return;
    if (departmentId.value && !state.departments.some((department) => department.id === departmentId.value)) {
      departmentId.value = null;
      storeDepartment(null);
      showLogin.value = true;
    }
  },
  { immediate: true },
);

watch(
  () => currentProgram.value?.id ?? null,
  () => {
    selected.value = null;
    submitError.value = '';
    justVoted.value = false;
  },
);

watch(
  () => data.value?.votingOpen ?? false,
  (open) => {
    if (!open) {
      selected.value = null;
      submitError.value = '';
    }
  },
);

function enterDepartment(id: string) {
  departmentId.value = id;
  storeDepartment(id);
  showLogin.value = false;
  selected.value = null;
  submitError.value = '';
}

function cancelLogin() {
  if (departmentId.value && currentDepartment.value) showLogin.value = false;
}

function openDepartmentPicker() {
  submitError.value = '';
  showLogin.value = true;
}

async function submitVote() {
  const state = data.value;
  const program = currentProgram.value;
  if (!state || !program || !departmentId.value || selected.value === null || submitting.value) return;

  submitting.value = true;
  submitError.value = '';
  const rating = selected.value;

  try {
    const result = await castVote({
      programId: program.id,
      departmentId: departmentId.value,
      rating,
    });
    const base = data.value ?? state;
    justVoted.value = true;
    data.value = {
      ...base,
      myVote: result.vote,
      currentVoteCount: base.currentVoteCount + 1,
    };
    selected.value = null;
    void refresh();
  } catch (caught) {
    if (caught instanceof ApiError && caught.code === 'ALREADY_VOTED') {
      justVoted.value = true;
      await refresh();
    } else if (caught instanceof ApiError && caught.code === 'VOTING_CLOSED') {
      await refresh();
    } else {
      submitError.value = errorMessage(caught, '提交失败，请重试。');
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="vote-page">
    <PageLoading v-if="loading && !data" label="正在进入现场" />
    <PageError
      v-else-if="!data"
      title="暂时连接不上"
      :message="errorMessage(error, '请检查网络后再试一次。')"
      @retry="refresh"
    />
    <PageLoading v-else-if="data.resultsRevealed" label="正在打开最终结果" />
    <AudienceLogin
      v-else-if="showLoginScreen"
      :state="data"
      :initial-dept="departmentId"
      :allow-back="Boolean(departmentId && currentDepartment)"
      @enter="enterDepartment"
      @cancel="cancelLogin"
    />
    <template v-else>
      <header class="aud-header">
        <BrandMark :label="data.event.name" meta="节目评分" />
        <button
          type="button"
          class="dept-switch"
          data-testid="change-dept"
          :aria-label="`当前部门：${currentDepartment?.name}，点击更换部门`"
          @click="openDepartmentPicker"
        >
          <span class="dept-switch__name">{{ currentDepartment?.name }}</span>
          <span class="dept-switch__action">更换</span>
        </button>
      </header>

      <div v-if="stale" class="net-banner" role="status">网络波动，正在重连…</div>

      <main id="main" class="aud-main" tabindex="-1">
        <!-- Open ballot -->
        <section
          v-if="isVoting && !myVote && currentProgram"
          :key="`ballot-${currentProgram.id}`"
          class="ballot swap-in"
          :aria-labelledby="`ballot-title-${currentProgram.id}`"
        >
          <div class="ballot__meta">
            <span class="ballot__order">
              第 {{ currentProgram.order }} 首 / 共 {{ data.programs.length }} 首
            </span>
            <span class="live-status">
              <i class="live-status__dot" aria-hidden="true"></i>
              评分进行中
            </span>
          </div>

          <div class="ballot__layout">
            <div class="ballot__program">
              <h1
                :id="`ballot-title-${currentProgram.id}`"
                class="ballot__title"
                :class="ballotTitleClass"
              >
                {{ currentProgram.title }}
              </h1>
              <p class="ballot__byline">
                {{ currentProgram.departmentName
                }}<template v-if="currentProgram.type"> · {{ currentProgram.type }}</template>
              </p>
              <div class="ballot__rule" aria-hidden="true"></div>
            </div>

            <div class="ballot__panel">
              <div v-if="sameDept" class="dept-warning" role="note">
                <p class="dept-warning__title">同部门评分</p>
                <p class="dept-warning__text">
                  你选择了{{ currentDepartment?.name }}，与《{{ currentProgram.title }}》所属部门相同。评分会记录，但不计入最终得分。
                </p>
              </div>

              <div class="score-head">
                <p class="score-head__label">选择分数</p>
                <p class="score-head__hint">1 到 {{ data.scoreMax }} 分</p>
              </div>

              <div class="score-grid" role="group" :aria-label="`为《${currentProgram.title}》评分`">
                <button
                  v-for="n in data.scoreMax"
                  :key="n"
                  type="button"
                  class="score-cell"
                  :class="{ 'is-selected': selected === n }"
                  :data-score="n"
                  :aria-pressed="selected === n"
                  :aria-label="`${n} 分`"
                  @click="selected = n"
                >
                  <span class="numeral">{{ n }}</span>
                </button>
              </div>

              <p v-if="submitError" class="form-error" role="alert">{{ submitError }}</p>

              <button
                type="button"
                class="btn btn--accent btn--block ballot__submit"
                data-testid="submit-vote"
                :disabled="selected === null || submitting"
                @click="submitVote"
              >
                <span>{{ submitLabel }}</span>
                <PhArrowRight v-if="selected !== null && !submitting" :size="18" weight="bold" />
              </button>

              <p class="ballot__fine">每个节目仅可提交一次，分数提交后不可修改。</p>
            </div>
          </div>
        </section>

        <!-- Confirmation ticket -->
        <div
          v-else-if="myVote && currentProgram"
          :key="`receipt-${currentProgram.id}`"
          class="receipt-wrap swap-in"
        >
          <VoteReceipt
            :vote="myVote"
            :program="currentProgram"
            :score-max="data.scoreMax"
            :voting-open="isVoting"
            :all-closed="data.allClosed"
            :just-voted="justVoted"
          />
        </div>

        <!-- Closed programme / waiting -->
        <section
          v-else-if="currentProgram"
          :key="`interlude-${currentProgram.id}`"
          class="interlude swap-in"
          aria-labelledby="interlude-title"
        >
          <p class="interlude__label">本轮评分已结束</p>
          <h1 id="interlude-title" class="interlude__title">
            {{ currentProgram.title }}
          </h1>
          <p class="interlude__meta">
            {{ currentProgram.departmentName
            }}<template v-if="currentProgram.type"> · {{ currentProgram.type }}</template>
          </p>
          <p class="interlude__lead">{{ interludeLead }}</p>
          <div class="interlude__bill">
            <div class="lineup-head">
              <h2>节目单</h2>
              <span>共 {{ data.programs.length }} 首</span>
            </div>
            <ProgramBill :programs="data.programs" show-status />
          </div>
        </section>

        <!-- Before the first programme -->
        <section v-else class="interlude swap-in" aria-labelledby="interlude-title">
          <p class="interlude__label">节目评分</p>
          <h1 id="interlude-title" class="interlude__title">节目单</h1>
          <p class="interlude__lead">{{ interludeLead }}</p>
          <div class="interlude__bill">
            <ProgramBill :programs="data.programs" show-status />
          </div>
        </section>
      </main>
    </template>
  </div>
</template>

<style scoped>
.vote-page {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
}

.aud-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  max-width: 1440px;
  margin: 0 auto;
  padding: calc(18px + env(safe-area-inset-top)) var(--page-pad) 14px;
}

.dept-switch {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 9px;
  min-height: 44px;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--bone-soft);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.02em;
  transition:
    border-color 0.18s ease,
    color 0.18s ease,
    background-color 0.18s ease;
}

.dept-switch:hover {
  border-color: var(--line-strong);
  background: rgba(240, 234, 220, 0.04);
  color: var(--bone);
}

.dept-switch__name {
  color: var(--bone);
}

.dept-switch__action {
  padding-left: 9px;
  border-left: 1px solid var(--line);
  color: var(--bone-faint);
  font-size: 11px;
  font-weight: 600;
}

.net-banner {
  padding: 8px var(--page-pad);
  border-top: 1px solid var(--accent-line);
  border-bottom: 1px solid var(--accent-line);
  background: rgba(182, 53, 32, 0.1);
  color: var(--bone-soft);
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: 0.02em;
  text-align: center;
}

.aud-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: clamp(20px, 4vh, 44px) var(--page-pad) clamp(36px, 7vh, 72px);
}

.aud-main > * {
  margin-top: auto;
  margin-bottom: auto;
}

/* Ballot --------------------------------------------------------------- */

.ballot {
  width: 100%;
}

.ballot__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.ballot__order {
  color: var(--bone-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.12em;
  font-variant-numeric: tabular-nums;
}

.live-status {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 7px;
  color: var(--accent-bright);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.08em;
}

.live-status__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent-bright);
  animation: live-pulse 2s ease-in-out infinite;
}

.ballot__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: clamp(32px, 6vw, 88px);
  margin-top: clamp(22px, 4.5vh, 46px);
}

.ballot__title {
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(3rem, 7vw, 5.4rem);
  font-weight: 600;
  line-height: 1.06;
  letter-spacing: 0.025em;
  text-wrap: balance;
}

.ballot__title.title--short {
  font-size: clamp(4rem, 9vw, 7.2rem);
}

.ballot__title.title--medium {
  font-size: clamp(3.4rem, 8vw, 6.2rem);
}

.ballot__title.title--long {
  font-size: clamp(2.9rem, 6.4vw, 4.9rem);
}

.ballot__title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  font-size: clamp(2.9rem, 6.4vw, 4.9rem);
  line-height: 1.05;
  letter-spacing: -0.01em;
}

.ballot__byline {
  margin-top: 14px;
  color: var(--bone-soft);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.6;
  letter-spacing: 0.07em;
}

.ballot__rule {
  width: 34px;
  height: 2px;
  margin-top: clamp(20px, 3.4vh, 32px);
  background: var(--accent);
}

.ballot__panel {
  min-width: 0;
}

.dept-warning {
  margin-bottom: 20px;
  padding: 11px 13px 12px;
  border-left: 2px solid var(--accent);
  background: rgba(182, 53, 32, 0.12);
}

.dept-warning__title {
  color: var(--accent-bright);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.13em;
}

.dept-warning__text {
  margin-top: 4px;
  color: var(--bone-soft);
  font-size: 12px;
  line-height: 1.7;
}

.score-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}

.score-head__label {
  color: var(--bone);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.07em;
}

.score-head__hint {
  color: var(--bone-faint);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.06em;
}

.score-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 1px;
  margin-top: 10px;
  padding: 1px;
  border-radius: var(--radius);
  background: var(--line-strong);
}

.score-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  height: clamp(52px, 7.2vh, 62px);
  border-radius: 1px;
  background: var(--ink-900);
  color: var(--bone);
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.score-cell .numeral {
  font-size: clamp(1.5rem, 3.6vw, 1.85rem);
  line-height: 1;
  letter-spacing: 0;
}

.score-cell:hover {
  background: var(--ink-700);
  color: var(--bone-strong);
}

.score-cell:focus-visible {
  position: relative;
  z-index: 1;
  outline: 2px solid var(--accent-bright);
  outline-offset: -3px;
}

.score-cell:active {
  background: var(--ink-600);
}

.score-cell.is-selected {
  background: var(--accent);
  color: var(--bone-strong);
}

.score-cell.is-selected:hover {
  background: var(--accent);
}

.form-error {
  margin-top: 12px;
  color: var(--accent-bright);
  font-size: 12.5px;
  line-height: 1.65;
}

.ballot__submit {
  min-height: 54px;
  margin-top: 20px;
  font-size: 16px;
}

.ballot__fine {
  margin-top: 12px;
  color: var(--bone-faint);
  font-size: 11px;
  line-height: 1.6;
  letter-spacing: 0.015em;
  text-align: center;
}

/* Receipt -------------------------------------------------------------- */

.receipt-wrap {
  display: flex;
  justify-content: center;
  width: 100%;
  padding: 8px 0;
}

/* Interlude / lineup --------------------------------------------------- */

.interlude {
  width: min(100%, 760px);
  margin-left: auto;
  margin-right: auto;
}

.interlude__label {
  color: var(--bone-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.14em;
}

.interlude__title {
  margin-top: 10px;
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(2.6rem, 5.6vw, 4.2rem);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: 0.025em;
  text-wrap: balance;
}

.interlude__meta {
  margin-top: 10px;
  color: var(--bone-soft);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.07em;
}

.interlude__lead {
  margin-top: 14px;
  color: var(--bone-muted);
  font-size: 13.5px;
  line-height: 1.75;
}

.interlude__bill {
  margin-top: clamp(26px, 4.5vh, 44px);
}

.lineup-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 7px;
}

.lineup-head h2 {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.lineup-head span {
  color: var(--bone-faint);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
}

@media (max-width: 900px) {
  .aud-header {
    padding-top: calc(16px + env(safe-area-inset-top));
    padding-bottom: 10px;
  }

  .aud-main {
    padding-top: 18px;
    padding-bottom: calc(36px + env(safe-area-inset-bottom));
  }

  .ballot__layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 28px;
    margin-top: 26px;
  }

  .ballot__title {
    font-size: clamp(2.8rem, 12.5vw, 4.2rem);
  }

  .ballot__title.title--short {
    font-size: clamp(4rem, 17vw, 5.8rem);
  }

  .ballot__title.title--medium {
    font-size: clamp(3.2rem, 13.5vw, 4.8rem);
  }

  .ballot__title.title--long {
    font-size: clamp(2.6rem, 11.5vw, 3.8rem);
  }

  .ballot__title.is-latin {
    font-size: clamp(2.5rem, 11vw, 3.6rem);
  }

  .ballot__byline {
    margin-top: 10px;
  }

  .ballot__rule {
    margin-top: 18px;
  }

  .dept-warning {
    margin-bottom: 16px;
  }

  .score-cell {
    height: clamp(52px, 8.4vh, 60px);
  }
}

@media (max-width: 380px) {
  .aud-header {
    gap: 10px;
  }

  .dept-switch {
    padding: 0 9px;
    gap: 7px;
  }

  .dept-switch__action {
    padding-left: 7px;
  }

  .ballot__title {
    font-size: clamp(2.6rem, 12vw, 3.4rem);
  }

  .ballot__fine {
    font-size: 10.5px;
  }
}
</style>
