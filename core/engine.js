import { SCHEMA, COLUMNS, DROPPED, START_CATEGORIES } from './schema.js';

export class AppError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
export const ASSET_STATES = ['شغّال', 'بالتصليح', 'طلع من الخدمة'];
const DEFAULTS = { shop_name: 'Atreeni Factory', owner: 'جوزيف عتريني', phone: '0999452687', address: 'حلب', invoice_footer: 'شكراً لتعاملكم معنا', opening_cash: '0', opening_cash_usd: '0', rate_mode: 'auto', stages: 'جديدة|قص|خياطة|أمبلاج|تسلّمت', notify_hour: '9', notify_off: '',
  reminder_text: 'مرحبا {الاسم}، معك {الورشة}. تذكير لطيف إنه باقي على حسابك {المبلغ}. بأي وقت بيناسبك تمر تسكّرها؟ شكراً إلك.' };

export const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const diffDays = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const dow = (d) => new Date(d + 'T12:00:00Z').getUTCDay();                       // 0 Sunday … 4 Thursday, 6 Saturday
export const weekStart = (d) => addDays(d, -((dow(d) + 1) % 7));                  // the workshop's week starts on Saturday
export const monthEnd = (d) => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m, 0, 12)).toISOString().slice(0, 10); };
const dayWord = (k) => (k === 1 ? 'يوم' : k === 2 ? 'يومين' : k <= 10 ? `${k} أيام` : `${k} يوم`);
const money = (n) => Math.round(n).toLocaleString('en-US');
export const fmt = (a, cur) => (cur === 'USD' ? `${(a / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} $` : `${money(a)} ل.س`);
const unit = (p, cur) => (cur === 'USD' ? (p / 1e4).toLocaleString('en-US', { maximumFractionDigits: 4 }) : money(p));
const toSyp = (a, cur, rate) => (cur === 'USD' ? Math.round((a / 100) * rate) : a);
const both = () => ({ SYP: 0, USD: 0 });
const EQ = (col, t = '') => `CASE WHEN ${t}currency='USD' THEN CAST(ROUND(${t}${col} * ${t}rate / 100.0) AS INTEGER) ELSE ${t}${col} END`;   // pounds at the record's own rate

/** clock() → { date:'YYYY-MM-DD', hour, iso } in the workshop's own time zone */
export function createCore(db, clock) {
  db.exec(SCHEMA);
  for (const [t, c, type] of COLUMNS) if (!db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name='${c}'`).get()) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${type}`);
  for (const t of DROPPED) db.exec(`DROP TRIGGER IF EXISTS ${t}`);
  if (!db.prepare('SELECT 1 FROM categories').get()) for (const [n, k] of START_CATEGORIES) db.prepare('INSERT INTO categories (name, kind) VALUES (?,?)').run(n, k);
  const q = (s) => db.prepare(s);
  const tx = (fn) => db.transaction(fn)();
  const today = () => clock().date, stamp = () => clock().iso;
  const audit = (action, detail) => q('INSERT INTO audit (at, action, detail) VALUES (?,?,?)').run(stamp(), action, JSON.stringify(detail));

  // the change log keeps, in plain words, what each record was before a correction
  const changes = (list) => list.filter(([, a, b]) => String(a ?? '') !== String(b ?? '')).map(([l, a, b]) => [l, String(a ?? ''), String(b ?? '')]);
  const kindName = (k) => q('SELECT name FROM categories WHERE kind=? ORDER BY id LIMIT 1').get(k).name;
  const stages = () => settings().stages.split('|');

  // ---------- input checks
  const text = (v, label, { req = false, max = 200 } = {}) => {
    const s = String(v ?? '').replace(/\s+/g, ' ').trim();
    if (req && !s) throw new AppError(`اكتب ${label}`);
    if (s.length > max) throw new AppError(`${label} طويل كتير`);
    return s;
  };
  const amount = (v, label, { zero = false, cur = 'SYP', scale = cur === 'USD' ? 100 : 1 } = {}) => {
    const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,\s]/g, '') || NaN);
    if (!Number.isFinite(n) || n < 0 || (!zero && n === 0)) throw new AppError(`${label} لازم يكون رقم${zero ? '' : ' أكبر من صفر'}`);
    if (n > 1e13) throw new AppError(`${label} كبير كتير، تأكد من الرقم`);
    const m = Math.round(n * scale + Number.EPSILON * n * scale); if (!zero && m === 0) throw new AppError(`${label} صغير كتير`);
    return m;
  };
  const currency = (v) => { const c = v || 'SYP'; if (c !== 'SYP' && c !== 'USD') throw new AppError('العملة مو مظبوطة'); return c; };
  const day = (v, label) => {
    const s = String(v ?? '');
    const ok = /^20\d\d-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
    if (!ok) throw new AppError(`${label} مو مظبوط`);
    return s;
  };
  const past = (v, label) => { const d = day(v || today(), label); if (d > today()) throw new AppError(`${label} لسه ما إجا`); return d; };
  const row = (table, id, label) => { const r = q(`SELECT * FROM ${table} WHERE id = ?`).get(Number(id) || 0); if (!r) throw new AppError(`${label} مو موجود`, 404); return r; };
  const unique = (fn, msg) => { try { return fn(); } catch (e) { if (/UNIQUE/.test(e.message)) throw new AppError(msg); throw e; } };
  const key = (b) => { const k = text(b.client_key, 'المفتاح', { max: 80 }); return k || null; };
  const again = (table, k) => k && q(`SELECT id FROM ${table} WHERE client_key = ?`).get(k);

  const nextNumber = (doc, prefix, date) => {
    const y = Number(date.slice(0, 4));
    q('INSERT OR IGNORE INTO counters (doc, year) VALUES (?,?)').run(doc, y);
    const n = q('SELECT next FROM counters WHERE doc = ? AND year = ?').get(doc, y).next;
    q('UPDATE counters SET next = next + 1 WHERE doc = ? AND year = ?').run(doc, y);
    return `${prefix}-${y}-${String(n).padStart(4, '0')}`;
  };

  // ---------- dollar rate: every record keeps the rate of its own day, so a new rate never changes old accounts
  const lastRate = () => q('SELECT * FROM rates ORDER BY id DESC LIMIT 1').get() || null;
  const rateNow = () => lastRate()?.rate ?? null;
  const rateOn = (d) => (q('SELECT rate FROM rates WHERE day <= ? ORDER BY day DESC, id DESC LIMIT 1').get(d) || q('SELECT rate FROM rates ORDER BY day, id LIMIT 1').get())?.rate ?? null;
  const eq = (b) => b.SYP + (b.USD ? toSyp(b.USD, 'USD', rateNow()) : 0);
  const rateFor = (v, cur, d) => {
    const given = v === undefined || v === null || v === '' || Number(v) === 0 ? null : Number(String(v).replace(/[,\s]/g, ''));
    if (given !== null && !(given > 0 && given < 1e9)) throw new AppError('سعر الدولار مو مظبوط');
    const r = given ?? rateOn(d); if (cur === 'USD' && !r) throw new AppError('حط سعر الدولار أول'); return r;
  };
  const putRate = (rate, source) => { const l = lastRate(); if (!l || l.rate !== rate || l.day !== today() || l.source !== source) q('INSERT INTO rates (day, rate, source, at) VALUES (?,?,?,?)').run(today(), rate, source, stamp()); q("INSERT INTO settings (key, value) VALUES ('rate_checked', ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").run(stamp()); };
  const rateInfo = () => { const l = lastRate(); return { rate: l?.rate ?? null, source: l?.source ?? null, at: q("SELECT value FROM settings WHERE key='rate_checked'").get()?.value ?? null, mode: settings().rate_mode }; };
  const notice = (k, kind, title, body, url) => (q('INSERT OR IGNORE INTO notifications (key, kind, title, body, url, created_at) VALUES (?,?,?,?,?,?)').run(k, kind, title, body, url, stamp()).changes ? [{ kind, title, body, url }] : []);
  /** A rate from the price service. A jump over 25% is held back for the owner to confirm, since it is usually a wrong unit or a broken answer. */
  function receiveRate(v) {
    const rate = Number(v); if (!(rate > 0 && rate < 1e9)) throw new AppError('السعر اللي وصل مو رقم');
    if (settings().rate_mode !== 'auto') return { applied: false, reason: 'manual', notices: [] };
    const l = rateNow();
    if (l && Math.abs(rate / l - 1) > 0.25) return { applied: false, reason: 'jump', last: l, notices: notice(`rate:${today()}`, 'rate', 'سعر الدولار تغيّر كتير', `وصل سعر ${rate.toLocaleString('en-US')} والمسجل ${l.toLocaleString('en-US')}. ما غيّرناه، تأكد وعدّله بإيدك إذا صح`, '#/rate') };
    putRate(rate, 'auto'); return { applied: true, notices: [] };
  }
  const rateStale = () => { const i = rateInfo(); if (i.mode !== 'auto' || (i.at && Date.parse(stamp()) - Date.parse(i.at) < 864e5)) return []; return notice(`stale:${today()}`, 'rate', 'سعر الدولار ما تحدّث', 'صار له أكتر من يوم. عم نستعمل آخر سعر، وفيك تكتبه بإيدك', '#/rate'); };

  // ---------- settings
  const settings = () => ({ ...DEFAULTS, ...Object.fromEntries(q("SELECT key, value FROM settings").all().filter((r) => r.key in DEFAULTS).map((r) => [r.key, r.value])) });

  // ---------- accounts: the single place that decides who owes what, in each currency
  // A payment tied to an invoice settles it first. The rest settles the oldest due debt: same currency, then the other one at the payment's own rate.
  function accounts(customerId) {
    const w = customerId ? ' AND customer_id = ?' : '', a = customerId ? [customerId] : [];
    const custs = customerId ? [row('customers', customerId, 'الزبون')] : q('SELECT * FROM customers ORDER BY name').all();
    const inv = q(`SELECT * FROM invoices WHERE status = 'issued'${w} ORDER BY due_date, id`).all(...a);
    const pay = q(`SELECT * FROM payments WHERE status = 'posted'${w} ORDER BY paid_on, id`).all(...a);
    const by = new Map(custs.map((c) => [c.id, { customer: { ...c }, invoices: [], payments: [] }]));
    for (const i of inv) by.get(i.customer_id).invoices.push({ ...i, paid: 0, open: i.total });
    for (const p of pay) by.get(p.customer_id).payments.push({ ...p, left: p.amount, uses: [] });
    const t = today();
    const settle = (p, x) => {
      if (p.left <= 0 || x.open <= 0) return;
      let use, taken;
      if (p.currency === x.currency) use = taken = Math.min(p.left, x.open);
      else {
        const rate = p.rate || rateOn(p.paid_on); if (!rate) return;
        const to = (v) => (p.currency === 'USD' ? Math.round((v / 100) * rate) : Math.round((v / rate) * 100)), back = (v) => (x.currency === 'USD' ? Math.round((v / 100) * rate) : Math.round((v / rate) * 100));
        const cost = back(x.open);
        if (p.left >= cost) { use = x.open; taken = cost; } else { use = Math.min(x.open, to(p.left)); taken = p.left; if (!use) return; }
      }
      x.open -= use; x.paid += use; p.left -= taken; p.uses.push({ currency: x.currency, amount: use, taken });
    };
    for (const acc of by.values()) {
      const opening = { currency: 'SYP', open: acc.customer.opening_balance, paid: 0 }, idx = new Map(acc.invoices.map((i) => [i.id, i])), debts = [opening, ...acc.invoices];
      for (const p of acc.payments) {                                                     // in date order, so a later payment never re-values an earlier one
        if (p.invoice_id && idx.has(p.invoice_id)) settle(p, idx.get(p.invoice_id));
        for (const same of [true, false]) for (const x of debts) if ((x.currency === p.currency) === same) settle(p, x);
      }
      acc.opening_open = opening.open; acc.invoiced = both(); acc.balances = both(); acc.overdues = both();
      acc.invoiced.SYP += acc.customer.opening_balance; acc.balances.SYP += opening.open;
      for (const i of acc.invoices) {
        i.days_late = i.open > 0 ? Math.max(0, diffDays(i.due_date, t)) : 0;
        i.state = i.open === 0 ? 'paid' : i.days_late > 0 ? 'overdue' : i.paid > 0 ? 'partial' : 'unpaid';
        acc.invoiced[i.currency] += i.total; acc.balances[i.currency] += i.open; if (i.state === 'overdue') acc.overdues[i.currency] += i.open;
      }
      for (const p of acc.payments) acc.balances[p.currency] -= p.left;                  // negative = the customer paid in advance
      acc.received = { SYP: acc.invoiced.SYP - acc.balances.SYP, USD: acc.invoiced.USD - acc.balances.USD };
      acc.balance = eq(acc.balances); acc.overdue = eq(acc.overdues);                    // pounds at today's rate, for sorting and totals
      acc.days_late = Math.max(0, ...acc.invoices.map((i) => i.days_late));
    }
    return by;
  }
  const brief = (acc) => ({ id: acc.customer.id, name: acc.customer.name, phone: acc.customer.phone, balance: acc.balance, balances: acc.balances, overdue: acc.overdue, overdues: acc.overdues, days_late: acc.days_late, invoices: acc.invoices.length });

  const invoiceState = (i, accs) => {
    if (i.status === 'void') return { ...i, paid: 0, open: 0, state: 'void', days_late: 0 };
    return (accs || accounts(i.customer_id)).get(i.customer_id).invoices.find((x) => x.id === i.id);
  };

  // what is in the box: pounds and dollars are counted apart, as they are in real life
  function cash() {
    const st = settings(), c = { SYP: Number(st.opening_cash), USD: Number(st.opening_cash_usd) };
    for (const r of q("SELECT currency, SUM(amount) s FROM payments WHERE status='posted' GROUP BY currency").all()) c[r.currency] += r.s;
    for (const r of q("SELECT currency, SUM(amount) s FROM expenses WHERE status='posted' GROUP BY currency").all()) c[r.currency] -= r.s;
    for (const r of q("SELECT direction, SUM(usd) u, SUM(syp) s FROM exchanges WHERE status='posted' GROUP BY direction").all()) { const k = r.direction === 'sell' ? 1 : -1; c.SYP += k * r.s; c.USD -= k * r.u; }
    return c;
  }
  const cashInfo = () => { const c = cash(); return { cash: c, cash_eq: eq(c) }; };

  // ---------- customers
  const saveCustomer = (b, id) => tx(() => {
    const v = [text(b.name, 'اسم الزبون', { req: true, max: 80 }), text(b.phone, 'الموبايل', { max: 30 }), text(b.notes, 'الملاحظات', { max: 500 }), amount(b.opening_balance || 0, 'الرصيد السابق', { zero: true })];
    const dup = 'هالزبون موجود من قبل، اختاره من القائمة';
    if (id) {
      const o = row('customers', id, 'الزبون'); unique(() => q('UPDATE customers SET name=?, phone=?, notes=?, opening_balance=? WHERE id=?').run(...v, o.id), dup);
      audit('customer.update', { id: o.id, ref: v[0], changes: changes([['الاسم', o.name, v[0]], ['الموبايل', o.phone, v[1]], ['الملاحظات', o.notes, v[2]], ['الرصيد السابق', fmt(o.opening_balance), fmt(v[3])]]) }); return row('customers', o.id, 'الزبون');
    }
    const r = unique(() => q('INSERT INTO customers (name, phone, notes, opening_balance, opening_date, created_at) VALUES (?,?,?,?,?,?)').run(...v, today(), stamp()), dup);
    return row('customers', r.lastInsertRowid, 'الزبون');
  });
  const dropCustomer = (id) => tx(() => {
    const c = row('customers', id, 'الزبون'); for (const t of ['invoices', 'payments', 'orders']) if (q(`SELECT 1 FROM ${t} WHERE customer_id=?`).get(c.id)) throw new AppError('هالزبون عليه حركة مسجلة، ما بينحذف. فيك تعدّل اسمه');
    q('DELETE FROM customers WHERE id=?').run(c.id); audit('customer.remove', { id: c.id, ref: c.name }); return { ok: true };
  });

  function statement(id, from, to) {
    const acc = accounts(Number(id)).get(Number(id)), sections = [];
    for (const cur of ['SYP', 'USD']) {
      const items = [
        ...(cur === 'SYP' && acc.customer.opening_balance ? [{ date: acc.customer.opening_date || acc.customer.created_at.slice(0, 10), kind: 'opening', ref: '', text: 'رصيد سابق', debit: acc.customer.opening_balance, credit: 0, o: 0, id: 0 }] : []),
        ...acc.invoices.filter((i) => i.currency === cur).map((i) => ({ date: i.issue_date, kind: 'invoice', ref: i.number, id: i.id, text: q('SELECT description, qty, unit_price FROM invoice_lines WHERE invoice_id=? ORDER BY id').all(i.id).map((l) => `${l.description} ${l.qty}×${unit(l.unit_price, cur)}`).join('، '), debit: i.total, credit: 0, o: 1 })),
        ...acc.payments.map((p) => {
          const uses = p.uses.filter((u) => u.currency === cur), credit = uses.reduce((s, u) => s + u.amount, 0) + (p.currency === cur ? p.left : 0), taken = uses.reduce((s, u) => s + u.taken, 0);
          return { date: p.paid_on, kind: 'payment', ref: p.number, id: p.id, text: (p.notes ? `دفعة: ${p.notes}` : 'دفعة') + (p.currency !== cur ? ` (${fmt(taken, p.currency)} على سعر ${Number(p.rate).toLocaleString('en-US')})` : ''), debit: 0, credit, o: 2 };
        }).filter((x) => x.credit > 0),
      ].sort((a, b) => a.date.localeCompare(b.date) || a.o - b.o || a.id - b.id);
      if (!items.length) continue;
      let bal = 0, before = 0; const rows = [];
      for (const it of items) {
        if (to && it.date > to) continue;
        bal += it.debit - it.credit;
        if (from && it.date < from) { before = bal; continue; }
        rows.push({ ...it, balance: bal });
      }
      sections.push({ currency: cur, before, rows, balance: bal });
    }
    if (!sections.length) sections.push({ currency: 'SYP', before: 0, rows: [], balance: 0 });
    return { customer: acc.customer, from: from || null, to: to || today(), sections };
  }

  // ---------- invoices
  function readInvoice(b) {
    const c = row('customers', b.customer_id, 'الزبون');
    const issue = past(b.issue_date, 'تاريخ الفاتورة'), due = day(b.due_date, 'تاريخ الاستحقاق');
    if (due < issue) throw new AppError('تاريخ الاستحقاق قبل تاريخ الفاتورة');
    if (!Array.isArray(b.lines) || !b.lines.length) throw new AppError('ضيف سطر شغل واحد عالأقل');
    if (b.lines.length > 60) throw new AppError('الفاتورة فيها سطور كتير، قسمها');
    const cur = currency(b.currency), rate = rateFor(b.rate, cur, issue);
    const lines = b.lines.map((l) => {
      const qty = Number(String(l.qty ?? '').replace(/[,\s]/g, '')); if (!(qty > 0 && qty < 1e7)) throw new AppError('العدد لازم يكون أكبر من صفر');
      const price = amount(l.unit_price, 'السعر', { zero: true, scale: cur === 'USD' ? 1e4 : 1 });
      return { d: text(l.description, 'نوع الشغل', { req: true, max: 120 }), qty, price, total: Math.round(cur === 'USD' ? (qty * price) / 100 : qty * price) };
    });
    const sub = lines.reduce((s, l) => s + l.total, 0), disc = amount(b.discount || 0, 'الخصم', { zero: true, cur });
    if (sub - disc <= 0) throw new AppError('مجموع الفاتورة لازم يكون أكبر من صفر');
    return { c, issue, due, cur, rate, lines, sub, disc, total: sub - disc, notes: text(b.notes, 'الملاحظات', { max: 500 }) };
  }
  function writeLines(id, v) {
    q('DELETE FROM invoice_lines WHERE invoice_id=?').run(id);
    for (const l of v.lines) {
      q('INSERT INTO invoice_lines (invoice_id, description, qty, unit_price, total) VALUES (?,?,?,?,?)').run(id, l.d, l.qty, l.price, l.total);
      q('INSERT OR IGNORE INTO work_types (name, price) VALUES (?,?)').run(l.d, v.cur === 'USD' ? Math.round((l.price / 1e4) * v.rate) : l.price);
    }
  }
  const createInvoice = (b) => tx(() => {
    const k = key(b), seen = again('invoices', k); if (seen) return getInvoice(seen.id);
    const v = readInvoice(b), ord = b.order_id ? row('orders', b.order_id, 'الطلبية') : null;
    if (ord && ord.customer_id !== v.c.id) throw new AppError('الطلبية لزبون تاني');
    if (ord && ord.invoice_id && row('invoices', ord.invoice_id, 'الفاتورة').status === 'issued') throw new AppError('هالطلبية معمول لها فاتورة من قبل');
    const number = nextNumber('invoice', 'INV', v.issue);
    const id = Number(q('INSERT INTO invoices (client_key, number, customer_id, issue_date, due_date, currency, rate, subtotal, discount, total, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(k, number, v.c.id, v.issue, v.due, v.cur, v.rate, v.sub, v.disc, v.total, v.notes, stamp()).lastInsertRowid);
    writeLines(id, v);
    if (ord) q('UPDATE orders SET invoice_id=? WHERE id=?').run(id, ord.id);
    const paid = amount(b.paid_now || 0, 'المدفوع', { zero: true, cur: v.cur });
    if (paid > v.total) throw new AppError('المدفوع أكبر من مجموع الفاتورة');
    if (paid) insertPayment({ customer_id: v.c.id, invoice_id: id, amount: v.cur === 'USD' ? paid / 100 : paid, currency: v.cur, rate: v.rate, paid_on: v.issue, notes: '' }, null);
    audit('invoice.create', { id, ref: `${number} ${v.c.name}`, what: fmt(v.total, v.cur) });
    return getInvoice(id);
  });
  const lineText = (l, cur) => `${l.description} ${l.qty}×${unit(l.unit_price, cur)}`;
  const updateInvoice = (id, b) => tx(() => {
    const o = row('invoices', id, 'الفاتورة'); if (o.status === 'void') throw new AppError('الفاتورة ملغاة، رجّعها أول');
    const was = q('SELECT * FROM invoice_lines WHERE invoice_id=? ORDER BY id').all(o.id), v = readInvoice(b), oldName = row('customers', o.customer_id, 'الزبون').name;
    q('UPDATE invoices SET customer_id=?, issue_date=?, due_date=?, currency=?, rate=?, subtotal=?, discount=?, total=?, notes=?, edited_at=? WHERE id=?').run(v.c.id, v.issue, v.due, v.cur, v.rate, v.sub, v.disc, v.total, v.notes, stamp(), o.id);
    writeLines(o.id, v);
    if (v.c.id !== o.customer_id) { q('UPDATE payments SET customer_id=? WHERE invoice_id=?').run(v.c.id, o.id); q('UPDATE orders SET customer_id=? WHERE invoice_id=?').run(v.c.id, o.id); }   // its own payments follow it
    const now = q('SELECT * FROM invoice_lines WHERE invoice_id=? ORDER BY id').all(o.id);
    audit('invoice.update', { id: o.id, ref: `${o.number} ${v.c.name}`, changes: changes([['الزبون', oldName, v.c.name], ['التاريخ', o.issue_date, v.issue], ['الدفع قبل', o.due_date, v.due], ['الشغل', was.map((l) => lineText(l, o.currency)).join('، '), now.map((l) => lineText(l, v.cur)).join('، ')], ['الخصم', fmt(o.discount, o.currency), fmt(v.disc, v.cur)], ['المجموع', fmt(o.total, o.currency), fmt(v.total, v.cur)], ['سعر الدولار', v.cur === 'USD' || o.currency === 'USD' ? o.rate : '', v.cur === 'USD' || o.currency === 'USD' ? v.rate : ''], ['الملاحظات', o.notes, v.notes]]) });
    return getInvoice(o.id);
  });
  function getInvoice(id) {
    const i = row('invoices', id, 'الفاتورة'), accs = accounts(i.customer_id), s = invoiceState(i, accs);
    return { ...s, customer: row('customers', i.customer_id, 'الزبون'), customer_balances: accs.get(i.customer_id).balances, customer_balance: accs.get(i.customer_id).balance,
      lines: q('SELECT * FROM invoice_lines WHERE invoice_id=? ORDER BY id').all(i.id),
      payments: q("SELECT * FROM payments WHERE invoice_id=? AND status='posted' ORDER BY paid_on, id").all(i.id) };
  }
  const setDue = (id, b) => tx(() => {
    const i = row('invoices', id, 'الفاتورة'); if (i.status === 'void') throw new AppError('الفاتورة ملغاة');
    const d = day(b.due_date, 'تاريخ الاستحقاق'); if (d < i.issue_date) throw new AppError('تاريخ الاستحقاق قبل تاريخ الفاتورة');
    q('UPDATE invoices SET due_date=? WHERE id=?').run(d, i.id); audit('invoice.update', { id: i.id, ref: i.number, changes: changes([['الدفع قبل', i.due_date, d]]) }); return getInvoice(i.id);
  });
  const refOf = (t, r) => (t === 'invoices' ? `${r.number} ${row('customers', r.customer_id, 'الزبون').name}` : t === 'payments' ? `${r.number} ${row('customers', r.customer_id, 'الزبون').name}` : t === 'expenses' ? r.description : 'صرافة');
  const worth = (t, r) => (t === 'exchanges' ? `${fmt(r.usd, 'USD')}، ${fmt(r.syp)}` : fmt(r.total ?? r.amount, r.currency));
  const voidDoc = (table, id, b, label) => tx(() => {
    const r = row(table, id, label); if (r.status === 'void') throw new AppError(`${label} ملغاة من قبل`);
    const why = text(b.reason, 'سبب الإلغاء', { req: true });
    q(`UPDATE ${table} SET status='void', void_reason=?, voided_at=? WHERE id=?`).run(why, stamp(), r.id);
    if (table === 'expenses') { q('UPDATE assets SET removed=1 WHERE expense_id=?').run(r.id); q('DELETE FROM material_moves WHERE expense_id=?').run(r.id); }
    audit(`${table}.void`, { id: r.id, ref: refOf(table, r), what: `${worth(table, r)}. السبب: ${why}` }); return { ok: true };
  });
  const restoreDoc = (table, id, label) => tx(() => {
    const r = row(table, id, label); if (r.status !== 'void') throw new AppError(`${label} مو ملغاة`);
    q(`UPDATE ${table} SET status=?, void_reason=NULL, voided_at=NULL WHERE id=?`).run(table === 'invoices' ? 'issued' : 'posted', r.id);
    audit(`${table}.restore`, { id: r.id, ref: refOf(table, r), what: worth(table, r) }); return { ok: true };
  });

  // ---------- payments
  function readPayment(b) {
    const c = row('customers', b.customer_id, 'الزبون');
    let inv = null;
    if (b.invoice_id) { inv = row('invoices', b.invoice_id, 'الفاتورة'); if (inv.customer_id !== c.id) throw new AppError('الفاتورة لزبون تاني'); if (inv.status === 'void') throw new AppError('الفاتورة ملغاة'); }
    const on = past(b.paid_on, 'تاريخ الدفعة'), cur = currency(b.currency), rate = rateFor(b.rate, cur, on);
    if (inv && inv.currency !== cur && !rate) throw new AppError('حط سعر الدولار أول');
    return { c, inv, on, cur, rate, amount: amount(b.amount, 'المبلغ', { cur }), notes: text(b.notes, 'الملاحظات') };
  }
  function insertPayment(b, k) {
    const v = readPayment(b), number = nextNumber('payment', 'RCT', v.on);
    const id = Number(q('INSERT INTO payments (client_key, number, customer_id, invoice_id, currency, rate, amount, paid_on, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(k, number, v.c.id, v.inv ? v.inv.id : null, v.cur, v.rate, v.amount, v.on, v.notes, stamp()).lastInsertRowid);
    audit('payment.create', { id, ref: `${number} ${v.c.name}`, what: fmt(v.amount, v.cur) });
    return id;
  }
  const updatePayment = (id, b) => tx(() => {
    const o = row('payments', id, 'الدفعة'); if (o.status === 'void') throw new AppError('الدفعة ملغاة، رجّعها أول');
    const v = readPayment(b), inv = (i) => (i ? row('invoices', i, 'الفاتورة').number : 'على الحساب');
    q('UPDATE payments SET customer_id=?, invoice_id=?, currency=?, rate=?, amount=?, paid_on=?, notes=?, edited_at=? WHERE id=?').run(v.c.id, v.inv ? v.inv.id : null, v.cur, v.rate, v.amount, v.on, v.notes, stamp(), o.id);
    audit('payment.update', { id: o.id, ref: `${o.number} ${v.c.name}`, changes: changes([['الزبون', row('customers', o.customer_id, 'الزبون').name, v.c.name], ['عن', inv(o.invoice_id), inv(v.inv?.id)], ['المبلغ', fmt(o.amount, o.currency), fmt(v.amount, v.cur)], ['سعر الدولار', o.rate, v.rate], ['التاريخ', o.paid_on, v.on], ['الملاحظة', o.notes, v.notes]]) });
    return getPayment(o.id);
  });
  const getPayment = (id) => { const p = row('payments', id, 'الدفعة'); return { ...p, customer: row('customers', p.customer_id, 'الزبون'), invoice_number: p.invoice_id ? row('invoices', p.invoice_id, 'الفاتورة').number : null, customer_balances: accounts(p.customer_id).get(p.customer_id).balances }; };
  const createPayment = (b) => tx(() => { const k = key(b), s = again('payments', k); return getPayment(s ? s.id : insertPayment(b, k)); });

  // ---------- expenses and workers
  const categories = () => q('SELECT * FROM categories WHERE is_active=1 ORDER BY id').all();
  function readExpense(b, old) {
    const w = b.worker_id ? row('workers', b.worker_id, 'العامل') : null, name = w ? kindName('wages') : text(b.category, 'نوع المصروف', { req: true });
    const cat = q('SELECT * FROM categories WHERE name=?').get(name); if (!cat || (!cat.is_active && old?.category !== name)) throw new AppError('اختار نوع المصروف من القائمة');
    const on = past(b.spent_on, 'التاريخ'), cur = currency(b.currency), rate = rateFor(b.rate, cur, on);
    let mat = null;
    if (cat.kind === 'material' && (b.material_id || text(b.material_name, 'المادة'))) {
      const m = b.material_id ? row('materials', b.material_id, 'المادة') : materialNamed(b.material_name, b.unit), n = Number(String(b.material_qty ?? '').replace(/[,\s]/g, ''));
      if (!(n > 0 && n < 1e9)) throw new AppError('اكتب الكمية اللي اشتريتها'); mat = { m, n };
    }
    const desc = text(b.description, 'البيان') || (w ? `أجرة ${w.name}` : mat ? `${mat.m.name} ${mat.n} ${mat.m.unit}` : cat.kind === 'asset' ? '' : name);
    if (cat.kind === 'asset' && !desc) throw new AppError('اكتب اسم الأصل، مثلاً ماكينة درزة');
    return { w, cat, on, cur, rate, mat, desc, supplier: text(b.supplier, 'اسم البياع', { max: 80 }), amount: amount(b.amount, 'المبلغ', { cur }), qty: b.qty };
  }
  // an asset purchase shows in the assets list, and a material purchase in the stock, as long as the expense says so
  function linkExpense(id, v) {
    const a = q('SELECT * FROM assets WHERE expense_id=?').get(id);
    if (v.cat.kind === 'asset') {
      if (a) q('UPDATE assets SET name=?, qty=?, bought_on=?, currency=?, rate=?, value=?, removed=0 WHERE id=?').run(v.desc, count(v.qty ?? a.qty), v.on, v.cur, v.rate, v.amount, a.id);
      else addAsset({ name: v.desc, qty: v.qty, bought_on: v.on, currency: v.cur, rate: v.rate, value: v.cur === 'USD' ? v.amount / 100 : v.amount }, id);
    } else if (a) q('UPDATE assets SET removed=1 WHERE id=?').run(a.id);
    const mv = q('SELECT id FROM material_moves WHERE expense_id=?').get(id);
    if (v.mat) { if (mv) q('UPDATE material_moves SET material_id=?, day=?, qty=? WHERE id=?').run(v.mat.m.id, v.on, v.mat.n, mv.id); else q("INSERT INTO material_moves (material_id, day, kind, qty, expense_id, created_at) VALUES (?,?,'buy',?,?,?)").run(v.mat.m.id, v.on, v.mat.n, id, stamp()); }
    else if (mv) q('DELETE FROM material_moves WHERE id=?').run(mv.id);
  }
  const EXP = `SELECT e.*, w.name worker, m.id material_id, m.name material, m.unit, v.qty material_qty, a.qty asset_qty FROM expenses e LEFT JOIN workers w ON w.id=e.worker_id LEFT JOIN material_moves v ON v.expense_id=e.id LEFT JOIN materials m ON m.id=v.material_id LEFT JOIN assets a ON a.expense_id=e.id AND a.removed=0`;
  const getExpense = (id) => { row('expenses', id, 'المصروف'); return q(`${EXP} WHERE e.id=?`).get(Number(id)); };
  const createExpense = (b) => tx(() => {
    const k = key(b), s = again('expenses', k); if (s) return getExpense(s.id);
    const v = readExpense(b);
    const id = Number(q('INSERT INTO expenses (client_key, spent_on, category, description, supplier, currency, rate, amount, worker_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(k, v.on, v.cat.name, v.desc, v.supplier, v.cur, v.rate, v.amount, v.w ? v.w.id : null, stamp()).lastInsertRowid);
    linkExpense(id, v); audit('expense.create', { id, ref: v.desc, what: fmt(v.amount, v.cur) }); return getExpense(id);
  });
  const updateExpense = (id, b) => tx(() => {
    const o = getExpense(id); if (o.status === 'void') throw new AppError('هالمصروف ملغى');
    const v = readExpense(b, o);
    q('UPDATE expenses SET spent_on=?, category=?, description=?, supplier=?, currency=?, rate=?, amount=?, worker_id=?, edited_at=? WHERE id=?').run(v.on, v.cat.name, v.desc, v.supplier, v.cur, v.rate, v.amount, v.w ? v.w.id : null, stamp(), o.id);
    linkExpense(o.id, v); const x = getExpense(o.id), mt = (e) => (e.material ? `${e.material} ${e.material_qty} ${e.unit}` : '');
    audit('expense.update', { id: o.id, ref: v.desc, changes: changes([['النوع', o.category, x.category], ['البيان', o.description, x.description], ['المبلغ', fmt(o.amount, o.currency), fmt(x.amount, x.currency)], ['التاريخ', o.spent_on, x.spent_on], ['من عند', o.supplier, x.supplier], ['العامل', o.worker, x.worker], ['المادة', mt(o), mt(x)]]) });
    return x;
  });
  function expenses(from, to) {
    from = day(from, 'من تاريخ'); to = day(to, 'إلى تاريخ');
    const rows = q(`${EXP} WHERE e.status='posted' AND e.spent_on BETWEEN ? AND ? ORDER BY e.spent_on DESC, e.id DESC`).all(from, to).map((e) => ({ ...e, eq: toSyp(e.amount, e.currency, e.rate) })), by = new Map();
    for (const e of rows) { const c = by.get(e.category) || { category: e.category, total: 0, n: 0 }; c.total += e.eq; c.n++; by.set(e.category, c); }
    return { from, to, rows, total: rows.reduce((s, e) => s + e.eq, 0), categories: [...by.values()].sort((a, b) => b.total - a.total) };
  }
  const saveCategory = (b, id) => tx(() => {
    const name = text(b.name, 'اسم النوع', { req: true, max: 40 }), dup = 'هالنوع موجود من قبل';
    if (id) { const o = row('categories', id, 'النوع'); unique(() => q('UPDATE categories SET name=? WHERE id=?').run(name, o.id), dup); q('UPDATE expenses SET category=? WHERE category=?').run(name, o.name); audit('category.update', { id: o.id, ref: name, changes: changes([['الاسم', o.name, name]]) }); return { ok: true }; }
    const old = q('SELECT * FROM categories WHERE name=?').get(name), kind = b.kind === 'material' ? 'material' : 'plain';
    if (old && old.is_active) throw new AppError(dup);
    if (old) q('UPDATE categories SET is_active=1 WHERE id=?').run(old.id); else q('INSERT INTO categories (name, kind) VALUES (?,?)').run(name, kind);
    return { ok: true };
  });
  const dropCategory = (id) => { const c = row('categories', id, 'النوع'); if (!['plain', 'material'].includes(c.kind)) throw new AppError('هالنوع إله شغل خاص بالسيستم. فيك تغيّر اسمه، بس ما بينشال'); q('UPDATE categories SET is_active=0 WHERE id=?').run(c.id); return { ok: true }; };

  // ---------- materials: what is on the shelf = the last count, plus what was bought and minus what was used after it
  function materialNamed(name, u) {
    const nm = text(name, 'اسم المادة', { req: true, max: 80 }), old = q('SELECT * FROM materials WHERE name=?').get(nm);
    if (old) { if (!old.is_active) q('UPDATE materials SET is_active=1 WHERE id=?').run(old.id); return old; }
    return row('materials', q('INSERT INTO materials (name, unit) VALUES (?,?)').run(nm, text(u, 'الوحدة', { max: 20 }) || 'قطعة').lastInsertRowid, 'المادة');
  }
  const round3 = (x) => Math.round(x * 1000) / 1000;
  function onHand(id) { let n = 0; for (const m of q('SELECT kind, qty FROM material_moves WHERE material_id=? ORDER BY day, id').all(id)) n = m.kind === 'count' ? m.qty : n + (m.kind === 'buy' ? m.qty : -m.qty); return round3(n); }
  const materials = () => q('SELECT * FROM materials WHERE is_active=1 ORDER BY name').all().map((m) => { const on = onHand(m.id); return { ...m, on_hand: on, is_low: m.low > 0 && on <= m.low }; });
  const material = (id) => { const m = row('materials', id, 'المادة'); return { ...m, on_hand: onHand(m.id), moves: q(`SELECT v.*, e.supplier, e.amount, e.currency FROM material_moves v LEFT JOIN expenses e ON e.id=v.expense_id WHERE v.material_id=? ORDER BY v.day DESC, v.id DESC LIMIT 200`).all(m.id) }; };
  const saveMaterial = (b, id) => tx(() => {
    const low = Number(b.low || 0); if (!(low >= 0)) throw new AppError('حد التنبيه مو مظبوط');
    const m = id ? row('materials', id, 'المادة') : materialNamed(b.name, b.unit);
    unique(() => q('UPDATE materials SET name=?, unit=?, low=? WHERE id=?').run(text(b.name, 'اسم المادة', { req: true, max: 80 }), text(b.unit, 'الوحدة', { max: 20 }) || 'قطعة', low, m.id), 'هالمادة موجودة من قبل');
    if (!id && b.on_hand) moveMaterial(m.id, { kind: 'count', qty: b.on_hand, note: 'أول جرد' });
    return material(m.id);
  });
  function moveMaterial(id, b) {
    const k = key(b); if (again('material_moves', k)) return material(id);
    const m = row('materials', id, 'المادة'), n = Number(String(b.qty ?? '').replace(/[,\s]/g, '') || NaN); if (!['use', 'count'].includes(b.kind)) throw new AppError('الحركة مو مظبوطة');
    if (!(n >= 0 && n < 1e9) || (b.kind === 'use' && !n)) throw new AppError('اكتب الكمية');
    q('INSERT INTO material_moves (client_key, material_id, day, kind, qty, note, created_at) VALUES (?,?,?,?,?,?,?)').run(k, m.id, past(b.day, 'التاريخ'), b.kind, n, text(b.note, 'الملاحظة'), stamp()); return material(m.id);
  }
  const editMove = (id, b) => tx(() => {
    const v = row('material_moves', id, 'الحركة'); if (v.expense_id) throw new AppError('هي شروة، عدّلها من المصاريف');
    if (b.remove) { q('DELETE FROM material_moves WHERE id=?').run(v.id); return { ok: true }; }
    const n = Number(String(b.qty ?? '').replace(/[,\s]/g, '') || NaN); if (!(n >= 0 && n < 1e9) || (v.kind === 'use' && !n)) throw new AppError('اكتب الكمية');
    q('UPDATE material_moves SET qty=?, day=?, note=? WHERE id=?').run(n, past(b.day, 'التاريخ'), text(b.note, 'الملاحظة'), v.id); return { ok: true };
  });
  const dropMaterial = (id) => { q('UPDATE materials SET is_active=0 WHERE id=?').run(row('materials', id, 'المادة').id); return { ok: true }; };

  // assets: machines, irons, tables. Bought through the box (an expense of kind أصول) or owned from before.
  function count(v) { const n = Number(String(v || 1).replace(/[,\s]/g, '')); if (!(Number.isInteger(n) && n > 0 && n < 1e5)) throw new AppError('العدد مو مظبوط'); return n; }
  function addAsset(b, expenseId, k = null) {
    const on = past(b.bought_on, 'تاريخ الشراء'), cur = currency(b.currency), qty = count(b.qty);
    return Number(q('INSERT INTO assets (client_key, name, qty, bought_on, currency, rate, value, notes, expense_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(k, text(b.name, 'اسم الأصل، مثلاً ماكينة درزة', { req: true, max: 120 }), qty, on, cur, rateFor(b.rate, cur, on), amount(b.value || 0, 'القيمة', { zero: true, cur }), text(b.notes, 'الملاحظات', { max: 500 }), expenseId, stamp()).lastInsertRowid);
  }
  const createAsset = (b) => tx(() => { const k = key(b), s = again('assets', k); if (s) return row('assets', s.id, 'الأصل'); const id = addAsset(b, null, k); audit('asset.create', { id, ref: String(b.name) }); return row('assets', id, 'الأصل'); });
  const saveAsset = (b, id) => tx(() => {
    const a = row('assets', id, 'الأصل'), st = Number(b.state ?? a.state); if (!ASSET_STATES[st]) throw new AppError('وضع الأصل مو مظبوط');
    const name = text(b.name, 'الاسم', { req: true, max: 120 }), cur = currency(b.currency ?? a.currency), own = !a.expense_id, on = own && b.bought_on ? past(b.bought_on, 'تاريخ الشراء') : a.bought_on;
    const v = own && b.value !== undefined ? { qty: count(b.qty), cur, rate: rateFor(b.rate, cur, on), value: amount(b.value || 0, 'القيمة', { zero: true, cur }) } : { qty: a.qty, cur: a.currency, rate: a.rate, value: a.value };
    q('UPDATE assets SET name=?, state=?, notes=?, qty=?, bought_on=?, currency=?, rate=?, value=? WHERE id=?').run(name, st, text(b.notes, 'الملاحظات', { max: 500 }), v.qty, on, v.cur, v.rate, v.value, a.id);
    if (a.expense_id) q('UPDATE expenses SET description=? WHERE id=?').run(name, a.expense_id);
    audit('asset.update', { id: a.id, ref: name, changes: changes([['الاسم', a.name, name], ['الوضع', ASSET_STATES[a.state], ASSET_STATES[st]], ['القيمة', fmt(a.value, a.currency), fmt(v.value, v.cur)], ['العدد', a.qty, v.qty]]) }); return row('assets', a.id, 'الأصل');
  });
  const dropAsset = (id) => tx(() => { const a = row('assets', id, 'الأصل'); if (a.expense_id) throw new AppError('هالأصل انشرى من الصندوق. احذف المصروف من صفحة المصاريف وبيروح معه'); q('UPDATE assets SET removed=1 WHERE id=?').run(a.id); audit('asset.remove', { id: a.id, ref: a.name }); return { ok: true }; });
  function assets() {
    const list = q('SELECT * FROM assets WHERE removed=0 ORDER BY state, bought_on DESC, id DESC').all(), totals = both();
    for (const a of list) if (a.state !== 2) totals[a.currency] += a.value;
    return { list, totals, total_eq: eq(totals), states: ASSET_STATES };
  }
  const readExchange = (b) => { if (!['sell', 'buy'].includes(b.direction)) throw new AppError('اختار: صرّفت دولار أو اشتريت دولار'); return [past(b.day, 'التاريخ'), b.direction, amount(b.usd, 'مبلغ الدولار', { cur: 'USD' }), amount(b.syp, 'مبلغ الليرة')]; };
  const createExchange = (b) => tx(() => {
    const k = key(b), s = again('exchanges', k); if (s) return row('exchanges', s.id, 'عملية الصرافة');
    const v = readExchange(b), id = Number(q('INSERT INTO exchanges (client_key, day, direction, usd, syp, created_at) VALUES (?,?,?,?,?,?)').run(k, ...v, stamp()).lastInsertRowid);
    audit('exchange.create', { id, ref: 'صرافة', what: `${fmt(v[2], 'USD')}، ${fmt(v[3])}` }); return row('exchanges', id, 'عملية الصرافة');
  });
  const updateExchange = (id, b) => tx(() => {
    const o = row('exchanges', id, 'عملية الصرافة'); if (o.status === 'void') throw new AppError('العملية ملغاة'); const v = readExchange(b), dir = (d) => (d === 'sell' ? 'صرّفت دولار' : 'اشتريت دولار');
    q('UPDATE exchanges SET day=?, direction=?, usd=?, syp=? WHERE id=?').run(...v, o.id); audit('exchange.update', { id: o.id, ref: 'صرافة', changes: changes([['التاريخ', o.day, v[0]], ['العملية', dir(o.direction), dir(v[1])], ['الدولار', fmt(o.usd, 'USD'), fmt(v[2], 'USD')], ['السوري', fmt(o.syp), fmt(v[3])]]) }); return row('exchanges', o.id, 'عملية الصرافة');
  });
  function workersWeek(d) {
    const from = weekStart(day(d || today(), 'التاريخ')), to = addDays(from, 6);
    const list = q('SELECT * FROM workers WHERE is_active=1 ORDER BY id').all().map((w) => {
      const att = q('SELECT day, hours, rate FROM attendance WHERE worker_id=? AND day BETWEEN ? AND ?').all(w.id, from, to);
      const days = Array.from({ length: 7 }, (_, n) => { const a = att.find((x) => x.day === addDays(from, n)); return a ? a.hours : 0; });
      const earned = q('SELECT COALESCE(SUM(ROUND(hours*rate)),0) s FROM attendance WHERE worker_id=?').get(w.id).s;
      const paid = q(`SELECT COALESCE(SUM(${EQ('amount')}),0) s FROM expenses WHERE worker_id=? AND status='posted'`).get(w.id).s;
      return { ...w, days, hours: days.reduce((a, x) => a + x, 0), week_wage: att.reduce((a, x) => a + Math.round(x.hours * x.rate), 0), due: earned - paid };
    });
    return { from, to, workers: list, week_total: list.reduce((s, w) => s + w.week_wage, 0), due_total: list.reduce((s, w) => s + Math.max(0, w.due), 0) };
  }
  const setHours = (b) => tx(() => {
    const w = row('workers', b.worker_id, 'العامل'), d = past(b.day, 'اليوم'), h = Number(b.hours || 0);
    if (!(h >= 0 && h <= 24)) throw new AppError('الساعات بين 0 و 24');
    if (h === 0) q('DELETE FROM attendance WHERE worker_id=? AND day=?').run(w.id, d);
    else q('INSERT INTO attendance (worker_id, day, hours, rate) VALUES (?,?,?,?) ON CONFLICT (worker_id, day) DO UPDATE SET hours=excluded.hours').run(w.id, d, h, w.hourly_rate);
    return workersWeek(d);
  });
  const saveWorker = (b, id) => tx(() => {
    const v = [text(b.name, 'اسم العامل', { req: true, max: 80 }), amount(b.hourly_rate, 'أجرة الساعة'), b.is_active === false ? 0 : 1], dup = 'هالاسم موجود من قبل';
    if (id) { const w = row('workers', id, 'العامل'); unique(() => q('UPDATE workers SET name=?, hourly_rate=?, is_active=? WHERE id=?').run(...v, w.id), dup); if (b.apply_week) q('UPDATE attendance SET rate=? WHERE worker_id=? AND day>=?').run(v[1], w.id, weekStart(today())); audit('worker.update', { id: w.id, ref: v[0], changes: changes([['الاسم', w.name, v[0]], ['أجرة الساعة', fmt(w.hourly_rate), fmt(v[1])], ['بالشغل', w.is_active ? 'أي' : 'لا', v[2] ? 'أي' : 'لا']]) }); return row('workers', w.id, 'العامل'); }
    return row('workers', unique(() => q('INSERT INTO workers (name, hourly_rate, is_active) VALUES (?,?,?)').run(...v), dup).lastInsertRowid, 'العامل');
  });

  // ---------- orders
  const orderRow = (o) => ({ ...o, customer: q('SELECT name FROM customers WHERE id=?').get(o.customer_id).name, days_left: diffDays(today(), o.due_date),
    invoice_number: o.invoice_id ? q("SELECT number FROM invoices WHERE id=? AND status='issued'").get(o.invoice_id)?.number || null : null });
  const saveOrder = (b, id) => tx(() => {
    const k = key(b), s = !id && again('orders', k); if (s) return orderRow(row('orders', s.id, 'الطلبية'));
    const c = row('customers', b.customer_id, 'الزبون');
    const v = [c.id, text(b.title, 'نوع الشغل', { req: true, max: 120 }), amount(b.qty, 'العدد'), day(b.due_date, 'موعد التسليم'), text(b.notes, 'الملاحظات', { max: 500 })];
    if (id) {
      const o = row('orders', id, 'الطلبية');
      if (o.customer_id !== c.id && o.invoice_id) throw new AppError('الطلبية إلها فاتورة، ما بيتغير الزبون');
      q('UPDATE orders SET customer_id=?, title=?, qty=?, due_date=?, notes=? WHERE id=?').run(...v, o.id); return orderRow(row('orders', o.id, 'الطلبية'));
    }
    return orderRow(row('orders', q('INSERT INTO orders (client_key, customer_id, title, qty, due_date, notes, stage_at, created_at) VALUES (?,?,?,?,?,?,?,?)').run(k, ...v, stamp(), stamp()).lastInsertRowid, 'الطلبية'));
  });
  const setStage = (id, b) => tx(() => {
    const o = row('orders', id, 'الطلبية'), s = Number(b.stage); if (!(Number.isInteger(s) && s >= 0 && s < 5)) throw new AppError('المرحلة مو مظبوطة');
    q('UPDATE orders SET stage=?, stage_at=? WHERE id=?').run(s, stamp(), o.id); audit('order.stage', { id: o.id, ref: `${o.title} ${o.qty}`, changes: changes([['المرحلة', stages()[o.stage], stages()[s]]]) }); return orderRow(row('orders', o.id, 'الطلبية'));
  });
  const orders = (open) => q(`SELECT * FROM orders WHERE cancelled=0 AND stage ${open ? '<' : '='} 4 ORDER BY due_date ${open ? '' : 'DESC'}, id LIMIT 300`).all().map(orderRow);

  // ---------- reports
  function report(from, to) {
    from = day(from, 'من تاريخ'); to = day(to, 'إلى تاريخ'); if (to < from) throw new AppError('التاريخ التاني قبل الأول');
    const one = (s) => q(s).get(from, to).s;
    const sales = one(`SELECT COALESCE(SUM(${EQ('total')}),0) s FROM invoices WHERE status='issued' AND issue_date BETWEEN ? AND ?`);
    const received = one(`SELECT COALESCE(SUM(${EQ('amount')}),0) s FROM payments WHERE status='posted' AND paid_on BETWEEN ? AND ?`);
    const cats = q(`SELECT category, SUM(${EQ('amount')}) total, COUNT(*) n FROM expenses WHERE status='posted' AND spent_on BETWEEN ? AND ? GROUP BY category ORDER BY total DESC`).all(from, to);
    const spent = cats.reduce((s, c) => s + c.total, 0), of = (k) => cats.find((c) => c.category === k)?.total || 0, drawn = of(kindName('draw')), invested = of(kindName('asset')), running = spent - drawn - invested;
    return { from, to, sales, received, spent, drawn, invested, expenses: running, profit: sales - running, left_after: sales - spent, cash_change: received - spent, categories: cats,
      invoices: one("SELECT COUNT(*) s FROM invoices WHERE status='issued' AND issue_date BETWEEN ? AND ?"),
      pieces: one("SELECT COALESCE(SUM(l.qty),0) s FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.status='issued' AND i.issue_date BETWEEN ? AND ?"),
      customers: q(`SELECT c.name, SUM(${EQ('total', 'i.')}) total, COUNT(*) n FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.status='issued' AND i.issue_date BETWEEN ? AND ? GROUP BY c.id ORDER BY 2 DESC LIMIT 10`).all(from, to),
      receivable: [...accounts().values()].reduce((s, a) => s + Math.max(0, a.balance), 0), ...cashInfo() };
  }

  function dashboard() {
    const t = today(), accs = [...accounts().values()], ws = weekStart(t), r = report(ws, t);
    return { today: t, rate: rateInfo(), ...cashInfo(), receivable: accs.reduce((s, a) => s + Math.max(0, a.balance), 0), overdue_total: accs.reduce((s, a) => s + a.overdue, 0),
      late: accs.filter((a) => a.overdue > 0).sort((a, b) => b.days_late - a.days_late).map(brief), orders: orders(true).slice(0, 5),
      week: { from: ws, sales: r.sales, received: r.received, spent: r.spent }, wages_due: workersWeek(t).due_total, low: materials().filter((m) => m.is_low), unread: q('SELECT COUNT(*) n FROM notifications WHERE is_read=0').get().n };
  }

  // every movement of the box in a period
  const movements = (from, to) => [
    ...q("SELECT p.id, 'in' kind, p.paid_on date, c.name title, CASE WHEN p.notes='' THEN 'دفعة' ELSE p.notes END note, p.amount, p.currency FROM payments p JOIN customers c ON c.id=p.customer_id WHERE p.status='posted' AND p.paid_on BETWEEN ? AND ? ORDER BY p.id").all(from, to),
    ...q("SELECT id, 'out' kind, spent_on date, description title, category note, amount, currency FROM expenses WHERE status='posted' AND spent_on BETWEEN ? AND ? ORDER BY id").all(from, to),
    ...q("SELECT id, 'fx' kind, day date, CASE direction WHEN 'sell' THEN 'صرّفت دولار' ELSE 'اشتريت دولار' END title, 'صرافة' note, direction, usd, syp FROM exchanges WHERE status='posted' AND day BETWEEN ? AND ? ORDER BY id").all(from, to)].sort((a, b) => a.date.localeCompare(b.date));
  function cashbook(from, to) {
    from = day(from, 'من تاريخ'); to = day(to, 'إلى تاريخ');
    return { from, to, ...cashInfo(), rows: movements(from, to).reverse() };
  }

  // ---------- weeks: Saturday to Friday, each with the cash it opened and closed with
  // r, o, x: received, spent and sales in pounds at each record's rate. bs, bu: how the pound and dollar boxes moved.
  const FLOW = `SELECT paid_on d, ${EQ('amount')} r, 0 o, 0 x, CASE currency WHEN 'SYP' THEN amount ELSE 0 END bs, CASE currency WHEN 'USD' THEN amount ELSE 0 END bu FROM payments WHERE status='posted'
    UNION ALL SELECT spent_on, 0, ${EQ('amount')}, 0, CASE currency WHEN 'SYP' THEN -amount ELSE 0 END, CASE currency WHEN 'USD' THEN -amount ELSE 0 END FROM expenses WHERE status='posted'
    UNION ALL SELECT day, 0, 0, 0, CASE direction WHEN 'sell' THEN syp ELSE -syp END, CASE direction WHEN 'sell' THEN -usd ELSE usd END FROM exchanges WHERE status='posted'
    UNION ALL SELECT issue_date, 0, 0, ${EQ('total')}, 0, 0 FROM invoices WHERE status='issued'`;
  function weeks() {
    const rows = q(`SELECT d, SUM(r) r, SUM(o) o, SUM(x) x, SUM(bs) bs, SUM(bu) bu FROM (${FLOW}) GROUP BY d ORDER BY d`).all(), last = weekStart(today()), out = [], st = settings();
    let box = { SYP: Number(st.opening_cash), USD: Number(st.opening_cash_usd) }, k = 0;
    for (let w = rows.length && rows[0].d < last ? weekStart(rows[0].d) : last; w <= last; w = addDays(w, 7)) {
      const to = addDays(w, 6), x = { from: w, to, opening: { ...box }, received: 0, spent: 0, sales: 0 };
      for (; k < rows.length && rows[k].d <= to; k++) { x.received += rows[k].r; x.spent += rows[k].o; x.sales += rows[k].x; box = { SYP: box.SYP + rows[k].bs, USD: box.USD + rows[k].bu }; }
      x.closing = { ...box }; x.closing_eq = eq(box); out.push(x);
    }
    return out.reverse();
  }
  function week(d) {
    const from = weekStart(day(d || today(), 'التاريخ')), all = weeks(), w = all.find((x) => x.from === from); if (!w) throw new AppError('ما في حركة بهالأسبوع', 404);
    const r = report(from, w.to), at = all.indexOf(w);
    const items = movements(from, w.to);
    return { ...w, items, categories: r.categories, drawn: r.drawn, profit: r.profit, previous: all[at + 1]?.from || null, next: all[at - 1]?.from || null,
      invoices: q("SELECT i.id, i.number, i.issue_date, i.total, i.currency, c.name customer FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.status='issued' AND i.issue_date BETWEEN ? AND ? ORDER BY i.issue_date, i.id").all(from, w.to) };
  }

  // ---------- notifications: each key is created once, so a restart never repeats a message
  function runNotices() {
    const { date, hour } = clock(), made = [];
    const st = settings(), off = st.notify_off.split(','), from = Number(st.notify_hour), add = (k, kind, ...a) => { if (!off.includes(kind)) made.push(...notice(k, kind, ...a)); };
    tx(() => {
      if (hour >= from) {
        for (const m of materials()) if (m.is_low) add(`low:${m.id}:${weekStart(date)}`, 'low', `${m.name} عم يخلص`, `باقي ${m.on_hand} ${m.unit}`, '#/materials');
        for (const a of accounts().values()) for (const i of a.invoices) if (i.state === 'overdue')
          add(`late:${i.id}:${i.due_date}:${Math.floor((i.days_late - 1) / 7)}`, 'late', `${a.customer.name} تأخر بالدفع`, `باقي ${fmt(i.open, i.currency)} من ${i.number}، متأخر ${dayWord(i.days_late)}`, `#/customer/${a.customer.id}`);
        for (const o of orders(true)) if (o.days_left === 0 || o.days_left === 1)
          add(`due:${o.id}:${o.due_date}:${o.days_left}`, 'order', o.days_left ? 'بكرا موعد تسليم' : 'اليوم موعد تسليم', `${o.customer}: ${o.title}، ${o.qty} قطعة. وصلت لمرحلة: ${stages()[o.stage]}`, '#/orders');
      }
      const sum = (r) => `مبيعات ${money(r.sales)}، قبض ${money(r.received)}، مصروف ${money(r.spent)}. ديون الزباين ${money(r.receivable)} ل.س`;
      const thu = addDays(weekStart(date), 5), lastThu = date > thu || (date === thu && hour >= 18) ? thu : null;
      if (lastThu) { const r = report(weekStart(lastThu), lastThu); if (r.sales || r.received || r.spent) add(`week:${lastThu}`, 'week', 'ملخص الأسبوع', sum(r), `#/week/${r.from}`); }
      const end = monthEnd(date), prevEnd = addDays(date.slice(0, 8) + '01', -1);
      const m = date === end && hour >= 19 ? end : Number(date.slice(8)) <= 3 ? prevEnd : null;
      if (m) { const r = report(m.slice(0, 8) + '01', m); if (r.sales || r.received || r.spent) add(`month:${m.slice(0, 7)}`, 'month', `تقرير شهر ${Number(m.slice(5, 7))}`, `الربح ${money(r.profit)}، ${sum(r)}`, `#/reports/${r.from}/${r.to}`); }
    });
    return made;
  }

  // ---------- routes (shared by the server and the in-browser demo)
  const routes = [
    ['GET', '/me', () => ({ settings: settings(), rate: rateInfo(), stages: stages(), categories: categories(), logo: q("SELECT value FROM settings WHERE key='logo'").get()?.value || '', today: today() })],
    ['GET', '/dashboard', dashboard],
    ['GET', '/customers', () => [...accounts().values()].map(brief)],
    ['POST', '/customers', ({ b }) => saveCustomer(b)],
    ['GET', '/customers/:id', ({ p }) => { const a = accounts(Number(p.id)).get(Number(p.id)); return { ...a, invoices: a.invoices.slice().sort((x, y) => y.issue_date.localeCompare(x.issue_date) || y.id - x.id), payments: a.payments.slice().reverse() }; }],
    ['PUT', '/customers/:id', ({ p, b }) => saveCustomer(b, p.id)],
    ['DELETE', '/customers/:id', ({ p }) => dropCustomer(p.id)],
    ['GET', '/customers/:id/statement', ({ p, s }) => statement(p.id, s.from ? day(s.from, 'من تاريخ') : null, s.to ? day(s.to, 'إلى تاريخ') : null)],
    ['GET', '/work-types', () => q('SELECT * FROM work_types WHERE is_active=1 ORDER BY name').all()],
    ['POST', '/work-types', ({ b }) => { const n = text(b.name, 'نوع الشغل', { req: true, max: 120 }), pr = amount(b.price || 0, 'السعر', { zero: true }); q('INSERT INTO work_types (name, price) VALUES (?,?) ON CONFLICT (name) DO UPDATE SET price=excluded.price, is_active=1').run(n, pr); return { ok: true }; }],
    ['PUT', '/work-types/:id', ({ p, b }) => { const t = row('work_types', p.id, 'نوع الشغل'); unique(() => q('UPDATE work_types SET name=?, price=? WHERE id=?').run(text(b.name, 'نوع الشغل', { req: true, max: 120 }), amount(b.price || 0, 'السعر', { zero: true }), t.id), 'هالنوع موجود من قبل'); return { ok: true }; }],
    ['DELETE', '/work-types/:id', ({ p }) => { q('UPDATE work_types SET is_active=0 WHERE id=?').run(Number(p.id)); return { ok: true }; }],
    ['GET', '/invoices', () => { const accs = accounts(); return q('SELECT i.*, c.name customer FROM invoices i JOIN customers c ON c.id=i.customer_id ORDER BY i.issue_date DESC, i.id DESC LIMIT 1000').all().map((i) => ({ ...invoiceState(i, accs), customer: i.customer })); }],
    ['POST', '/invoices', ({ b }) => createInvoice(b)],
    ['GET', '/invoices/:id', ({ p }) => getInvoice(p.id)],
    ['PUT', '/invoices/:id', ({ p, b }) => updateInvoice(p.id, b)],
    ['POST', '/invoices/:id/restore', ({ p }) => restoreDoc('invoices', p.id, 'الفاتورة')],
    ['POST', '/invoices/:id/due', ({ p, b }) => setDue(p.id, b)],
    ['POST', '/invoices/:id/void', ({ p, b }) => voidDoc('invoices', p.id, b, 'الفاتورة')],
    ['POST', '/payments', ({ b }) => createPayment(b)],
    ['GET', '/payments/:id', ({ p }) => getPayment(p.id)],
    ['PUT', '/payments/:id', ({ p, b }) => updatePayment(p.id, b)],
    ['POST', '/payments/:id/restore', ({ p }) => restoreDoc('payments', p.id, 'الدفعة')],
    ['POST', '/payments/:id/void', ({ p, b }) => voidDoc('payments', p.id, b, 'الدفعة')],
    ['GET', '/expenses', ({ s }) => expenses(s.from, s.to)],
    ['GET', '/expenses/:id', ({ p }) => getExpense(p.id)],
    ['PUT', '/expenses/:id', ({ p, b }) => updateExpense(p.id, b)],
    ['POST', '/categories', ({ b }) => saveCategory(b)],
    ['PUT', '/categories/:id', ({ p, b }) => saveCategory(b, p.id)],
    ['DELETE', '/categories/:id', ({ p }) => dropCategory(p.id)],
    ['GET', '/materials', materials],
    ['POST', '/materials', ({ b }) => saveMaterial(b)],
    ['GET', '/materials/:id', ({ p }) => material(p.id)],
    ['PUT', '/materials/:id', ({ p, b }) => saveMaterial(b, p.id)],
    ['DELETE', '/materials/:id', ({ p }) => dropMaterial(p.id)],
    ['POST', '/materials/:id/move', ({ p, b }) => tx(() => moveMaterial(Number(p.id), b))],
    ['PUT', '/material-moves/:id', ({ p, b }) => editMove(p.id, b)],
    ['POST', '/expenses', ({ b }) => createExpense(b)],
    ['POST', '/expenses/:id/void', ({ p, b }) => voidDoc('expenses', p.id, b, 'المصروف')],
    ['GET', '/assets', assets],
    ['POST', '/assets', ({ b }) => createAsset(b)],
    ['PUT', '/assets/:id', ({ p, b }) => saveAsset(b, p.id)],
    ['DELETE', '/assets/:id', ({ p }) => dropAsset(p.id)],
    ['GET', '/rate', () => ({ ...rateInfo(), history: q('SELECT day, rate, source FROM rates ORDER BY id DESC LIMIT 20').all() })],
    ['POST', '/rate', ({ b }) => tx(() => { const mode = b.mode === 'auto' ? 'auto' : 'manual'; if (b.rate) { const r = Number(String(b.rate).replace(/[,\s]/g, '')); if (!(r > 0 && r < 1e9)) throw new AppError('سعر الدولار مو مظبوط'); putRate(r, 'manual'); } else if (!rateNow()) throw new AppError('اكتب سعر الدولار'); q("INSERT INTO settings (key, value) VALUES ('rate_mode', ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").run(mode); audit('rate', { rate: b.rate, mode }); return rateInfo(); })],
    ['POST', '/exchanges', ({ b }) => createExchange(b)],
    ['GET', '/exchanges/:id', ({ p }) => row('exchanges', p.id, 'عملية الصرافة')],
    ['PUT', '/exchanges/:id', ({ p, b }) => updateExchange(p.id, b)],
    ['POST', '/exchanges/:id/void', ({ p, b }) => voidDoc('exchanges', p.id, b, 'عملية الصرافة')],
    ['GET', '/cashbook', ({ s }) => cashbook(s.from, s.to)],
    ['GET', '/weeks', weeks],
    ['GET', '/week', ({ s }) => week(s.day)],
    ['GET', '/workers', ({ s }) => workersWeek(s.day)],
    ['POST', '/workers', ({ b }) => saveWorker(b)],
    ['PUT', '/workers/:id', ({ p, b }) => saveWorker(b, p.id)],
    ['POST', '/attendance', ({ b }) => setHours(b)],
    ['GET', '/orders', ({ s }) => orders(s.done !== '1')],
    ['POST', '/orders', ({ b }) => saveOrder(b)],
    ['GET', '/orders/:id', ({ p }) => orderRow(row('orders', p.id, 'الطلبية'))],
    ['PUT', '/orders/:id', ({ p, b }) => saveOrder(b, p.id)],
    ['POST', '/orders/:id/stage', ({ p, b }) => setStage(p.id, b)],
    ['POST', '/orders/:id/cancel', ({ p }) => { const o = row('orders', p.id, 'الطلبية'); q('UPDATE orders SET cancelled=1 WHERE id=?').run(o.id); audit('order.cancel', { id: o.id }); return { ok: true }; }],
    ['GET', '/report', ({ s }) => report(s.from, s.to)],
    ['GET', '/cost-sheets', () => q('SELECT * FROM cost_sheets ORDER BY id DESC LIMIT 100').all().map((c) => ({ ...c, data: JSON.parse(c.data) }))],
    ['POST', '/cost-sheets', ({ b }) => { const d = JSON.stringify(b.data || {}); if (d.length > 5000) throw new AppError('الحسبة كبيرة كتير'); return { id: Number(q('INSERT INTO cost_sheets (name, data, created_at) VALUES (?,?,?)').run(text(b.name, 'اسم الموديل', { req: true, max: 80 }), d, stamp()).lastInsertRowid) }; }],
    ['PUT', '/cost-sheets/:id', ({ p, b }) => { const d = JSON.stringify(b.data || {}); if (d.length > 5000) throw new AppError('الحسبة كبيرة كتير'); q('UPDATE cost_sheets SET name=?, data=? WHERE id=?').run(text(b.name, 'اسم الموديل', { req: true, max: 80 }), d, Number(p.id)); return { ok: true }; }],
    ['DELETE', '/cost-sheets/:id', ({ p }) => { q('DELETE FROM cost_sheets WHERE id=?').run(Number(p.id)); return { ok: true }; }],
    ['GET', '/log', () => q("SELECT * FROM audit WHERE action NOT IN ('settings','rate') ORDER BY id DESC LIMIT 200").all().map((a) => ({ id: a.id, at: a.at, action: a.action, ...JSON.parse(a.detail), doc: JSON.parse(a.detail).id })).filter((a) => a.ref && (!a.changes || a.changes.length))],
    ['PUT', '/logo', ({ b }) => { const d = String(b.data || ''); if (d && !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(d)) throw new AppError('الصورة مو مقبولة'); if (d.length > 450000) throw new AppError('الصورة كبيرة كتير'); q("INSERT INTO settings (key, value) VALUES ('logo', ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").run(d); return { logo: d }; }],
    ['GET', '/notifications', () => q('SELECT * FROM notifications ORDER BY id DESC LIMIT 60').all()],
    ['POST', '/notifications/read', () => { q('UPDATE notifications SET is_read=1').run(); return { ok: true }; }],
    ['PUT', '/settings', ({ b }) => tx(() => {
      if ('stages' in b && (String(b.stages).split('|').length !== 5 || String(b.stages).split('|').some((x) => !x.trim()))) throw new AppError('اكتب أسماء المراحل الخمسة');
      if ('notify_hour' in b && !(Number.isInteger(Number(b.notify_hour)) && Number(b.notify_hour) >= 0 && Number(b.notify_hour) <= 17)) throw new AppError('ساعة التذكير بين 0 و 17');
      for (const k of Object.keys(DEFAULTS)) if (k in b && k !== 'rate_mode') q('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').run(k, k.startsWith('opening_cash') ? String(amount(b[k] || 0, 'رصيد الصندوق', { zero: true, cur: k.endsWith('usd') ? 'USD' : 'SYP' })) : text(b[k], 'الحقل', { max: 400 }));
      audit('settings', b); return settings(); })],
  ].map(([m, path, fn]) => ({ m, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>\\d+)') + '$'), fn }));

  function handle(method, path, search = {}, body = {}) {
    for (const r of routes) { const x = r.m === method && path.match(r.re); if (x) return r.fn({ p: x.groups || {}, s: search, b: body || {} }); }
    throw new AppError('الصفحة مو موجودة', 404);
  }
  return { handle, runNotices, accounts, report, cash, receiveRate, rateStale };
}
