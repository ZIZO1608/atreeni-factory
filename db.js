// Node's built-in SQLite: nothing to compile when the app is deployed.
import { DatabaseSync, backup } from 'node:sqlite';
export function openDb(file) {
  const raw = new DatabaseSync(file); let depth = 0;
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000');
  return { exec: (s) => raw.exec(s), prepare: (s) => raw.prepare(s), close: () => raw.close(), backup: (to) => backup(raw, to),
    transaction: (fn) => (...a) => { if (depth) return fn(...a); raw.exec('BEGIN IMMEDIATE'); depth++; try { const r = fn(...a); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } finally { depth--; } } };
}
