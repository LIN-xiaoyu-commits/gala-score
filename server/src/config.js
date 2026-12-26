import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { departments, programs } from './event.js';

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(SRC_DIR, '..', '..');

// Load the project-root .env when present. Real environment variables always
// win because dotenv does not overwrite existing values.
dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true });

function normalizeCorsOrigins(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      try {
        return new URL(item).origin;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function normalizePublicUrl(value) {
  if (!value) return null;
  const trimmed = String(value).trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Build runtime config from an environment-like object. Passing an explicit
 * object keeps tests independent of the developer's local .env file.
 */
export function loadConfig(env = process.env) {
  const adminPassword = String(env.ADMIN_PASSWORD || '').trim();
  if (!adminPassword) {
    throw new Error(
      'ADMIN_PASSWORD is missing. Copy .env.example to .env and set a strong host password before starting the server.',
    );
  }

  const databasePathInput = String(env.DATABASE_PATH || '').trim();
  const databasePath =
    databasePathInput === ':memory:'
      ? ':memory:'
      : databasePathInput
        ? path.resolve(ROOT_DIR, databasePathInput)
        : path.join(ROOT_DIR, 'data', 'gala.db');

  const port = Number.parseInt(env.PORT || '8787', 10);

  return {
    rootDir: ROOT_DIR,
    env: env.NODE_ENV || 'development',
    port: Number.isFinite(port) && port > 0 ? port : 8787,
    host: env.HOST || '0.0.0.0',
    adminPassword,
    adminTokenTtlMs: 12 * 60 * 60 * 1000,
    loginMaxFailures: 8,
    loginWindowMs: 10 * 60 * 1000,
    cookieName: 'gala_voter',
    cookieMaxAgeMs: 180 * 24 * 60 * 60 * 1000,
    databasePath,
    publicUrl: normalizePublicUrl(env.PUBLIC_URL),
    corsOrigins: normalizeCorsOrigins(env.CORS_ORIGIN),
    clientDist: env.CLIENT_DIST
      ? path.resolve(ROOT_DIR, env.CLIENT_DIST)
      : path.join(ROOT_DIR, 'client', 'dist'),
    event: {
      name: String(env.EVENT_NAME || '').trim() || '2027 元旦晚会',
      year: String(env.EVENT_YEAR || '').trim() || '2027',
    },
    scoreMax: 10,
    departments,
    programs,
  };
}
