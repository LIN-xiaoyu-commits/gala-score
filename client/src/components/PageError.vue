<script setup lang="ts">
import { PhArrowClockwise } from '@phosphor-icons/vue';
import SealMark from './SealMark.vue';

withDefaults(
  defineProps<{
    title?: string;
    message?: string;
    retryLabel?: string;
  }>(),
  {
    title: '暂时连接不上',
    message: '请检查网络后再试一次。',
    retryLabel: '重新加载',
  },
);

defineEmits<{
  retry: [];
}>();
</script>

<template>
  <div class="page-error" role="alert">
    <SealMark size="lg" />
    <h1 class="page-error__title">{{ title }}</h1>
    <p class="page-error__message">{{ message }}</p>
    <button type="button" class="btn btn--ghost page-error__retry" @click="$emit('retry')">
      <PhArrowClockwise :size="16" />
      <span>{{ retryLabel }}</span>
    </button>
  </div>
</template>

<style scoped>
.page-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  min-height: 100dvh;
  padding: var(--page-pad);
  text-align: center;
}

.page-error__title {
  margin-top: 22px;
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: clamp(1.6rem, 4vw, 2.2rem);
  font-weight: 600;
}

.page-error__message {
  max-width: 32ch;
  margin-top: 12px;
  color: var(--bone-muted);
  font-size: 14px;
  line-height: 1.75;
}

.page-error__retry {
  margin-top: 26px;
}
</style>
