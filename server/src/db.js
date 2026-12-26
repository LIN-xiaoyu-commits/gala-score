import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    program_id TEXT NOT NULL,
    department_id TEXT NOT NULL,
    rating INTEGER NOT NULL,
    counted INTEGER NOT NULL CHECK (counted IN (0, 1)),
    voter_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (voter_id, program_id)
  );

  CREATE INDEX IF NOT EXISTS idx_votes_program ON votes (program_id);
  CREATE INDEX IF NOT EXISTS idx_votes_created ON votes (created_at);

  CREATE TABLE IF NOT EXISTS program_status (
    program_id TEXT PRIMARY KEY,
    status TEXT NOT NULL CHECK (status IN ('upcoming', 'open', 'closed')),
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

export function openDatabase(filename, { programs }) {
  if (filename !== ':memory:') {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  }

  const db = new Database(filename);
  db.pragma('busy_timeout = 5000');
  if (filename !== ':memory:') {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
  }
  db.exec(SCHEMA);

  const now = new Date().toISOString();
  const insertStatus = db.prepare(
    `INSERT OR IGNORE INTO program_status (program_id, status, updated_at) VALUES (?, 'upcoming', ?)`,
  );
  const insertSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
  const seed = db.transaction(() => {
    for (const program of programs) insertStatus.run(program.id, now);
    insertSetting.run('current_program_id', '');
    insertSetting.run('results_revealed', '0');
  });
  seed();

  return db;
}

export function getSetting(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

export function setSetting(db, key, value) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, String(value));
}

export function getProgramStatuses(db, programs) {
  const rows = db.prepare('SELECT program_id, status FROM program_status').all();
  const byId = new Map(rows.map((row) => [row.program_id, row.status]));
  const statuses = {};
  for (const program of programs) {
    const status = byId.get(program.id);
    statuses[program.id] = status === 'open' || status === 'closed' ? status : 'upcoming';
  }
  return statuses;
}

export function setProgramStatus(db, programId, status, now = new Date().toISOString()) {
  db.prepare(
    `INSERT INTO program_status (program_id, status, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(program_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
  ).run(programId, status, now);
}

export function getVotes(db) {
  return db
    .prepare(
      `SELECT id, program_id, department_id, rating, counted, voter_id, created_at
       FROM votes ORDER BY created_at ASC, id ASC`,
    )
    .all();
}

export function getVotesForVoter(db, voterId) {
  return db
    .prepare(
      `SELECT id, program_id, department_id, rating, counted, voter_id, created_at
       FROM votes WHERE voter_id = ? ORDER BY created_at ASC, id ASC`,
    )
    .all(voterId);
}

export function getVoteForVoter(db, voterId, programId) {
  return db
    .prepare(
      `SELECT program_id, department_id, rating, counted, created_at
       FROM votes WHERE voter_id = ? AND program_id = ?`,
    )
    .get(voterId, programId);
}

export function getVoterCountForProgram(db, programId) {
  return db.prepare('SELECT COUNT(*) AS count FROM votes WHERE program_id = ?').get(programId).count;
}

/**
 * Reset every piece of mutable event state. Keeps the programme definition and
 * the voter cookie untouched.
 */
export function resetEvent(db, { programs }) {
  const now = new Date().toISOString();
  const reset = db.transaction(() => {
    db.prepare('DELETE FROM votes').run();
    try {
      db.prepare(`DELETE FROM sqlite_sequence WHERE name = 'votes'`).run();
    } catch {
      // sqlite_sequence only exists after an AUTOINCREMENT insert; ignore.
    }
    for (const program of programs) setProgramStatus(db, program.id, 'upcoming', now);
    setSetting(db, 'current_program_id', '');
    setSetting(db, 'results_revealed', '0');
  });
  reset();
}
