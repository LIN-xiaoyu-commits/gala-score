<script setup lang="ts">
import { computed, watch } from 'vue';
import BrandMark from '../components/BrandMark.vue';
import PageError from '../components/PageError.vue';
import PageLoading from '../components/PageLoading.vue';
import QrPanel from '../components/QrPanel.vue';
import ResultsBoard from '../components/ResultsBoard.vue';
import { errorMessage, getPublicState } from '../api';
import { usePolling } from '../composables/usePolling';
import { hasLatinTitle, pad2, setPageTitle } from '../format';
import { appBaseUrl, isLocalAddress } from '../url';
import type { PublicProgram, PublicState } from '../types';

const { data, error, loading, stale, refresh } = usePolling<PublicState>(getPublicState, {
  interval: 2000,
});

const currentProgram = computed<PublicProgram | null>(() => {
  const state = data.value;
  if (!state?.currentProgramId) return null;
  return state.programs.find((program) => program.id === state.currentProgramId) ?? null;
});

type Phase = 'loading' | 'results' | 'voting' | 'interlude' | 'playbill';

const phase = computed<Phase>(() => {
  const state = data.value;
  if (!state) return 'loading';
  if (state.resultsRevealed) return 'results';
  if (state.votingOpen && currentProgram.value) return 'voting';
  if (currentProgram.value) return 'interlude';
  return 'playbill';
});

const nextProgram = computed<PublicProgram | null>(
  () => data.value?.programs.find((program) => program.status === 'upcoming') ?? null,
);

const phaseKey = computed(() => {
  if (phase.value === 'voting') return `voting-${currentProgram.value?.id}`;
  if (phase.value === 'interlude') return `interlude-${currentProgram.value?.id}-${nextProgram.value?.id ?? 'none'}`;
  if (phase.value === 'playbill') return 'playbill';
  return 'results';
});

const audienceBase = computed(() => appBaseUrl(data.value?.publicUrl ?? null));
const localQr = computed(() => isLocalAddress(audienceBase.value));

const headerStatus = computed(() => {
  const state = data.value;
  if (!state) return { text: '', live: false };
  if (phase.value === 'voting') return { text: '评分进行中', live: true };
  if (phase.value === 'interlude') {
    return { text: state.allClosed ? '等待公布' : '本轮已结束', live: false };
  }
  if (phase.value === 'playbill') {
    return { text: state.allClosed ? '等待公布' : '即将开始', live: false };
  }
  return { text: '', live: false };
});

const playbillNote = computed(() =>
  data.value?.allClosed ? '评分已结束，等待公布结果' : '评分即将开始',
);

const interludeNote = computed(() =>
  data.value?.allClosed ? '全部节目已结束，等待结果公布。' : '下一首节目即将开始。',
);

watch(
  () => data.value?.event.name,
  (name) => setPageTitle(name, '舞台大屏'),
  { immediate: true },
);
</script>

<template>
  <div class="stage-page">
    <PageLoading v-if="loading && !data" label="正在连接舞台大屏" />
    <PageError
      v-else-if="!data"
      title="舞台大屏连接不上"
      :message="errorMessage(error, '请检查网络或服务器后重试。')"
      @retry="refresh"
    />

    <template v-else>
      <!-- Final results -->
      <main
        v-if="phase === 'results' && data.results"
        id="main"
        :key="phaseKey"
        class="stage-results"
        tabindex="-1"
      >
        <ResultsBoard :results="data.results" :event-name="data.event.name" variant="stage" />
      </main>

      <!-- Voting / playbill / interlude -->
      <template v-else>
        <header class="stage-header">
          <BrandMark :label="data.event.name" meta="节目评分" large />
          <span class="stage-header__status" :class="{ 'is-live': headerStatus.live }">
            <i v-if="headerStatus.text" class="dot" aria-hidden="true"></i>
            {{ headerStatus.text }}
          </span>
        </header>

        <main
          id="main"
          :key="phaseKey"
          class="stage-main"
          :class="`stage-main--${phase}`"
          tabindex="-1"
        >
          <!-- QR voting -->
          <template v-if="phase === 'voting' && currentProgram">
            <section class="stage-program" aria-labelledby="stage-title">
              <p class="stage-meta">
                第 {{ currentProgram.order }} 首 / 共 {{ data.programs.length }} 首
              </p>
              <h1
                id="stage-title"
                class="stage-title"
                :class="{ 'is-latin': hasLatinTitle(currentProgram.title) }"
              >
                {{ currentProgram.title }}
              </h1>
              <p class="stage-byline">
                {{ currentProgram.departmentName
                }}<template v-if="currentProgram.type"> · {{ currentProgram.type }}</template>
              </p>
              <div class="stage-rule" aria-hidden="true"></div>
            </section>

            <aside class="stage-qr">
              <QrPanel
                :url="audienceBase"
                label="扫码进入评分"
                :count="data.currentVoteCount"
                count-unit="人参与评分"
                size="stage"
                show-url
              />
              <p v-if="localQr" class="stage-qr__warn" role="note">
                当前二维码指向本机地址，手机无法扫码。请通过公网域名访问，或在控台配置 PUBLIC_URL。
              </p>
            </aside>
          </template>

          <!-- Programme bill -->
          <template v-else-if="phase === 'playbill'">
            <section class="playbill-lead" aria-labelledby="stage-playbill-title">
              <p class="playbill-year numeral" aria-hidden="true">{{ data.event.year }}</p>
              <h1 id="stage-playbill-title" class="playbill-title">节目单</h1>
              <p class="playbill-note">{{ playbillNote }}</p>
            </section>

            <ol class="playbill-list" aria-label="今晚节目单">
              <li v-for="program in data.programs" :key="program.id" class="playbill-item">
                <span class="playbill-num numeral" aria-hidden="true">{{ pad2(program.order) }}</span>
                <div class="playbill-body">
                  <h2 class="playbill-name" :class="{ 'is-latin': hasLatinTitle(program.title) }">
                    {{ program.title }}
                  </h2>
                  <p class="playbill-meta">
                    {{ program.departmentName
                    }}<template v-if="program.type"> · {{ program.type }}</template>
                  </p>
                </div>
              </li>
            </ol>
          </template>

          <!-- Intermediate state -->
          <template v-else-if="phase === 'interlude' && currentProgram">
            <section class="stage-program" aria-labelledby="stage-title">
              <p class="stage-meta">本轮评分已结束</p>
              <h1
                id="stage-title"
                class="stage-title"
                :class="{ 'is-latin': hasLatinTitle(currentProgram.title) }"
              >
                {{ currentProgram.title }}
              </h1>
              <p class="stage-byline">
                {{ currentProgram.departmentName
                }}<template v-if="currentProgram.type"> · {{ currentProgram.type }}</template>
              </p>
              <p class="stage-note">{{ interludeNote }}</p>
            </section>

            <aside v-if="nextProgram" class="stage-next">
              <p class="stage-next__label">下一首</p>
              <p class="stage-next__num numeral" aria-hidden="true">{{ pad2(nextProgram.order) }}</p>
              <h2 class="stage-next__title" :class="{ 'is-latin': hasLatinTitle(nextProgram.title) }">
                {{ nextProgram.title }}
              </h2>
              <p class="stage-next__meta">
                {{ nextProgram.departmentName
                }}<template v-if="nextProgram.type"> · {{ nextProgram.type }}</template>
              </p>
            </aside>
            <aside v-else class="stage-hold">
              <p class="stage-hold__label">最终结果</p>
              <p class="stage-hold__text">即将公布</p>
            </aside>
          </template>
        </main>

        <div v-if="stale" class="stage-stale" role="status">网络波动，正在重连…</div>
      </template>

      <div v-if="phase === 'results' && stale" class="stage-stale" role="status">
        网络波动，正在重连…
      </div>
    </template>
  </div>
</template>

<style scoped>
.stage-page {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
}

.stage-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  width: 100%;
  max-width: 1760px;
  margin: 0 auto;
  padding: calc(clamp(22px, 3.4vw, 48px) + env(safe-area-inset-top)) clamp(24px, 4.6vw, 76px) 0;
}

.stage-header__status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--bone-muted);
  font-size: clamp(11px, 0.9vw, 13px);
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.12em;
  white-space: nowrap;
}

.stage-header__status.is-live {
  color: var(--accent-bright);
}

.stage-header__status .dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--bone-faint);
}

.stage-header__status.is-live .dot {
  background: var(--accent-bright);
  animation: live-pulse 2s ease-in-out infinite;
}

.stage-main {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1.14fr) minmax(0, 0.86fr);
  align-items: center;
  gap: clamp(32px, 5vw, 96px);
  width: 100%;
  max-width: 1760px;
  margin: 0 auto;
  padding: clamp(20px, 3vh, 40px) clamp(24px, 4.6vw, 76px) clamp(32px, 5vh, 64px);
  animation: swap-in 0.45s var(--ease-out) both;
}

.stage-program {
  min-width: 0;
}

.stage-meta {
  color: var(--bone-muted);
  font-size: clamp(11px, 1vw, 14px);
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.15em;
}

.stage-title {
  margin-top: clamp(12px, 2vh, 24px);
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(4rem, 8.2vw, 9rem);
  font-weight: 600;
  line-height: 1.02;
  letter-spacing: 0.025em;
  text-wrap: balance;
}

.stage-title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  font-size: clamp(3.4rem, 7vw, 7.6rem);
  line-height: 1.02;
  letter-spacing: -0.015em;
}

.stage-byline {
  margin-top: clamp(12px, 1.6vw, 20px);
  color: var(--bone-soft);
  font-size: clamp(15px, 1.35vw, 22px);
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.08em;
}

.stage-rule {
  width: clamp(32px, 3vw, 48px);
  height: 2px;
  margin-top: clamp(20px, 3vh, 36px);
  background: var(--accent);
}

.stage-note {
  margin-top: clamp(18px, 2.4vh, 28px);
  color: var(--bone-muted);
  font-size: clamp(13px, 1.15vw, 18px);
  line-height: 1.7;
  letter-spacing: 0.03em;
}

.stage-qr {
  justify-self: end;
  width: clamp(270px, 24vw, 390px);
}

.stage-qr__warn {
  margin-top: 12px;
  color: var(--accent-bright);
  font-size: clamp(11px, 0.85vw, 12.5px);
  line-height: 1.65;
  text-align: center;
}

/* Playbill --------------------------------------------------------------- */

.playbill-lead {
  min-width: 0;
}

.playbill-year {
  margin-left: -0.045em;
  color: var(--bone-strong);
  font-size: clamp(6rem, 12.6vw, 13rem);
  line-height: 0.76;
  letter-spacing: -0.045em;
}

.playbill-title {
  margin-top: clamp(10px, 1.6vw, 20px);
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: clamp(3rem, 5.8vw, 6rem);
  font-weight: 900;
  line-height: 1.08;
  letter-spacing: 0.06em;
}

.playbill-note {
  margin-top: clamp(12px, 1.8vw, 20px);
  color: var(--bone-muted);
  font-size: clamp(12px, 1vw, 15px);
  font-weight: 600;
  line-height: 1.6;
  letter-spacing: 0.09em;
}

.playbill-list {
  align-self: center;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.playbill-item {
  display: grid;
  grid-template-columns: clamp(26px, 2.2vw, 38px) minmax(0, 1fr);
  align-items: baseline;
  column-gap: clamp(8px, 1vw, 14px);
  padding: clamp(8px, 0.95vw, 13px) 0;
}

.playbill-item + .playbill-item {
  border-top: 1px solid var(--line);
}

.playbill-num {
  color: var(--bone-faint);
  font-size: clamp(10px, 0.85vw, 12px);
  letter-spacing: 0.04em;
}

.playbill-body {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: clamp(10px, 1.4vw, 20px);
  row-gap: 2px;
  min-width: 0;
}

.playbill-name {
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: clamp(1.25rem, 1.8vw, 1.9rem);
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.025em;
}

.playbill-name.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  font-size: clamp(1.35rem, 1.95vw, 2rem);
  letter-spacing: 0.01em;
}

.playbill-meta {
  color: var(--bone-muted);
  font-size: clamp(11px, 0.9vw, 13px);
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

/* Interlude -------------------------------------------------------------- */

.stage-next {
  justify-self: end;
  width: clamp(250px, 23vw, 360px);
  padding: clamp(22px, 2.4vw, 32px) clamp(22px, 2.4vw, 32px) clamp(24px, 2.6vw, 34px);
  border: 1px solid var(--line);
  border-top: 2px solid var(--accent);
  background: rgba(240, 234, 220, 0.03);
  animation: rise 0.5s 0.08s var(--ease-out) both;
}

.stage-next__label {
  color: var(--bone-faint);
  font-size: clamp(10px, 0.85vw, 12px);
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.16em;
}

.stage-next__num {
  margin-top: clamp(12px, 1.6vw, 20px);
  color: var(--accent-bright);
  font-size: clamp(2.2rem, 3.4vw, 3.6rem);
  line-height: 0.9;
}

.stage-next__title {
  margin-top: clamp(10px, 1.3vw, 16px);
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: clamp(1.8rem, 2.8vw, 2.8rem);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.02em;
  text-wrap: balance;
}

.stage-next__title.is-latin {
  font-family: var(--font-display);
  font-style: italic;
  line-height: 1.1;
}

.stage-next__meta {
  margin-top: 8px;
  color: var(--bone-muted);
  font-size: clamp(11px, 0.95vw, 14px);
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.06em;
}

.stage-hold {
  justify-self: end;
  width: clamp(250px, 23vw, 360px);
  padding: clamp(24px, 2.6vw, 34px);
  border-top: 2px solid var(--line-strong);
}

.stage-hold__label {
  color: var(--bone-faint);
  font-size: clamp(10px, 0.85vw, 12px);
  font-weight: 600;
  letter-spacing: 0.16em;
}

.stage-hold__text {
  margin-top: 8px;
  color: var(--bone);
  font-family: var(--font-serif);
  font-size: clamp(1.6rem, 2.4vw, 2.4rem);
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.03em;
}

/* Results on the projector ---------------------------------------------- */

.stage-results {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: clamp(16px, 2.4vw, 34px) clamp(20px, 4vw, 64px);
  animation: fade-in 0.5s var(--ease-out) both;
}

.stage-stale {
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

@media (max-width: 980px) {
  .stage-main {
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
    gap: 28px;
  }

  .stage-qr {
    justify-self: start;
    width: min(100%, 320px);
  }

  .stage-next,
  .stage-hold {
    justify-self: start;
    width: min(100%, 320px);
  }

  .stage-title {
    font-size: clamp(3rem, 12vw, 5.5rem);
  }

  .stage-title.is-latin {
    font-size: clamp(2.6rem, 10vw, 4.4rem);
  }

  .playbill-year {
    font-size: clamp(4.6rem, 18vw, 8rem);
  }

  .playbill-title {
    font-size: clamp(2.4rem, 10vw, 4rem);
  }
}

@media (max-width: 560px) {
  .stage-header {
    padding-left: 18px;
    padding-right: 18px;
  }

  .stage-main {
    padding-left: 18px;
    padding-right: 18px;
  }

  .stage-qr {
    width: min(100%, 280px);
  }

  .stage-stale {
    max-width: calc(100vw - 32px);
    white-space: normal;
    text-align: center;
  }
}
</style>
