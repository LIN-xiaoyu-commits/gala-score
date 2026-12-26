<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'lg';
  }>(),
  { size: 'md' },
);
</script>

<template>
  <span class="seal" :class="`seal--${size}`" aria-hidden="true">岁</span>
</template>

<style scoped>
.seal {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius);
  background: var(--accent);
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-weight: 900;
  line-height: 1;
  box-shadow: inset 0 0 0 1px rgba(240, 234, 220, 0.32);
  padding-bottom: 1px;
}

.seal--sm {
  width: 26px;
  height: 26px;
  font-size: 16px;
}

.seal--md {
  width: 32px;
  height: 32px;
  font-size: 20px;
}

.seal--lg {
  width: 42px;
  height: 42px;
  font-size: 26px;
}
</style>
