import { ensureVoterId } from './storage';
import type {
  AdminLoginResponse,
  AdminOverview,
  BallotState,
  BallotSubmission,
  BallotSubmissionPayload,
  CastVotePayload,
  MyVote,
  PublicState,
  ResultsPayload,
} from './types';

let apiBasePromise: Promise<string> | null = null;

/**
 * GitHub Pages cannot run the API. The static build reads the current backend
 * URL from a small JSON file at runtime, so moving the tunnel does not require
 * rebuilding the frontend. Local/same-origin deployments use an empty base.
 */
async function loadApiBase(): Promise<string> {
  if (!apiBasePromise) {
    const configUrl = `${import.meta.env.BASE_URL}api-config.json?t=${Date.now()}`;
    apiBasePromise = fetch(configUrl, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return '';
        const data = (await response.json()) as { apiBase?: unknown };
        return typeof data?.apiBase === 'string' ? data.apiBase.trim().replace(/\/+$/, '') : '';
      })
      .catch(() => '');
  }
  return apiBasePromise;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function errorMessage(error: unknown, fallback = '操作失败，请稍后重试。'): string {
  if (error instanceof ApiError) return error.message || fallback;
  return fallback;
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0;
}

async function readError(response: Response): Promise<ApiError> {
  let code = 'REQUEST_FAILED';
  let message = `请求失败（${response.status}）`;
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    if (body?.error?.code) code = body.error.code;
    if (body?.error?.message) message = body.error.message;
  } catch {
    // Non-JSON error response; keep the generic message.
  }
  return new ApiError(response.status, code, message);
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const apiBase = await loadApiBase();
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  headers.set('X-Voter-Id', ensureVoterId());
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      credentials: apiBase ? 'include' : 'same-origin',
      ...init,
      headers,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '网络连接失败，请检查网络后重试。');
  }
  if (!response.ok) throw await readError(response);
  return response;
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init);
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(500, 'BAD_RESPONSE', '服务器返回了无法识别的内容。');
  }
}

function adminHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

export function getPublicState(): Promise<PublicState> {
  return requestJson<PublicState>('/api/state');
}

export function getBallotState(): Promise<BallotState> {
  return requestJson<BallotState>('/api/ballot');
}

export function submitBallot(
  payload: BallotSubmissionPayload,
): Promise<{ ballot: BallotSubmission }> {
  return requestJson<{ ballot: BallotSubmission }>('/api/ballot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function castVote(payload: CastVotePayload): Promise<{ vote: MyVote }> {
  return requestJson<{ vote: MyVote }>('/api/votes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function loginHost(password: string): Promise<AdminLoginResponse> {
  return requestJson<AdminLoginResponse>('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
}

export function getAdminOverview(token: string): Promise<AdminOverview> {
  return requestJson<AdminOverview>('/api/admin/overview', { headers: adminHeaders(token) });
}

export async function adminProgramAction(
  token: string,
  programId: string,
  action: 'open' | 'close' | 'skip',
): Promise<AdminOverview> {
  const data = await requestJson<{ ok: true; overview: AdminOverview }>(
    `/api/admin/programs/${encodeURIComponent(programId)}/${action}`,
    { method: 'POST', headers: adminHeaders(token) },
  );
  return data.overview;
}

export async function revealResults(token: string): Promise<AdminOverview> {
  const data = await requestJson<{ ok: true; overview: AdminOverview }>('/api/admin/results/reveal', {
    method: 'POST',
    headers: adminHeaders(token),
  });
  return data.overview;
}

export async function retractResults(token: string): Promise<AdminOverview> {
  const data = await requestJson<{ ok: true; overview: AdminOverview }>('/api/admin/results/retract', {
    method: 'POST',
    headers: adminHeaders(token),
  });
  return data.overview;
}

export async function resetEvent(token: string): Promise<AdminOverview> {
  const data = await requestJson<{ ok: true; overview: AdminOverview }>('/api/admin/reset', {
    method: 'POST',
    headers: adminHeaders(token),
  });
  return data.overview;
}

export async function downloadAdminCsv(
  token: string,
  kind: 'votes' | 'scores',
): Promise<{ blob: Blob; filename: string }> {
  const response = await request(`/api/admin/export/${kind}.csv`, {
    headers: adminHeaders(token),
  });
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const fallback = kind === 'votes' ? 'gala-votes.csv' : 'gala-scores.csv';
  return { blob, filename: match?.[1] || fallback };
}

export type { ResultsPayload };
