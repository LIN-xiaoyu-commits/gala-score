import crypto from 'node:crypto';

const TOKEN_DOMAIN = 'gala-admin-v1';

export function hash(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

export function safeEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function checkPassword(input, expected) {
  return crypto.timingSafeEqual(hash(input), hash(expected));
}

function sign(payload, password) {
  return crypto.createHmac('sha256', password).update(`${TOKEN_DOMAIN}.${payload}`).digest('base64url');
}

export function createAdminToken(password, ttlMs, now = Date.now()) {
  const expiresAt = now + ttlMs;
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt }), 'utf8').toString('base64url');
  return { token: `${payload}.${sign(payload, password)}`, expiresAt };
}

export function verifyAdminToken(token, password, now = Date.now()) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!payload || !signature) return false;
  const expected = sign(payload, password);
  const expectedBuffer = Buffer.from(expected, 'utf8');
  const actualBuffer = Buffer.from(signature, 'utf8');
  if (expectedBuffer.length !== actualBuffer.length) return false;
  if (!crypto.timingSafeEqual(expectedBuffer, actualBuffer)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Number.isFinite(parsed.exp) && parsed.exp > now;
  } catch {
    return false;
  }
}

/** Small in-memory brute-force guard for the host login. */
export function createLoginLimiter({ maxFailures, windowMs }) {
  const entries = new Map();

  function stateFor(key, now) {
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.resetAt <= now) {
      entries.delete(key);
      return null;
    }
    return entry;
  }

  return {
    check(key, now = Date.now()) {
      const entry = stateFor(key, now);
      if (!entry || entry.failures < maxFailures) return { limited: false, retryAfterSeconds: 0 };
      return { limited: true, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
    },
    fail(key, now = Date.now()) {
      let entry = stateFor(key, now);
      if (!entry) {
        entry = { failures: 0, resetAt: now + windowMs };
        entries.set(key, entry);
      }
      entry.failures += 1;
      return entry.failures;
    },
    succeed(key) {
      entries.delete(key);
    },
    reset() {
      entries.clear();
    },
  };
}
