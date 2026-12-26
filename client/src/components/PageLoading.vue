<script setup lang="ts">
import SealMark from './SealMark.vue';

withDefaults(
  defineProps<{
    label?: string;
  }>(),
  { label: '正在加载' },
);
</script>

<template>
  <div class="page-loading" role="status" aria-live="polite" aria-busy="true">
    <SealMark size="lg" />
    <p class="page-loading__label">{{ label }}</p>
    <div class="page-loading__bars" aria-hidden="true">
      <span class="page-loading__bar page-loading__bar--long"></span>
      <span class="page-loading__bar page-loading__bar--mid"></span>
      <span class="page-loading__bar page-loading__bar--short"></span>
    </div>
  </div>
</template>

<style scoped>
.page-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  min-height: 100vh;
  min-height: 100dvh;
  padding: var(--page-pad);
}

.page-loading__label {
  margin-top: 4px;
  color: var(--bone-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.18em;
}

.page-loading__bars {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}

.page-loading__bar {
  height: 7px;
  border-radius: 1px;
  background: linear-gradient(
    90deg,
    rgba(240, 234, 220, 0.06) 0%,
    rgba(240, 234, 220, 0.18) 48%,
    rgba(240, 234, 220, 0.06) 100%
  );
  background-size: 200% 100%;
  animation: shimmer 1.9s linear infinite;
}

.page-loading__bar--long {
  width: min(240px, 58vw);
}

.page-loading__bar--mid {
  width: min(168px, 42vw);
}

.page-loading__bar--short {
  width: min(96px, 26vw);
}
</style>
