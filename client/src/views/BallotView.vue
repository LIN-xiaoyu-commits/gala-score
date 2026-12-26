<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { PhArrowRight } from '@phosphor-icons/vue';
import AudienceLogin from '../components/AudienceLogin.vue';
import BrandMark from '../components/BrandMark.vue';
import PageError from '../components/PageError.vue';
import PageLoading from '../components/PageLoading.vue';
import { ApiError, errorMessage, getBallotState, submitBallot } from '../api';
import { hasLatinTitle, pad2, setPageTitle } from '../format';
import { readDepartment, storeDepartment } from '../storage';
import type { BallotState } from '../types';

const data = ref<BallotState | null>(null);
const loading = ref(true);
const loadError = ref<unknown>(null);
const departmentId = ref<string | null>(readDepartment());
const showLogin = ref(!departmentId.value);
const ratings = ref<Record<string, number | null>>({});
const submitting = ref(false);
const submitError = ref('');

const currentDepartment = computed(() => {
  if (!data.value || !departmentId.value) return null;
  return data.value.departments.find((department) => department.id === departmentId.value) ?? null;
});

const programs = computed(() => data.value?.programs ?? []);
const ratedCount = computed(
  () => programs.value.filter((program) => ratings.value[program.id] != null).length,
);
const allRated = computed(
  () => programs.value.length > 0 && ratedCount.value === programs.value.length,
);
const progressLabel = computed(
  () => `已评 ${ratedCount.value} / ${programs.value.length}`,
);

const submittedRatings = computed(() => {
  const ballot = data.value?.myBallot;
  if (!ballot) return [];
  const byProgram = new Map(ballot.ratings.map((item) => [item.programId, item]));
  return programs.value.map((program) => ({
    program,
    rating: byProgram.get(program.id)?.rating ?? null,
  }));
});

watch(
  () => data.value?.event.name,
  (name) => {
    if (name) setPageTitle(name, '节目评分');
  },
  { immediate: true },
);

function applyState(state: BallotState) {
  data.value = state;
  if (state.myBallot) {
    departmentId.value = state.myBallot.departmentId;
    storeDepartment(state.myBallot.departmentId);
    showLogin.value = false;
    return;
  }
  if (!departmentId.value || !state.departments.some((department) => department.id === departmentId.value)) {
    departmentId.value = null;
    storeDepartment(null);
    showLogin.value = true;
  }
  ratings.value = Object.fromEntries(state.programs.map((program) => [program.id, null]));
}

async function load() {
  loading.value = true;
  loadError.value = null;
  try {
    applyState(await getBallotState());
  } catch (caught) {
    loadError.value = caught;
  } finally {
    loading.value = false;
  }
}

function enterDepartment(id: string) {
  storeDepartment(id);
  departmentId.value = id;
  showLogin.value = false;
  submitError.value = '';
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function cancelLogin() {
  if (departmentId.value) showLogin.value = false;
}

function openDepartmentPicker() {
  if (!data.value?.myBallot) showLogin.value = true;
}

function pick(programId: string, score: number) {
  ratings.value = { ...ratings.value, [programId]: score };
  submitError.value = '';
}

async function submit() {
  if (!data.value || !departmentId.value || !allRated.value || submitting.value) return;
  const payloadRatings = programs.value.map((program) => {
    const rating = ratings.value[program.id];
    if (rating == null) throw new Error('missing rating');
    return { programId: program.id, rating };
  });
  submitting.value = true;
  submitError.value = '';
  try {
    const result = await submitBallot({
      departmentId: departmentId.value,
      ratings: payloadRatings,
    });
    data.value = { ...data.value, myBallot: result.ballot };
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch (caught) {
    if (caught instanceof ApiError && caught.code === 'ALREADY_SUBMITTED') {
      await load();
    } else {
      submitError.value = errorMessage(caught, '提交失败，请检查网络后重试。');
    }
  } finally {
    submitting.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="vote-page">
    <PageLoading v-if="loading && !data" label="正在打开评分单" />
    <PageError
      v-else-if="!data"
      title="暂时连接不上"
      :message="errorMessage(loadError, '请检查网络后再试一次。')"
      @retry="load"
    />

    <AudienceLogin
      v-else-if="!data.myBallot && showLogin"
      :state="data"
      :initial-dept="departmentId"
      :allow-back="Boolean(departmentId && currentDepartment)"
      @enter="enterDepartment"
      @cancel="cancelLogin"
    />

    <template v-else-if="data.myBallot">
      <header class="aud-header">
        <BrandMark :label="data.event.name" meta="节目评分" />
      </header>
      <main id="main" class="result-page" tabindex="-1">
        <section class="submitted on-paper" aria-labelledby="submitted-title">
          <p class="submitted__eyebrow">{{ data.event.name }}</p>
          <h1 id="submitted-title" class="submitted__title">评分已提交</h1>
          <p class="submitted__meta">{{ data.myBallot.departmentName }} · 共 {{ submittedRatings.length }} 首</p>
          <ol class="submitted__list">
            <li v-for="item in submittedRatings" :key="item.program.id" class="submitted__row">
              <span class="submitted__order numeral" aria-hidden="true">{{ pad2(item.program.order) }}</span>
              <span class="submitted__program">
                <span class="submitted__name">{{ item.program.title }}</span>
                <span class="submitted__byline">
                  {{ item.program.departmentName
                  }}<template v-if="item.program.type"> · {{ item.program.type }}</template>
                </span>
              </span>
              <span class="submitted__score numeral">{{ item.rating }}</span>
            </li>
          </ol>
        </section>
      </main>
    </template>

    <template v-else>
      <header class="aud-header">
        <BrandMark :label="data.event.name" meta="节目评分" />
        <button
          type="button"
          class="dept-switch"
          :aria-label="`当前部门：${currentDepartment?.name}，点击更换部门`"
          @click="openDepartmentPicker"
        >
          <span class="dept-switch__name">{{ currentDepartment?.name }}</span>
          <span class="dept-switch__action">更换</span>
        </button>
      </header>

      <main id="main" class="aud-main ballot-main" tabindex="-1">
        <div class="ballot-head">
          <div>
            <p class="ballot-head__eyebrow">节目评分</p>
            <h1 class="ballot-head__title">评分单</h1>
          </div>
          <p class="ballot-head__progress" :class="{ 'is-complete': allRated }" aria-live="polite">
            {{ progressLabel }}
          </p>
        </div>

        <div class="ballot-rows">
          <section
            v-for="program in programs"
            :key="program.id"
            class="ballot-row"
            :data-program="program.id"
            :aria-labelledby="`ballot-title-${program.id}`"
          >
            <div class="ballot-row__program">
              <p class="ballot-row__order">
                <span class="numeral">{{ pad2(program.order) }}</span>
                <span aria-hidden="true">/ {{ pad2(programs.length) }}</span>
              </p>
              <h2
                :id="`ballot-title-${program.id}`"
                class="ballot-row__title"
                :class="{ 'is-latin': hasLatinTitle(program.title) }"
              >
                {{ program.title }}
              </h2>
              <p class="ballot-row__byline">
                {{ program.departmentName
                }}<template v-if="program.type"> · {{ program.type }}</template>
              </p>
            </div>

            <div class="ballot-row__scores">
              <div class="score-grid" role="group" :aria-label="`为《${program.title}》评分`">
                <button
                  v-for="n in data.scoreMax"
                  :key="n"
                  type="button"
                  class="score-cell"
                  :class="{ 'is-selected': ratings[program.id] === n }"
                  :data-score="n"
                  :aria-pressed="ratings[program.id] === n"
                  :aria-label="`${n} 分`"
                  @click="pick(program.id, n)"
                >
                  <span class="numeral">{{ n }}</span>
                </button>
              </div>
            </div>
          </section>
        </div>

        <div class="ballot-foot">
          <p class="ballot-foot__progress" :class="{ 'is-complete': allRated }">
            {{ allRated ? '全部节目已评分' : `${progressLabel}，请给全部节目打分` }}
          </p>
          <p v-if="submitError" class="form-error" role="alert">{{ submitError }}</p>
          <button
            type="button"
            class="btn btn--accent btn--block ballot-foot__submit"
            data-testid="submit-ballot"
            :disabled="!allRated || submitting"
            @click="submit"
          >
            <span>{{ submitting ? '正在提交…' : '提交评分' }}</span>
            <PhArrowRight v-if="allRated && !submitting" :size="18" weight="bold" />
          </button>
        </div>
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

.aud-main {
  flex: 1;
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: clamp(16px, 3vh, 32px) var(--page-pad) clamp(40px, 7vh, 76px);
}

.ballot-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding-bottom: clamp(16px, 3vh, 26px);
}

.ballot-head__eyebrow {
  color: var(--accent-bright);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.16em;
}

.ballot-head__title {
  margin-top: 8px;
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(2.2rem, 5vw, 3.5rem);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: 0.03em;
}

.ballot-head__progress {
  flex: none;
  color: var(--bone-faint);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.1em;
  font-variant-numeric: tabular-nums;
}

.ballot-head__progress.is-complete {
  color: var(--accent-bright);
}

.ballot-rows {
  border-bottom: 1px solid var(--line);
}

.ballot-row {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  align-items: center;
  gap: clamp(24px, 5vw, 72px);
  padding: clamp(20px, 3.3vh, 30px) 0;
  border-top: 1px solid var(--line);
}

.ballot-row__program {
  min-width: 0;
}

.ballot-row__order {
  display: flex;
  align-items: baseline;
  gap: 7px;
  color: var(--bone-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.1em;
  font-variant-numeric: tabular-nums;
}

.ballot-row__order > span:last-child {
  color: var(--bone-faint);
  font-size: 10px;
}

.ballot-row__title {
  margin-top: 8px;
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(1.7rem, 3.1vw, 2.55rem);
  font-weight: 600;
  line-height: 1.14;
  letter-spacing: 0.025em;
  text-wrap: balance;
}

.ballot-row__title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  line-height: 1.05;
  letter-spacing: -0.01em;
}

.ballot-row__byline {
  margin-top: 7px;
  color: var(--bone-soft);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.6;
  letter-spacing: 0.06em;
}

.ballot-row__scores {
  min-width: 0;
}

.score-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 1px;
  padding: 1px;
  border-radius: var(--radius);
  background: var(--line-strong);
}

.score-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  height: clamp(44px, 6vh, 52px);
  border-radius: 1px;
  background: var(--ink-900);
  color: var(--bone);
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.score-cell .numeral {
  font-size: clamp(1.3rem, 2.6vw, 1.6rem);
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

.ballot-foot {
  margin-top: clamp(20px, 3.4vh, 30px);
}

.ballot-foot__progress {
  color: var(--bone-faint);
  font-size: 11px;
  line-height: 1.5;
  letter-spacing: 0.04em;
  text-align: center;
}

.ballot-foot__progress.is-complete {
  color: var(--bone-soft);
}

.form-error {
  margin-top: 10px;
  color: var(--accent-bright);
  font-size: 12.5px;
  line-height: 1.65;
  text-align: center;
}

.ballot-foot__submit {
  min-height: 54px;
  margin-top: 12px;
  font-size: 16px;
}

/* Submitted ballot ----------------------------------------------------- */

.result-page {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: clamp(16px, 3vh, 32px) var(--page-pad) clamp(40px, 7vh, 80px);
}

.submitted {
  width: min(100%, 680px);
  padding: clamp(26px, 5vw, 44px);
}

.submitted__eyebrow {
  color: var(--paper-soft);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.12em;
}

.submitted__title {
  margin-top: 10px;
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: clamp(2.2rem, 5vw, 3rem);
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.03em;
}

.submitted__meta {
  margin-top: 10px;
  color: var(--paper-soft);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.6;
  letter-spacing: 0.05em;
}

.submitted__list {
  margin-top: clamp(20px, 3.5vh, 30px);
  border-bottom: 1px solid var(--paper-line);
}

.submitted__row {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 10px;
  padding: 12px 0;
  border-top: 1px solid var(--paper-line);
}

.submitted__order {
  color: var(--paper-muted);
  font-size: 11px;
  letter-spacing: 0.04em;
}

.submitted__program {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 10px;
  min-width: 0;
}

.submitted__name {
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: clamp(1.05rem, 2vw, 1.25rem);
  font-weight: 600;
  line-height: 1.3;
}

.submitted__byline {
  color: var(--paper-soft);
  font-size: 11px;
  line-height: 1.5;
}

.submitted__score {
  color: var(--accent-deep);
  font-size: clamp(1.3rem, 2.6vw, 1.6rem);
  line-height: 1;
}

@media (max-width: 760px) {
  .aud-header {
    padding-top: calc(14px + env(safe-area-inset-top));
  }

  .aud-main {
    padding-top: 12px;
  }

  .ballot-head {
    align-items: flex-start;
    gap: 12px;
  }

  .ballot-row {
    grid-template-columns: 1fr;
    gap: 14px;
    padding: 18px 0 20px;
  }

  .ballot-row__title {
    font-size: clamp(1.55rem, 7vw, 2rem);
  }

  .score-cell {
    height: 46px;
  }

  .submitted {
    padding: 24px 20px;
  }
}
</style>
