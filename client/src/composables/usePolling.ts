import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

interface PollingOptions {
  interval?: number;
  autoStart?: boolean;
  onError?: (error: unknown) => void;
}

/**
 * Poll a resource while the document is visible. Keeps the previous value on
 * a transient failure and surfaces `stale` so views can say they are
 * reconnecting. A 401 can be handled in `onError` by calling `stop()`.
 */
export function usePolling<T>(fetcher: () => Promise<T>, options: PollingOptions = {}) {
  const interval = options.interval ?? 3000;
  const data = ref<T | null>(null) as Ref<T | null>;
  const error = ref<unknown | null>(null);
  const loading = ref(true);
  const stale = ref(false);

  let active = false;
  let inFlightRun: number | null = null;
  let runId = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedule() {
    clearTimer();
    if (!active || document.hidden) return;
    timer = setTimeout(() => {
      timer = null;
      void refresh();
    }, interval);
  }

  async function refresh() {
    if (!active) return;
    const id = runId;
    if (inFlightRun === id) return;
    inFlightRun = id;
    try {
      const result = await fetcher();
      if (active && id === runId) {
        data.value = result;
        error.value = null;
        stale.value = false;
      }
    } catch (caught) {
      if (!(active && id === runId)) return;
      error.value = caught;
      stale.value = data.value !== null;
      loading.value = false;
      options.onError?.(caught);
    } finally {
      if (inFlightRun === id) inFlightRun = null;
      if (active && id === runId) {
        loading.value = false;
        schedule();
      }
    }
  }

  function start() {
    if (active) return;
    active = true;
    runId += 1;
    clearTimer();
    void refresh();
  }

  function stop() {
    active = false;
    runId += 1;
    clearTimer();
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      clearTimer();
    } else if (active) {
      clearTimer();
      void refresh();
    }
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (options.autoStart !== false) start();
  });

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    stop();
  });

  return { data, error, loading, stale, refresh, start, stop };
}
