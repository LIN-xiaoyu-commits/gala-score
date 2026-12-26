<script setup lang="ts">
import { computed } from 'vue';
import BrandMark from './BrandMark.vue';
import { hasLatinTitle, pad2, scoreText } from '../format';
import type { ResultsPayload } from '../types';

const props = withDefaults(
  defineProps<{
    results: ResultsPayload;
    eventName: string;
    variant?: 'page' | 'stage';
  }>(),
  { variant: 'page' },
);

const winners = computed(() => props.results.departments.filter((department) => department.rank === 1));
const winnerLabel = computed(() => {
  if (winners.value.length > 1) return '并列第一';
  if (winners.value.length === 1) return '第一名';
  return '最终结果';
});
const winnerCountClass = computed(() => {
  if (winners.value.length === 2) return 'winner__name--two';
  if (winners.value.length > 2) return 'winner__name--many';
  return '';
});
const winnerScore = computed(() => winners.value[0]?.score ?? null);
</script>

<template>
  <article class="sheet on-paper" :class="`sheet--${variant}`">
    <header class="sheet__masthead">
      <BrandMark :label="eventName" meta="节目评分" on-paper compact />
      <span class="sheet__tag">最终结果</span>
    </header>

    <div class="sheet__rule" aria-hidden="true"></div>

    <section class="winner" aria-labelledby="winner-name">
      <p class="winner__label">
        <span class="winner__mark" aria-hidden="true"></span>
        {{ winnerLabel }}
      </p>
      <div class="winner__row">
        <h1 id="winner-name" class="winner__name" :class="winnerCountClass">
          <template v-if="winners.length > 0">
            <span v-for="(winner, index) in winners" :key="winner.id" class="winner__name-part">
              {{ winner.name }}<span v-if="index < winners.length - 1">、</span>
            </span>
          </template>
          <template v-else>暂无有效评分</template>
        </h1>
        <div class="winner__score" :aria-label="`部门得分 ${scoreText(winnerScore)} 分`">
          <span class="winner__score-label">部门得分</span>
          <span class="winner__score-value numeral">{{ scoreText(winnerScore) }}</span>
          <span class="winner__score-max">/ {{ results.scoreMax }}</span>
        </div>
      </div>
    </section>

    <section class="ranking" aria-labelledby="ranking-title">
      <header class="ranking__head">
        <h2 id="ranking-title">部门排名</h2>
        <span>共 {{ results.departments.length }} 个部门</span>
      </header>

      <ol class="rank-list">
        <li
          v-for="department in results.departments"
          :key="department.id"
          class="rank-row"
          :class="{ 'is-first': department.rank === 1, 'is-unranked': department.rank === null }"
        >
          <div class="rank-row__pos">
            <span v-if="department.rank !== null" class="numeral">{{ pad2(department.rank) }}</span>
            <span v-else class="rank-row__unranked">未</span>
          </div>
          <div class="rank-row__body">
            <div class="rank-row__line">
              <h3 class="rank-row__dept">{{ department.name }}</h3>
              <span class="rank-row__score numeral">{{ scoreText(department.score) }}</span>
            </div>
            <ul class="rank-row__programs" :aria-label="`${department.name}各节目得分`">
              <li v-for="program in department.programs" :key="program.id" class="program-line">
                <span class="program-line__title" :class="{ 'is-latin': hasLatinTitle(program.title) }">
                  {{ program.title }}
                </span>
                <span class="program-line__avg numeral">
                  {{ program.average === null ? '暂无' : program.average.toFixed(2) }}
                </span>
                <span class="program-line__votes">{{ program.countedVotes }} 票</span>
              </li>
              <li v-if="department.programs.length === 0" class="program-line program-line--empty">
                暂无节目
              </li>
            </ul>
          </div>
        </li>
      </ol>
    </section>

    <footer class="sheet__foot">
      <p class="sheet__method">
        部门得分为各节目有效平均分的平均，同部门评分不计入；得分保留两位小数，同分并列。
      </p>
      <p class="sheet__totals">
        <span>有效票 {{ results.totals.countedVotes }}</span>
        <span>同部门未计入 {{ results.totals.excludedVotes }}</span>
      </p>
    </footer>
  </article>
</template>

<style scoped>
.sheet {
  position: relative;
  width: min(100%, 940px);
  margin: 0 auto;
  padding: clamp(24px, 4.6vw, 54px) clamp(22px, 5vw, 62px) clamp(20px, 3.2vw, 32px);
  border-top: 4px solid var(--accent);
  border-radius: var(--radius);
  background: var(--paper);
  box-shadow:
    0 48px 120px rgba(0, 0, 0, 0.46),
    0 1px 0 rgba(255, 255, 255, 0.34) inset;
  animation: rise 0.65s var(--ease-out) both;
}

.sheet__masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.sheet__tag {
  flex: none;
  color: var(--paper-soft);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.16em;
}

.sheet__rule {
  height: 1px;
  margin: clamp(16px, 2.4vw, 24px) 0 clamp(22px, 3vw, 34px);
  background: var(--paper-line);
}

.winner__label {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--accent);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.2em;
}

.winner__mark {
  width: 26px;
  height: 2px;
  background: var(--accent);
}

.winner__row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px clamp(18px, 4vw, 44px);
  margin-top: 10px;
}

.winner__name {
  flex: 1 1 260px;
  min-width: 0;
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: clamp(3.6rem, 8.4vw, 7rem);
  font-weight: 900;
  line-height: 1.02;
  letter-spacing: 0.015em;
  text-wrap: balance;
}

.winner__name--two {
  font-size: clamp(2.8rem, 5.4vw, 4.2rem);
  line-height: 1.22;
  letter-spacing: 0.012em;
}

.winner__name--many {
  font-size: clamp(2rem, 4.2vw, 3.2rem);
  line-height: 1.28;
  letter-spacing: 0.01em;
}

.winner__name-part {
  display: inline-block;
  white-space: nowrap;
}

.winner__score {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  padding-bottom: clamp(2px, 0.8vw, 8px);
}

.winner__score-label {
  color: var(--paper-soft);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.16em;
}

.winner__score-value {
  color: var(--paper-ink);
  font-size: clamp(3.2rem, 6.4vw, 5.2rem);
  line-height: 0.95;
  letter-spacing: -0.02em;
}

.winner__score-max {
  color: var(--paper-soft);
  font-family: var(--font-display);
  font-size: 0.9rem;
  line-height: 1.2;
}

.ranking {
  margin-top: clamp(26px, 3.4vw, 42px);
}

.ranking__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 10px;
}

.ranking__head h2 {
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 600;
  line-height: 1.3;
}

.ranking__head span {
  color: var(--paper-soft);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.rank-list {
  border-top: 1px solid var(--paper-line);
  border-bottom: 1px solid var(--paper-line);
}

.rank-row {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  column-gap: 12px;
  align-items: start;
  padding: 13px 0 12px;
}

.rank-row + .rank-row {
  border-top: 1px solid var(--paper-line);
}

.rank-row__pos {
  padding-top: 3px;
  color: var(--paper-soft);
  font-size: 20px;
  line-height: 1.1;
}

.rank-row.is-first .rank-row__pos {
  color: var(--accent);
}

.rank-row__unranked {
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.rank-row__line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}

.rank-row__dept {
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.25;
}

.rank-row__score {
  flex: none;
  color: var(--paper-ink);
  font-size: 26px;
  line-height: 1;
  letter-spacing: -0.01em;
}

.rank-row.is-unranked .rank-row__score,
.rank-row.is-unranked .rank-row__dept {
  color: var(--paper-soft);
}

.rank-row__programs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin-top: 5px;
}

.program-line {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  color: var(--paper-soft);
  font-size: 11.5px;
  line-height: 1.6;
}

.program-line__title {
  color: var(--paper-soft);
  font-family: var(--font-serif);
  font-size: 13px;
  font-weight: 600;
}

.program-line__title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 13.5px;
}

.program-line__avg {
  color: var(--paper-ink);
  font-size: 12px;
}

.program-line__votes {
  color: var(--paper-muted);
  font-size: 10.5px;
  letter-spacing: 0.02em;
}

.program-line--empty {
  font-size: 11.5px;
}

.sheet__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 28px;
  margin-top: 18px;
}

.sheet__method {
  max-width: 58ch;
  color: var(--paper-muted);
  font-size: 11px;
  line-height: 1.7;
}

.sheet__totals {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  color: var(--paper-soft);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.7;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

/* Projection variant: same paper, larger type, tuned to fill a 16:9 screen. */
.sheet--stage {
  width: min(100%, 1460px);
  padding: clamp(24px, 2.8vw, 44px) clamp(30px, 4vw, 64px) clamp(18px, 2vw, 28px);
}

.sheet--stage .winner__name {
  font-size: clamp(4rem, 7.6vw, 8.2rem);
}

.sheet--stage .winner__name--two {
  font-size: clamp(3.4rem, 6vw, 6.4rem);
}

.sheet--stage .winner__name--many {
  font-size: clamp(2.8rem, 5.2vw, 5.2rem);
}

.sheet--stage .winner__score-value {
  font-size: clamp(3.6rem, 5.8vw, 6.4rem);
}

.sheet--stage .sheet__rule {
  margin: clamp(12px, 1.6vw, 20px) 0 clamp(14px, 2vw, 24px);
}

.sheet--stage .ranking {
  margin-top: clamp(14px, 1.8vw, 24px);
}

.sheet--stage .rank-row {
  padding: clamp(7px, 0.8vw, 10px) 0;
}

.sheet--stage .rank-row__dept {
  font-size: clamp(20px, 1.7vw, 26px);
}

.sheet--stage .rank-row__score {
  font-size: clamp(22px, 2vw, 30px);
}

.sheet--stage .ranking__head h2 {
  font-size: clamp(17px, 1.4vw, 21px);
}

.sheet--stage .sheet__foot {
  margin-top: clamp(10px, 1.2vw, 16px);
}

/* Short projection screens (e.g. 1366x768, 1280x720) need the same sheet to
   fit without scrolling. Keep the hierarchy, tighten the scale. */
@media (max-height: 860px) {
  .sheet--stage {
    padding: 22px clamp(28px, 3vw, 44px) 18px;
  }

  .sheet--stage .sheet__rule {
    margin: 12px 0 16px;
  }

  .sheet--stage .winner__row {
    margin-top: 8px;
  }

  .sheet--stage .winner__label {
    font-size: 11px;
  }

  .sheet--stage .winner__name {
    font-size: clamp(3.2rem, 9vh, 6rem);
    line-height: 1.02;
  }

  .sheet--stage .winner__name--two {
    font-size: clamp(2.8rem, 6.8vh, 4.6rem);
    line-height: 1.15;
  }

  .sheet--stage .winner__name--many {
    font-size: clamp(2.3rem, 6vh, 3.8rem);
    line-height: 1.2;
  }

  .sheet--stage .winner__score-value {
    font-size: clamp(3rem, 7.4vh, 5rem);
  }

  .sheet--stage .winner__score-label {
    font-size: 9.5px;
  }

  .sheet--stage .winner__score-max {
    font-size: 0.82rem;
  }

  .sheet--stage .ranking {
    margin-top: 10px;
  }

  .sheet--stage .ranking__head {
    margin-bottom: 6px;
  }

  .sheet--stage .ranking__head h2 {
    font-size: 17px;
  }

  .sheet--stage .ranking__head span {
    font-size: 10.5px;
  }

  .sheet--stage .rank-row {
    padding: 7px 0;
  }

  .sheet--stage .rank-row__pos {
    padding-top: 2px;
    font-size: 17px;
  }

  .sheet--stage .rank-row__dept {
    font-size: 20px;
  }

  .sheet--stage .rank-row__score {
    font-size: 22px;
  }

  .sheet--stage .rank-row__programs {
    margin-top: 2px;
    gap: 2px 16px;
  }

  .sheet--stage .program-line {
    font-size: 11px;
  }

  .sheet--stage .program-line__title {
    font-size: 13px;
  }

  .sheet--stage .program-line__title.is-latin {
    font-size: 13.5px;
  }

  .sheet--stage .sheet__foot {
    margin-top: 10px;
    gap: 4px 24px;
  }

  .sheet--stage .sheet__method {
    font-size: 10px;
    line-height: 1.55;
  }

  .sheet--stage .sheet__totals {
    font-size: 10px;
  }
}

@media (max-width: 720px) {
  .sheet {
    padding: 24px 20px 20px;
  }

  .sheet__masthead {
    gap: 10px;
  }

  .winner__name {
    flex-basis: 100%;
    font-size: clamp(3.35rem, 16vw, 5rem);
  }

  .winner__name--two {
    font-size: clamp(2.4rem, 11vw, 3.4rem);
  }

  .winner__name--many {
    font-size: clamp(1.55rem, 7.2vw, 2.2rem);
  }

  .winner__row {
    align-items: flex-end;
  }

  .winner__score {
    flex-direction: row;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 6px;
    padding-bottom: 4px;
  }

  .winner__score-label {
    width: 100%;
  }

  .winner__score-value {
    font-size: clamp(2.9rem, 13vw, 4rem);
  }

  .rank-row {
    grid-template-columns: 32px minmax(0, 1fr);
    column-gap: 8px;
    padding: 11px 0 10px;
  }

  .rank-row__pos {
    font-size: 17px;
  }

  .rank-row__dept {
    font-size: 21px;
  }

  .rank-row__score {
    font-size: 23px;
  }

  .sheet__foot {
    flex-direction: column;
    gap: 8px;
  }
}
</style>
