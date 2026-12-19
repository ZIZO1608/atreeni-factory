import initSqlJs from 'sql.js/dist/sql-asm.js';
import { createCore } from '../core/engine.js'; import { seedDemo } from '../core/demo-data.js';
// The same engine as the server, on a database that lives only in this page.
export async function boot() {
  const SQL = await initSqlJs(), raw = new SQL.Database(); raw.run('PRAGMA foreign_keys=ON'); let depth = 0;
  const all = (sql, a) => { const s = raw.prepare(sql); try { s.bind(a); const o = []; while (s.step()) o.push(s.getAsObject()); return o; } finally { s.free(); } };
  const db = { exec: (s) => raw.exec(s), prepare: (sql) => ({ all: (...a) => all(sql, a), get: (...a) => all(sql, a)[0], run: (...a) => { raw.run(sql, a); const changes = raw.getRowsModified(); return { changes, lastInsertRowid: all('SELECT last_insert_rowid() i', [])[0].i }; } }),
    transaction: (fn) => (...a) => { if (depth) return fn(...a); raw.run('BEGIN'); depth++; try { const r = fn(...a); raw.run('COMMIT'); return r; } catch (e) { raw.run('ROLLBACK'); throw e; } finally { depth--; } } };
  const clock = () => { const n = new Date(), p = (x) => String(x).padStart(2, '0'); return { date: `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`, hour: Math.max(9, n.getHours()), iso: new Date(n - n.getTimezoneOffset() * 6e4).toISOString() }; };
  const core = createCore(db, clock); seedDemo(core, clock().date); core.runNotices();
  window.__local = async (m, path, body) => { const u = new URL(path, 'http://x'); return JSON.parse(JSON.stringify(core.handle(m, u.pathname, Object.fromEntries(u.searchParams), JSON.parse(JSON.stringify(body || {}))))); };
}
