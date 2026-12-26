<script setup lang="ts">
import { computed, ref } from 'vue';
import { PhArrowLeft, PhArrowRight } from '@phosphor-icons/vue';
import BrandMark from './BrandMark.vue';
import ProgramBill from './ProgramBill.vue';
import { eventHeadline, pad2 } from '../format';
import type { PublicState } from '../types';

const props = withDefaults(
  defineProps<{
    state: PublicState;
    initialDept?: string | null;
    allowBack?: boolean;
  }>(),
  { initialDept: null, allowBack: false },
);

const emit = defineEmits<{
  enter: [departmentId: string];
  cancel: [];
}>();

const initialIsValid =
  Boolean(props.initialDept) && props.state.departments.some((department) => department.id === props.initialDept);
const selected = ref<string | null>(initialIsValid ? (props.initialDept as string) : null);
const headline = computed(() => eventHeadline(props.state.event.name, props.state.event.year));

function submit() {
  if (selected.value) emit('enter', selected.value);
}
</script>

<template>
  <div class="login-page">
    <main id="main" class="login" tabindex="-1">
      <header class="login__brand">
        <BrandMark label="节目评分" />
        <button v-if="allowBack" type="button" class="login__back" @click="emit('cancel')">
          <PhArrowLeft :size="15" />
          <span>返回</span>
        </button>
      </header>

      <div class="login__hero" aria-hidden="true">
        <p class="login__year numeral">{{ state.event.year }}</p>
        <p class="login__title">{{ headline }}</p>
      </div>

      <section class="login__sheet on-paper" aria-labelledby="dept-heading">
        <p class="login__event">{{ state.event.name }}</p>
        <h1 id="dept-heading" class="login__heading">选择你的部门</h1>

        <form class="login__form" @submit.prevent="submit">
          <fieldset class="dept-list">
            <legend class="sr-only">选择你的部门</legend>
            <label
              v-for="(department, index) in state.departments"
              :key="department.id"
              class="dept"
              :class="{ 'is-selected': selected === department.id }"
              :data-dept="department.id"
            >
              <input v-model="selected" class="sr-only" type="radio" name="department" :value="department.id" />
              <span class="dept__index numeral" aria-hidden="true">{{ pad2(index + 1) }}</span>
              <span class="dept__name">{{ department.name }}</span>
              <span class="dept__mark" aria-hidden="true"></span>
            </label>
          </fieldset>

          <p class="login__note">同部门评分会记录，但不计入该节目的最终得分。</p>

          <button
            type="submit"
            class="btn btn--ink btn--block login__submit"
            data-testid="enter-voting"
            :disabled="!selected"
          >
            <span>进入评分</span>
            <PhArrowRight :size="18" weight="bold" />
          </button>
        </form>
      </section>

      <section class="login__bill" aria-labelledby="bill-heading">
        <div class="bill-head">
          <h2 id="bill-heading">节目单</h2>
          <span>{{ state.programs.length }} 首</span>
        </div>
        <ProgramBill :programs="state.programs" />
      </section>
    </main>
  </div>
</template>

<style scoped>
.login-page {
  display: flex;
  min-height: 100vh;
  min-height: 100dvh;
  padding: clamp(20px, 4vw, 52px) clamp(20px, 4.6vw, 72px);
}

.login {
  display: grid;
  grid-template-columns: minmax(0, 1.16fr) minmax(350px, 0.84fr);
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    "brand sheet"
    "hero sheet"
    "bill sheet";
  column-gap: clamp(36px, 5.5vw, 96px);
  width: min(1340px, 100%);
  margin: auto;
}

.login__brand {
  grid-area: brand;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 4px;
}

.login__back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 6px;
  color: var(--bone-muted);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
  transition: color 0.18s ease;
}

.login__back:hover {
  color: var(--bone);
}

.login__hero {
  grid-area: hero;
  align-self: center;
  padding: clamp(18px, 4vh, 44px) 0;
  animation: rise 0.8s var(--ease-out) both;
}

.login__year {
  margin-left: -0.045em;
  color: var(--bone-strong);
  font-size: clamp(7rem, 14vw, 13.8rem);
  line-height: 0.76;
  letter-spacing: -0.045em;
}

.login__title {
  margin-top: clamp(8px, 1.8vw, 20px);
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: clamp(3.1rem, 6.4vw, 6.2rem);
  font-weight: 900;
  line-height: 1.08;
  letter-spacing: 0.055em;
}

.login__bill {
  grid-area: bill;
  animation: rise 0.75s 0.14s var(--ease-out) both;
}

.bill-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 7px;
}

.bill-head h2 {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.bill-head span {
  color: var(--bone-faint);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
}

.login__sheet {
  grid-area: sheet;
  align-self: center;
  padding: clamp(28px, 3.2vw, 42px) clamp(24px, 2.9vw, 38px) clamp(24px, 2.6vw, 32px);
  border-top: 3px solid var(--accent);
  border-radius: var(--radius);
  background: var(--paper);
  box-shadow:
    0 40px 110px rgba(0, 0, 0, 0.4),
    0 1px 0 rgba(255, 255, 255, 0.32) inset;
  animation: rise 0.75s 0.06s var(--ease-out) both;
}

.login__event {
  color: var(--paper-soft);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.16em;
}

.login__heading {
  margin-top: 9px;
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: clamp(1.6rem, 2.1vw, 1.95rem);
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.02em;
}

.login__form {
  margin-top: 22px;
}

.dept-list {
  border-bottom: 1px solid var(--paper-line);
}

.dept {
  position: relative;
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) 14px;
  align-items: center;
  column-gap: 10px;
  min-height: 54px;
  padding: 0 8px;
  border-top: 1px solid var(--paper-line);
  color: var(--paper-ink);
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    color 0.18s ease;
}

.dept:hover {
  background: rgba(19, 24, 17, 0.055);
}

.dept:focus-within {
  outline: 2px solid var(--paper-ink);
  outline-offset: -4px;
}

.dept.is-selected {
  background: var(--paper-ink);
  color: var(--bone-strong);
}

.dept.is-selected:focus-within {
  outline-color: var(--bone);
}

.dept__index {
  color: var(--paper-soft);
  font-size: 11px;
  letter-spacing: 0.05em;
  transition: color 0.18s ease;
}

.dept.is-selected .dept__index {
  color: var(--accent-bright);
}

.dept__name {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.025em;
}

.dept__mark {
  justify-self: end;
  width: 13px;
  height: 13px;
  border: 1px solid var(--paper-line-strong);
  border-radius: 1px;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease;
}

.dept.is-selected .dept__mark {
  border-color: var(--accent-bright);
  background: var(--accent-bright);
}

.login__note {
  margin-top: 13px;
  color: var(--paper-soft);
  font-size: 12px;
  line-height: 1.7;
  letter-spacing: 0.01em;
}

.login__submit {
  justify-content: space-between;
  min-height: 54px;
  margin-top: 18px;
  padding: 0 18px;
  font-size: 16px;
}

@media (max-width: 900px) {
  .login-page {
    align-items: flex-start;
    padding: 18px 16px calc(32px + env(safe-area-inset-bottom));
  }

  .login {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    grid-template-areas:
      "brand"
      "sheet"
      "bill";
    row-gap: 18px;
    width: 100%;
    max-width: 520px;
    margin: 0 auto;
  }

  .login__hero {
    display: none;
  }

  .login__brand {
    padding-top: 2px;
  }

  .login__sheet {
    padding: 26px 22px 24px;
  }

  .login__bill {
    margin-top: 6px;
    animation-delay: 0.08s;
  }
}

@media (max-width: 380px) {
  .dept {
    min-height: 51px;
    padding: 0 5px;
    column-gap: 7px;
  }

  .login__sheet {
    padding: 24px 18px 22px;
  }

  .dept__name {
    font-size: 15px;
  }
}
</style>
