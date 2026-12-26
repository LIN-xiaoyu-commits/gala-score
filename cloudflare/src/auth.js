/**
 * Web Crypto equivalents of the Node host-auth helpers. The token format is
 * compatible with server/src/auth.js, so the same admin password and token
 * semantics apply on both runtimes.
 */

const encoder = new TextEncoder();
const TOKEN_DOMAIN = 'gala-admin-v1';

function bytesToBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value) {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(String(value))));
}

function timingSafeEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

export async function checkPassword(input, expected) {
  return timingSafeEqual(await sha256(input), await sha256(expected));
}

async function hmacSign(payload, password) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`${TOKEN_DOMAIN}.${payload}`));
  return bytesToBase64Url(new Uint8Array(signature));
}

export async function createAdminToken(password, ttlMs, now = Date.now()) {
  const expiresAt = now + ttlMs;
  const payload = bytesToBase64Url(encoder.encode(JSON.stringify({ exp: expiresAt })));
  return { token: `${payload}.${await hmacSign(payload, password)}`, expiresAt };
}

export async function verifyAdminToken(token, password, now = Date.now()) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!payload || !signature) return false;
  const expected = await hmacSign(payload, password);
  const left = encoder.encode(expected);
  const right = encoder.encode(signature);
  if (!timingSafeEqual(left, right)) return false;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload)));
    return Number.isFinite(parsed.exp) && parsed.exp > now;
  } catch {
    return false;
  }
}

/** In-memory brute-force guard. Resets if the DO instance is evicted. */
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
  };
}
