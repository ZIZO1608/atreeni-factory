// Money is stored as INTEGER: whole Syrian pounds, or US cents. A dollar unit price is kept in 1/10000 of a dollar.
// `rate` is the day's price of one dollar in pounds, frozen on each record. Records can be corrected by the owner; they are never deleted, and every correction is written to `audit`.
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, phone TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  opening_balance INTEGER NOT NULL DEFAULT 0 CHECK (opening_balance >= 0), opening_date TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS work_types (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0), is_active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS counters (doc TEXT NOT NULL, year INTEGER NOT NULL, next INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (doc, year));
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY, client_key TEXT UNIQUE, number TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id),
  issue_date TEXT NOT NULL, due_date TEXT NOT NULL, currency TEXT NOT NULL DEFAULT 'SYP' CHECK (currency IN ('SYP','USD')), rate REAL CHECK (rate > 0), subtotal INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total INTEGER NOT NULL CHECK (total > 0), notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','void')),
  void_reason TEXT, voided_at TEXT, created_at TEXT NOT NULL, CHECK (currency = 'SYP' OR rate IS NOT NULL));
CREATE INDEX IF NOT EXISTS invoices_cust ON invoices (customer_id, issue_date);
CREATE TABLE IF NOT EXISTS invoice_lines (
  id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoices(id), description TEXT NOT NULL,
  qty REAL NOT NULL CHECK (qty > 0), unit_price INTEGER NOT NULL CHECK (unit_price >= 0), total INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS lines_inv ON invoice_lines (invoice_id);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY, client_key TEXT UNIQUE, number TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id),
  invoice_id INTEGER REFERENCES invoices(id), currency TEXT NOT NULL DEFAULT 'SYP' CHECK (currency IN ('SYP','USD')), rate REAL CHECK (rate > 0), amount INTEGER NOT NULL CHECK (amount > 0), paid_on TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')), void_reason TEXT, voided_at TEXT, created_at TEXT NOT NULL, CHECK (currency = 'SYP' OR rate IS NOT NULL));
CREATE INDEX IF NOT EXISTS payments_cust ON payments (customer_id, paid_on);
CREATE TABLE IF NOT EXISTS workers (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, hourly_rate INTEGER NOT NULL CHECK (hourly_rate >= 0), is_active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS attendance (worker_id INTEGER NOT NULL REFERENCES workers(id), day TEXT NOT NULL, hours REAL NOT NULL CHECK (hours > 0 AND hours <= 24), rate INTEGER NOT NULL, PRIMARY KEY (worker_id, day));
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY, client_key TEXT UNIQUE, spent_on TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'SYP' CHECK (currency IN ('SYP','USD')), rate REAL CHECK (rate > 0), amount INTEGER NOT NULL CHECK (amount > 0), worker_id INTEGER REFERENCES workers(id),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')), void_reason TEXT, voided_at TEXT, created_at TEXT NOT NULL, CHECK (currency = 'SYP' OR rate IS NOT NULL));
CREATE INDEX IF NOT EXISTS expenses_day ON expenses (spent_on);
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY, client_key TEXT UNIQUE, name TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 1 CHECK (qty > 0), bought_on TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('SYP','USD')), rate REAL, value INTEGER NOT NULL CHECK (value >= 0), state INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '',
  expense_id INTEGER UNIQUE REFERENCES expenses(id), removed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('plain','material','wages','asset','draw')), is_active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS materials (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, unit TEXT NOT NULL DEFAULT 'قطعة', low REAL NOT NULL DEFAULT 0 CHECK (low >= 0), is_active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS material_moves (
  id INTEGER PRIMARY KEY, client_key TEXT UNIQUE, material_id INTEGER NOT NULL REFERENCES materials(id), day TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('buy','use','count')),
  qty REAL NOT NULL CHECK (qty >= 0), note TEXT NOT NULL DEFAULT '', expense_id INTEGER UNIQUE REFERENCES expenses(id), created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS moves_mat ON material_moves (material_id, day);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, client_key TEXT UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), title TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0),
  due_date TEXT NOT NULL, stage INTEGER NOT NULL DEFAULT 0 CHECK (stage BETWEEN 0 AND 4), notes TEXT NOT NULL DEFAULT '',
  invoice_id INTEGER REFERENCES invoices(id), cancelled INTEGER NOT NULL DEFAULT 0, stage_at TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rates (id INTEGER PRIMARY KEY, day TEXT NOT NULL, rate REAL NOT NULL CHECK (rate > 0), source TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS exchanges (
  id INTEGER PRIMARY KEY, client_key TEXT UNIQUE, day TEXT NOT NULL, direction TEXT NOT NULL CHECK (direction IN ('sell','buy')), usd INTEGER NOT NULL CHECK (usd > 0), syp INTEGER NOT NULL CHECK (syp > 0),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')), void_reason TEXT, voided_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cost_sheets (id INTEGER PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, sub TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS inv_nodel BEFORE DELETE ON invoices BEGIN SELECT RAISE(ABORT, 'invoice is locked'); END;
CREATE TRIGGER IF NOT EXISTS pay_nodel BEFORE DELETE ON payments BEGIN SELECT RAISE(ABORT, 'payment is locked'); END;
CREATE TRIGGER IF NOT EXISTS fx_nodel BEFORE DELETE ON exchanges BEGIN SELECT RAISE(ABORT, 'exchange is locked'); END;
CREATE TRIGGER IF NOT EXISTS exp_nodel BEFORE DELETE ON expenses BEGIN SELECT RAISE(ABORT, 'expense is locked'); END;
`;

// columns and rules that changed after the first versions: applied to an existing database when the app starts
export const COLUMNS = [['invoices', 'edited_at', 'TEXT'], ['payments', 'edited_at', 'TEXT'], ['expenses', 'edited_at', 'TEXT'], ['expenses', 'supplier', "TEXT NOT NULL DEFAULT ''"]];
export const DROPPED = ['inv_frozen', 'inv_unvoid', 'pay_frozen', 'exp_frozen', 'fx_frozen'];
export const START_CATEGORIES = [['قماش', 'material'], ['خيطان', 'material'], ['مواد تانية', 'material'], ['أجور', 'wages'], ['تفصيل وشغل خارجي', 'plain'], ['أمبير وكهربا', 'plain'], ['أصول', 'asset'], ['سحب شخصي', 'draw'], ['مصاريف تانية', 'plain']];
