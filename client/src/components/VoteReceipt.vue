<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from 'vue';
import { PhCheck } from '@phosphor-icons/vue';
import SealMark from './SealMark.vue';
import { hasLatinTitle } from '../format';
import type { MyVote, PublicProgram } from '../types';

const props = withDefaults(
  defineProps<{
    vote: MyVote;
    program: PublicProgram;
    scoreMax: number;
    votingOpen: boolean;
    allClosed: boolean;
    justVoted?: boolean;
  }>(),
  { justVoted: false },
);

const titleId = useId();
const titleRef = ref<HTMLHeadingElement | null>(null);

const isLatin = computed(() => hasLatinTitle(props.program.title));
const waitText = computed(() => {
  if (props.votingOpen) return '请留意大屏，下一首节目开始后可继续评分。';
  if (props.allClosed) return '全部节目已结束评分，等待公布结果。';
  return '等待下一首节目开始。';
});

onMounted(() => {
  if (props.justVoted) {
    nextTick(() => titleRef.value?.focus({ preventScroll: true }));
  }
});
</script>

<template>
  <section class="receipt on-paper" :aria-labelledby="titleId">
    <header class="receipt__top">
      <span class="receipt__brand">
        <SealMark size="sm" />
        <span>节目评分</span>
      </span>
      <span class="receipt__state">
        <PhCheck :size="13" weight="bold" />
        <span>评分已记录</span>
      </span>
    </header>

    <p class="receipt__order">第 {{ program.order }} 首</p>
    <h1
      :id="titleId"
      ref="titleRef"
      class="receipt__title"
      :class="{ 'is-latin': isLatin }"
      tabindex="-1"
    >
      {{ program.title }}
    </h1>
    <p class="receipt__byline">
      {{ program.departmentName }}<template v-if="program.type"> · {{ program.type }}</template>
    </p>

    <div class="receipt__score-row">
      <div class="receipt__score-block">
        <p class="receipt__score-label">你的评分</p>
        <p class="receipt__score">
          <span class="receipt__score-value numeral">{{ vote.rating }}</span>
          <span class="receipt__score-max">/ {{ scoreMax }}</span>
        </p>
      </div>
      <span class="receipt__stamp" :class="{ 'is-new': justVoted }" aria-hidden="true">已投</span>
    </div>

    <div class="receipt__perforation" aria-hidden="true"></div>

    <dl class="receipt__details">
      <div class="receipt__detail">
        <dt>投票部门</dt>
        <dd>{{ vote.departmentName }}</dd>
      </div>
      <div class="receipt__detail">
        <dt>计入结果</dt>
        <dd :class="{ 'is-excluded': !vote.counted }">
          {{ vote.counted ? '计入有效票' : '不计入' }}
        </dd>
      </div>
    </dl>

    <p v-if="!vote.counted" class="receipt__note">
      你选择了{{ vote.departmentName }}，与《{{ program.title }}》所属部门相同。这一票已记录，但不计入最终得分。
    </p>

    <p class="receipt__wait">
      <i v-if="votingOpen" class="receipt__live-dot" aria-hidden="true"></i>
      <span>{{ waitText }}</span>
    </p>
  </section>
</template>

<style scoped>
.receipt {
  position: relative;
  width: min(100%, 470px);
  margin: 0 auto;
  padding: clamp(22px, 5vw, 30px) clamp(20px, 5vw, 32px) 22px;
  border-top: 3px solid var(--accent);
  border-radius: var(--radius);
  background: var(--paper);
  box-shadow:
    0 36px 100px rgba(0, 0, 0, 0.42),
    0 1px 0 rgba(255, 255, 255, 0.32) inset;
  animation: rise 0.55s var(--ease-out) both;
}

.receipt__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.receipt__brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--paper-soft);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.15em;
  line-height: 1.3;
}

.receipt__state {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--accent-deep);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.receipt__order {
  margin-top: 22px;
  color: var(--paper-soft);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.14em;
}

.receipt__title {
  margin-top: 5px;
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: clamp(2rem, 8.4vw, 2.7rem);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.015em;
  text-wrap: balance;
}

.receipt__title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  font-size: clamp(2rem, 8vw, 2.65rem);
  letter-spacing: 0;
}

.receipt__title:focus {
  outline: none;
}

.receipt__byline {
  margin-top: 5px;
  color: var(--paper-soft);
  font-size: 12px;
  line-height: 1.6;
  letter-spacing: 0.02em;
}

.receipt__score-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-top: 20px;
}

.receipt__score-label {
  color: var(--paper-soft);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.16em;
}

.receipt__score {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin-top: 2px;
  color: var(--paper-ink);
}

.receipt__score-value {
  font-size: clamp(4.8rem, 19vw, 6.2rem);
  line-height: 0.82;
  letter-spacing: -0.04em;
}

.receipt__score-max {
  color: var(--paper-soft);
  font-family: var(--font-display);
  font-size: 1rem;
  line-height: 1.1;
}

.receipt__stamp {
  flex: none;
  padding: 7px 8px 6px;
  border: 2px solid var(--accent-deep);
  border-radius: 2px;
  color: var(--accent-deep);
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: 0.12em;
  opacity: 0.92;
  transform: rotate(-7deg);
  box-shadow: inset 0 0 0 2px var(--paper), inset 0 0 0 3px rgba(182, 53, 32, 0.55);
  margin-bottom: 6px;
  margin-right: 3px;
}

.receipt__stamp.is-new {
  animation: stamp-in 0.52s var(--ease-out) both;
}

.receipt__perforation {
  margin: 20px 0 16px;
  border-top: 1px dashed var(--paper-line-strong);
}

.receipt__details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 22px;
}

.receipt__detail dt {
  color: var(--paper-soft);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.13em;
}

.receipt__detail dd {
  margin-top: 4px;
  color: var(--paper-ink);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}

.receipt__detail dd.is-excluded {
  color: var(--accent-deep);
}

.receipt__note {
  margin-top: 14px;
  padding: 10px 12px;
  border-left: 2px solid var(--accent);
  background: rgba(182, 53, 32, 0.065);
  color: var(--paper-ink);
  font-size: 12px;
  line-height: 1.72;
}

.receipt__wait {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--paper-line);
  color: var(--paper-soft);
  font-size: 11.5px;
  line-height: 1.65;
}

.receipt__live-dot {
  flex: none;
  width: 5px;
  height: 5px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--accent);
  animation: live-pulse 2s ease-in-out infinite;
}

@media (max-width: 380px) {
  .receipt {
    padding: 22px 18px 18px;
  }

  .receipt__stamp {
    font-size: 17px;
    padding: 6px 7px 5px;
  }

  .receipt__details {
    gap: 12px 14px;
  }
}
</style>
