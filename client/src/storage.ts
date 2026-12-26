const DEPARTMENT_KEY = 'gala.department';
const HOST_TOKEN_KEY = 'gala.host.token';
const VOTER_KEY = 'gala.voter';

function readStorage(storage: Storage | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage: Storage | undefined, key: string, value: string | null) {
  if (!storage) return;
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    // Storage can be unavailable in private modes; the page still works for
    // the current visit.
  }
}

export function readDepartment(): string | null {
  return readStorage(typeof localStorage === 'undefined' ? undefined : localStorage, DEPARTMENT_KEY);
}

export function storeDepartment(departmentId: string | null): void {
  writeStorage(typeof localStorage === 'undefined' ? undefined : localStorage, DEPARTMENT_KEY, departmentId);
}

export function readHostToken(): string | null {
  return readStorage(typeof sessionStorage === 'undefined' ? undefined : sessionStorage, HOST_TOKEN_KEY);
}

export function storeHostToken(token: string | null): void {
  writeStorage(typeof sessionStorage === 'undefined' ? undefined : sessionStorage, HOST_TOKEN_KEY, token);
}

/**
 * Stable per-browser voting id. It is sent as a header so the frontend can keep
 * working when GitHub Pages calls the API cross-origin through a tunnel, where
 * third-party cookies are often blocked.
 */
export function ensureVoterId(): string {
  const storage = typeof localStorage === 'undefined' ? undefined : localStorage;
  let id = readStorage(storage, VOTER_KEY);
  if (id) return id;
  id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `voter-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  writeStorage(storage, VOTER_KEY, id);
  return id;
}
