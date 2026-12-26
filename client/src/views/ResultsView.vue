<script setup lang="ts">
import { watch } from 'vue';
import BrandMark from '../components/BrandMark.vue';
import PageError from '../components/PageError.vue';
import PageLoading from '../components/PageLoading.vue';
import ResultsBoard from '../components/ResultsBoard.vue';
import { errorMessage, getPublicState } from '../api';
import { usePolling } from '../composables/usePolling';
import { setPageTitle } from '../format';
import type { PublicState } from '../types';

const { data, error, loading, stale, refresh } = usePolling<PublicState>(getPublicState, {
  interval: 3000,
});

watch(
  () => data.value?.event.name,
  (name) => setPageTitle(name, '最终结果'),
  { immediate: true },
);
</script>

<template>
  <div class="results-page">
    <PageLoading v-if="loading && !data" label="正在读取结果" />
    <PageError
      v-else-if="!data"
      title="结果页暂时连接不上"
      :message="errorMessage(error, '请检查网络后再试一次。')"
      @retry="refresh"
    />

    <template v-else>
      <template v-if="data.resultsRevealed && data.results">
        <main id="main" class="results-main" tabindex="-1">
          <div class="results-board-wrap">
            <ResultsBoard :results="data.results" :event-name="data.event.name" variant="page" />
          </div>
        </main>
        <div v-if="stale" class="stale-note" role="status">网络波动，正在重连…</div>
      </template>

      <template v-else>
        <header class="results-header">
          <BrandMark :label="data.event.name" meta="节目评分" />
        </header>

        <main id="main" class="pending" tabindex="-1">
          <p class="pending__label">最终结果</p>
          <h1 class="pending__title">尚未公布</h1>
          <div class="pending__rule" aria-hidden="true"></div>
          <p class="pending__text">
            {{
              data.allClosed
                ? '评分已结束，请等待主持人公布最终排名。'
                : '全部节目结束后，主持人会在这里公布最终排名。'
            }}
          </p>
        </main>

        <div v-if="stale" class="stale-note" role="status">网络波动，正在重连…</div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.results-page {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
}

.results-header {
  width: 100%;
  max-width: 1440px;
  margin: 0 auto;
  padding: calc(18px + env(safe-area-inset-top)) var(--page-pad) 12px;
}

.results-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  padding: clamp(14px, 2.6vw, 36px) var(--page-pad) calc(36px + env(safe-area-inset-bottom));
}

.results-board-wrap {
  width: 100%;
  margin-top: auto;
  margin-bottom: auto;
}

.pending {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 28px var(--page-pad) calc(70px + env(safe-area-inset-bottom));
  text-align: center;
}

.pending__label {
  color: var(--bone-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.18em;
}

.pending__title {
  margin-top: 16px;
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(3.2rem, 9.5vw, 6.8rem);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: 0.05em;
  text-wrap: balance;
}

.pending__rule {
  width: 40px;
  height: 2px;
  margin-top: clamp(22px, 3.4vh, 34px);
  background: var(--accent);
}

.pending__text {
  max-width: 32em;
  margin-top: 18px;
  color: var(--bone-muted);
  font-size: 13.5px;
  line-height: 1.8;
}

.stale-note {
  position: fixed;
  left: 50%;
  bottom: calc(18px + env(safe-area-inset-bottom));
  z-index: 40;
  transform: translateX(-50%);
  padding: 8px 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--ink-850);
  color: var(--bone-soft);
  font-size: 12px;
  line-height: 1.5;
  white-space: nowrap;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
}

@media (max-width: 640px) {
  .results-main {
    padding: 12px 12px calc(28px + env(safe-area-inset-bottom));
  }

  .results-header {
    padding-left: 18px;
    padding-right: 18px;
  }

  .stale-note {
    max-width: calc(100vw - 32px);
    white-space: normal;
    text-align: center;
  }
}
</style>
