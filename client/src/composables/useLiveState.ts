import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import { getPublicState } from '../api';
import type { PublicState } from '../types';

type BaseState = Omit<PublicState, 'myVote'>;

interface LiveOptions {
  pollInterval?: number;
  fallbackPollInterval?: number;
}

function websocketUrl(): string {
  const url = new URL('/api/ws', window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

/**
 * Public-state sync for audience, stage and results views.
 *
 * - The Node server advertises `realtime: false`; we poll it as before.
 * - The Cloudflare Worker advertises `realtime: true`; we open one WebSocket
 *   and receive state pushes instead of polling. If the socket drops, the
 *   composable falls back to slower HTTP polling and keeps trying to reconnect.
 *
 * WebSocket pushes carry the shared public state and omit `myVote` so every
 * socket can receive the same payload. `myVote` is fetched with the initial
 * HTTP state and preserved locally while the current programme stays the same.
 */
export function useLiveState(options: LiveOptions = {}) {
  const pollInterval = options.pollInterval ?? 3000;
  const fallbackPollInterval = options.fallbackPollInterval ?? 8000;

  const data = ref<PublicState | null>(null) as Ref<PublicState | null>;
  const error = ref<unknown | null>(null);
  const loading = ref(true);
  const stale = ref(false);

  let active = false;
  let inFlight = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let socket: WebSocket | null = null;

  function clearPollTimer() {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function pollDelayFor(state: PublicState | null): number {
    return state?.realtime ? fallbackPollInterval : pollInterval;
  }

  function schedulePoll(delay: number) {
    if (!active || pollTimer !== null) return;
    pollTimer = setTimeout(() => {
      pollTimer = null;
      void refresh();
    }, delay);
  }

  function applySocketState(base: BaseState) {
    const previous = data.value;
    const myVote =
      previous && previous.currentProgramId === base.currentProgramId ? previous.myVote : null;
    data.value = { ...base, myVote };
    loading.value = false;
    error.value = null;
    stale.value = false;
  }

  function closeSocket() {
    const current = socket;
    socket = null;
    if (!current) return;
    current.onopen = null;
    current.onmessage = null;
    current.onclose = null;
    current.onerror = null;
    try {
      current.close();
    } catch {
      // already closed
    }
  }

  function connectSocket() {
    if (!active || socket) return;
    let next: WebSocket;
    try {
      next = new WebSocket(websocketUrl());
    } catch {
      stale.value = data.value !== null;
      schedulePoll(fallbackPollInterval);
      return;
    }
    socket = next;

    next.onopen = () => {
      if (socket !== next) return;
      stale.value = false;
      error.value = null;
      clearPollTimer();
      // Re-sync in case something changed between the HTTP fetch and the
      // socket opening.
      try {
        next.send('refresh');
      } catch {
        // ignore
      }
    };

    next.onmessage = (event) => {
      if (socket !== next || typeof event.data !== 'string') return;
      let message: unknown;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (
        message &&
        typeof message === 'object' &&
        (message as { type?: string }).type === 'state' &&
        (message as { state?: BaseState }).state
      ) {
        applySocketState((message as { state: BaseState }).state);
        clearPollTimer();
      }
    };

    next.onclose = () => {
      if (socket !== next) return;
      socket = null;
      if (!active) return;
      if (data.value?.realtime) {
        stale.value = data.value !== null;
        schedulePoll(fallbackPollInterval);
      }
    };

    next.onerror = () => {
      if (socket === next) {
        try {
          next.close();
        } catch {
          // ignore
        }
      }
    };
  }

  async function refresh() {
    if (!active || inFlight) return;
    inFlight = true;
    try {
      const next = await getPublicState();
      if (!active) return;
      data.value = next;
      error.value = null;
      stale.value = false;
      loading.value = false;
      clearPollTimer();
      if (next.realtime) {
        connectSocket();
      } else {
        schedulePoll(pollInterval);
      }
    } catch (caught) {
      if (!active) return;
      error.value = caught;
      loading.value = false;
      stale.value = data.value !== null;
      schedulePoll(pollDelayFor(data.value));
    } finally {
      inFlight = false;
    }
  }

  function handleVisibilityChange() {
    if (document.hidden || !active) return;
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send('refresh');
      } catch {
        // ignore
      }
    } else {
      void refresh();
    }
  }

  onMounted(() => {
    active = true;
    document.addEventListener('visibilitychange', handleVisibilityChange);
    void refresh();
  });

  onBeforeUnmount(() => {
    active = false;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    clearPollTimer();
    closeSocket();
  });

  return { data, error, loading, stale, refresh };
}
