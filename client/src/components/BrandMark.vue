<script setup lang="ts">
import SealMark from './SealMark.vue';

withDefaults(
  defineProps<{
    label: string;
    meta?: string;
    onPaper?: boolean;
    compact?: boolean;
    large?: boolean;
  }>(),
  { onPaper: false, compact: false, large: false },
);
</script>

<template>
  <div
    class="brand"
    :class="{ 'brand--paper': onPaper, 'brand--compact': compact, 'brand--large': large }"
  >
    <SealMark :size="compact ? 'sm' : large ? 'lg' : 'md'" />
    <span class="brand__text">
      <span class="brand__label">{{ label }}</span>
      <span v-if="meta" class="brand__meta">{{ meta }}</span>
    </span>
  </div>
</template>

<style scoped>
.brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.brand__text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.brand__label {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.015em;
  white-space: nowrap;
}

.brand__meta {
  color: var(--bone-muted);
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.18em;
}

.brand--compact .brand__label {
  font-size: 14px;
}

.brand--compact .brand__meta {
  font-size: 9.5px;
}

.brand--large {
  gap: 13px;
}

.brand--large .brand__label {
  font-size: clamp(18px, 1.45vw, 22px);
}

.brand--large .brand__meta {
  font-size: clamp(10px, 0.8vw, 12px);
}

.brand--paper .brand__label {
  color: var(--paper-ink);
}

.brand--paper .brand__meta {
  color: var(--paper-soft);
}
</style>
