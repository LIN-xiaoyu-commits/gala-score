<script setup lang="ts">
import { hasLatinTitle, pad2 } from '../format';
import type { ProgramStatus } from '../types';

interface BillProgram {
  id: string;
  order: number;
  title: string;
  type: string;
  departmentName: string;
  status: ProgramStatus;
}

withDefaults(
  defineProps<{
    programs: BillProgram[];
    showStatus?: boolean;
  }>(),
  { showStatus: false },
);

const statusText: Record<ProgramStatus, string> = {
  upcoming: '未开始',
  open: '评分中',
  closed: '已结束',
};
</script>

<template>
  <ol class="bill" :class="{ 'bill--status': showStatus }">
    <li
      v-for="program in programs"
      :key="program.id"
      class="bill__item"
      :class="`is-${program.status}`"
    >
      <span class="bill__num numeral" aria-hidden="true">{{ pad2(program.order) }}</span>
      <span class="bill__text">
        <span class="bill__title" :class="{ 'is-latin': hasLatinTitle(program.title) }">
          {{ program.title }}
        </span>
        <span class="bill__meta">
          {{ program.departmentName }}<template v-if="program.type"> · {{ program.type }}</template>
        </span>
      </span>
      <span v-if="showStatus" class="bill__status">
        <i class="bill__dot" aria-hidden="true"></i>
        {{ statusText[program.status] }}
      </span>
    </li>
  </ol>
</template>

<style scoped>
.bill {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: clamp(24px, 4vw, 48px);
  border-bottom: 1px solid var(--line);
}

.bill__item {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  align-items: baseline;
  column-gap: 8px;
  padding: 9px 0 10px;
  border-top: 1px solid var(--line);
  min-width: 0;
}

.bill--status .bill__item {
  grid-template-columns: 24px minmax(0, 1fr) auto;
}

.bill__num {
  color: var(--bone-faint);
  font-size: 11px;
  letter-spacing: 0.04em;
}

.bill__text {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 10px;
  row-gap: 1px;
  min-width: 0;
}

.bill__title {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
}

.bill__title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  font-weight: 600;
  font-size: 18px;
  letter-spacing: 0.01em;
}

.bill__meta {
  color: var(--bone-muted);
  font-size: 11.5px;
  line-height: 1.5;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.bill__status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: center;
  color: var(--bone-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.bill__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--bone-faint);
}

.bill__item.is-open .bill__title {
  color: var(--bone-strong);
}

.bill__item.is-open .bill__status {
  color: var(--accent-bright);
}

.bill__item.is-open .bill__dot {
  background: var(--accent-bright);
  animation: live-pulse 2s ease-in-out infinite;
}

.bill__item.is-closed .bill__title {
  color: var(--bone-soft);
}

.bill__item.is-closed .bill__dot {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--bone-faint);
}

@media (max-width: 640px) {
  .bill {
    grid-template-columns: minmax(0, 1fr);
  }

  .bill__item {
    padding: 10px 0;
  }

  .bill__title {
    font-size: 17px;
  }

  .bill__meta {
    font-size: 12px;
  }
}
</style>
