<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import QRCode from 'qrcode';

const props = withDefaults(
  defineProps<{
    url: string;
    label?: string;
    count?: number | null;
    countUnit?: string;
    size?: 'compact' | 'default' | 'stage';
    showUrl?: boolean;
  }>(),
  {
    label: '扫码进入评分',
    count: null,
    countUnit: '人参与评分',
    size: 'default',
    showUrl: false,
  },
);

const dataUrl = ref('');
const qrError = ref(false);
let generation = 0;
let alive = true;

onBeforeUnmount(() => {
  alive = false;
});

async function generateQr(url: string) {
  const token = ++generation;
  qrError.value = false;
  if (!url) {
    dataUrl.value = '';
    return;
  }
  try {
    const result = await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M',
      margin: 3,
      width: 720,
      color: { dark: '#111811', light: '#ede6d6' },
    });
    if (alive && token === generation) dataUrl.value = result;
  } catch {
    if (alive && token === generation) {
      dataUrl.value = '';
      qrError.value = true;
    }
  }
}

watch(() => props.url, generateQr, { immediate: true });

const displayUrl = computed(() => props.url.replace(/^https?:\/\//, '').replace(/\/$/, ''));
const hasCount = computed(() => props.count !== null && props.count !== undefined);
</script>

<template>
  <div class="qr-card" :class="[`qr-card--${size}`, { 'qr-card--no-count': !hasCount }]">
    <p class="qr-card__label">{{ label }}</p>
    <div class="qr-card__frame">
      <img
        v-if="dataUrl"
        :src="dataUrl"
        :alt="`${label}二维码，${url}`"
        width="720"
        height="720"
        decoding="async"
      />
      <div v-else-if="qrError" class="qr-card__frame-error" role="alert">二维码生成失败</div>
      <div v-else class="qr-card__pending" aria-hidden="true"></div>
    </div>
    <p v-if="showUrl" class="qr-card__url">{{ displayUrl }}</p>
    <div v-if="hasCount" class="qr-card__count">
      <span class="qr-card__count-label">已有</span>
      <span class="qr-card__count-value">{{ count }}</span>
      <span class="qr-card__count-label">{{ countUnit }}</span>
    </div>
  </div>
</template>

<style scoped>
.qr-card {
  width: 100%;
  padding: 22px 22px 18px;
  border-top: 3px solid var(--accent);
  border-radius: var(--radius);
  background: var(--paper);
  color: var(--paper-ink);
  box-shadow:
    0 32px 80px rgba(0, 0, 0, 0.34),
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
}

.qr-card--compact {
  padding: 14px 14px 12px;
}

.qr-card--stage {
  padding: clamp(20px, 2.4vw, 34px);
}

.qr-card__label {
  color: var(--paper-soft);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.14em;
  text-align: center;
}

.qr-card--stage .qr-card__label {
  font-size: clamp(13px, 1.05vw, 16px);
}

.qr-card__frame {
  margin-top: 12px;
  overflow: hidden;
  border-radius: 1px;
  background: #ede6d6;
}

.qr-card__frame img {
  width: 100%;
  height: auto;
  aspect-ratio: 1 / 1;
}

.qr-card__pending {
  aspect-ratio: 1 / 1;
  background: linear-gradient(
    110deg,
    rgba(19, 24, 17, 0.05) 20%,
    rgba(19, 24, 17, 0.11) 45%,
    rgba(19, 24, 17, 0.05) 70%
  );
  background-size: 220% 100%;
  animation: shimmer 1.8s linear infinite;
}

.qr-card__frame-error {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1 / 1;
  padding: 16px;
  color: var(--accent-deep);
  font-size: 12px;
  text-align: center;
}

.qr-card__url {
  margin-top: 9px;
  color: var(--paper-soft);
  font-size: 10.5px;
  line-height: 1.5;
  letter-spacing: 0.015em;
  text-align: center;
  overflow-wrap: anywhere;
}

.qr-card__count {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
  padding-top: 13px;
  border-top: 1px dashed var(--paper-line-strong);
  color: var(--paper-soft);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.06em;
}

.qr-card__count-value {
  color: var(--paper-ink);
  font-family: var(--font-serif);
  font-size: 26px;
  font-weight: 600;
  line-height: 0.9;
  font-variant-numeric: lining-nums tabular-nums;
}

.qr-card--compact .qr-card__count {
  margin-top: 8px;
  padding-top: 9px;
  font-size: 10px;
}

.qr-card--compact .qr-card__count-value {
  font-size: 21px;
}

.qr-card--stage .qr-card__count {
  margin-top: 14px;
  padding-top: 16px;
  font-size: clamp(12px, 1vw, 15px);
}

.qr-card--stage .qr-card__count-value {
  font-size: clamp(34px, 3.6vw, 56px);
}

.qr-card--no-count .qr-card__frame {
  margin-bottom: 2px;
}
</style>
