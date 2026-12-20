// Branded A4 pages drawn on a canvas, so they look the same on every phone, then wrapped in a PDF to share on WhatsApp.
import { amountInWords } from './amount-words.js';
import { docTitle, clothText } from './cost.js';
const W = 1240, H = 1754, M = 80, INK = '#14181b', TAPE = '#f4c20d', GREY = '#58646b', LINE = '#dce2e4';
const F = 'Plex, sans-serif', n = (x) => Math.round(x).toLocaleString('en-US'), dt = (d) => d.split('-').reverse().join('/');
const qtyf = (x) => Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
let logo, shown; const ready = async (shop) => {
  const src = shop.logo || window.__logo || 'logo.png';
  await Promise.all(['400', '600', '700'].flatMap((w) => [document.fonts.load(`${w} 24px Plex`, 'ب'), document.fonts.load(`${w} 24px Plex`, '1')]));
  if (shown !== src) logo = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }); shown = src;
};
class Doc {
  constructor(shop, title, meta) { Object.assign(this, { shop, title, meta, pages: [] }); this.page(); }
  t(s, x, y, { size = 26, w = 400, c = INK, a = 'right', ltr = false, max } = {}) { const g = this.g; g.font = `${w} ${size}px ${F}`; g.fillStyle = c; g.textAlign = a; g.direction = ltr ? 'ltr' : 'rtl'; g.textBaseline = 'alphabetic'; g.fillText(String(s), x, y, max); }
  wrap(s, max, size, w = 400) { this.g.font = `${w} ${size}px ${F}`; const out = []; let cur = ''; for (const p of String(s).split(' ')) { const k = cur ? cur + ' ' + p : p; if (cur && this.g.measureText(k).width > max) { out.push(cur); cur = p; } else cur = k; } if (cur) out.push(cur); return out; }
  tape(y, h = 22) { const g = this.g; g.fillStyle = TAPE; g.fillRect(0, y, W, h); g.fillStyle = INK; for (let x = 0, i = 0; x < W; x += 12, i++) g.fillRect(x, y, 1.6, i % 5 ? h * .4 : h * .8); }
  page() {
    const c = document.createElement('canvas'); c.width = W; c.height = H; this.pages.push(c); const g = this.g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); this.tape(0);
    const first = this.pages.length === 1, s = this.shop;
    if (first) {
      if (logo) { const k = Math.min(214 / logo.width, 230 / logo.height); g.drawImage(logo, M - 6, 62, logo.width * k, logo.height * k); }
      this.t(this.title, W - M, 128, { size: 56, w: 700 });
      this.meta.forEach(([k, v], i) => { this.t(k, W - M, 182 + i * 40, { c: GREY }); this.t(v, W - M - 190, 182 + i * 40, { w: 600, ltr: true }); });
      this.t(s.owner, M + 240, 150, { size: 28, w: 700, a: 'left' }); this.t(s.phone, M + 240, 190, { a: 'left', ltr: true, c: GREY }); if (s.address) this.t(s.address, M + 240, 230, { a: 'left', c: GREY });
      this.y = Math.max(330, 200 + this.meta.length * 40);
    } else { this.t(this.title + ' (تابع)', W - M, 90, { size: 32, w: 700 }); this.y = 130; }
  }
  room(h) { if (this.y + h > H - 130) { this.page(); return true; } return false; }
  party(label, name, phone) { const g = this.g; g.fillStyle = '#eff2f3'; g.fillRect(M, this.y, W - 2 * M, 104); this.t(label, W - M - 24, this.y + 40, { size: 22, c: GREY }); this.t(name, W - M - 24, this.y + 82, { size: 34, w: 700 }); if (phone) this.t(phone, M + 24, this.y + 64, { a: 'left', ltr: true }); this.y += 134; }
  table(cols, rows) {
    const head = () => { const g = this.g; g.fillStyle = INK; g.fillRect(M, this.y, W - 2 * M, 56); for (const c of cols) this.t(c.h, c.x, this.y + 37, { size: 23, w: 600, c: '#fff', a: c.a || 'right' }); this.y += 56; };
    this.room(140); head();
    for (const r of rows) {
      const wrapped = cols.map((c, i) => (c.w ? this.wrap(r[i], c.w, 24) : [r[i]])), h = 26 + Math.max(...wrapped.map((x) => x.length)) * 32;
      if (this.room(h)) head();
      cols.forEach((c, i) => wrapped[i].forEach((s, k) => this.t(s, c.x, this.y + 38 + k * 32, { size: 24, w: c.b ? 600 : 400, a: c.a || 'right', ltr: !c.w && !c.ar })));
      this.y += h; this.g.fillStyle = LINE; this.g.fillRect(M, this.y, W - 2 * M, 1.5);
    }
    this.y += 24;
  }
  total(k, v, big) { this.room(big ? 84 : 48); if (big) { this.g.fillStyle = TAPE; this.g.fillRect(M, this.y, 600, 76); this.t(k, M + 576, this.y + 50, { size: 30, w: 700 }); this.t(v, M + 24, this.y + 50, { size: 34, w: 700, a: 'left', ltr: true }); this.y += 92; } else { this.t(k, M + 576, this.y + 32, { c: GREY }); this.t(v, M + 24, this.y + 32, { w: 600, a: 'left', ltr: true }); this.y += 48; } }
  text(s, o = {}) { const size = o.size || 24; for (const l of this.wrap(s, W - 2 * M, size, o.w)) { this.room(40); this.t(l, W - M, this.y + 30, { size, ...o }); this.y += 40; } }
  done() { this.pages.forEach((c, i) => { this.g = c.getContext('2d'); this.g.fillStyle = LINE; this.g.fillRect(M, H - 100, W - 2 * M, 1.5); this.t(this.shop.invoice_footer, W - M, H - 58, { size: 22, c: GREY }); this.t(`${i + 1} / ${this.pages.length}`, M, H - 58, { size: 20, c: GREY, a: 'left', ltr: true }); this.tape(H - 22); }); return this.pages; }
}
const A = (v, c = 'SYP') => (c === 'USD' ? (v / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) : n(v)), SYP = (v, c = 'SYP') => (c === 'USD' ? `${A(v, c)} $` : `${n(v)} ل.س`), UP = (v, c) => (c === 'USD' ? (v / 1e4).toLocaleString('en-US', { maximumFractionDigits: 4 }) : n(v)), UN = (c) => (c === 'USD' ? '$' : 'ل.س');
export async function invoicePages(i, shop) {
  await ready(shop); const d = new Doc(shop, i.state === 'void' ? 'فاتورة ملغاة' : 'فاتورة', [['رقم الفاتورة', i.number], ['التاريخ', dt(i.issue_date)], ['الدفع قبل', dt(i.due_date)], ...(i.edited_at ? [['معدّلة بتاريخ', dt(i.edited_at.slice(0, 10))]] : [])]);
  d.party('السيد', i.customer.name, i.customer.phone);
  d.table([{ h: 'البيان', x: W - M - 20, w: 500, b: 1 }, { h: 'العدد', x: 590, a: 'center' }, { h: `سعر القطعة ${UN(i.currency)}`, x: 400, a: 'center' }, { h: 'المجموع', x: M + 20, a: 'left', b: 1 }], i.lines.map((l) => [l.description, qtyf(l.qty), UP(l.unit_price, i.currency), A(l.total, i.currency)]));
  if (i.discount) { d.total('المجموع', SYP(i.subtotal, i.currency)); d.total('خصم', SYP(i.discount, i.currency)); }
  d.total('المطلوب', SYP(i.total, i.currency), true);
  if (i.state !== 'void') { if (i.paid) d.total('المدفوع', SYP(i.paid, i.currency)); d.total('الباقي من الفاتورة', SYP(i.open, i.currency)); }
  d.y += 10; d.text(amountInWords(i.currency === 'USD' ? i.total / 100 : i.total, i.currency, 'ar'), { w: 600 }); if (i.notes) { d.y += 12; d.text('ملاحظات: ' + i.notes, { c: GREY }); } return d.done();
}
export async function receiptPages(p, shop) {
  await ready(shop); const d = new Doc(shop, 'سند قبض', [['رقم السند', p.number], ['التاريخ', dt(p.paid_on)]]); d.party('وصلنا من السيد', p.customer.name, p.customer.phone);
  d.total('المبلغ', SYP(p.amount, p.currency), true); d.text(amountInWords(p.currency === 'USD' ? p.amount / 100 : p.amount, p.currency, 'ar'), { w: 600, size: 28 }); d.y += 16;
  if (p.invoice_number) d.text(`عن الفاتورة ${p.invoice_number}`); if (p.notes) d.text('البيان: ' + p.notes);
  const B = p.customer_balances, list = (k) => ['SYP', 'USD'].filter((c) => B[c] * k > 0).map((c) => SYP(B[c] * k, c)).join(' و '), owes = list(1), has = list(-1); d.y += 10;
  if (owes) d.text(`الباقي على الحساب حتى تاريخ الإصدار: ${owes}`, { w: 600 }); if (has) d.text(`رصيد لصالح الزبون: ${has}`, { w: 600 }); if (!owes && !has) d.text('الحساب مسكّر بالكامل', { w: 600 });
  d.y += 110; d.t('التوقيع', M + 180, d.y, { a: 'center', c: GREY }); d.g.fillStyle = INK; d.g.fillRect(M, d.y + 70, 360, 1.5); return d.done();
}
export async function statementPages(s, shop) {
  await ready(shop); const d = new Doc(shop, 'كشف حساب', [['من تاريخ', s.from ? dt(s.from) : 'البداية'], ['إلى تاريخ', dt(s.to)]]); d.party('السيد', s.customer.name, s.customer.phone);
for (const x of s.sections) {
    const c = x.currency, rows = x.rows.map((r) => [dt(r.date), (r.ref ? r.ref + '  ' : '') + r.text, r.debit ? A(r.debit, c) : '', r.credit ? A(r.credit, c) : '', A(r.balance, c)]); if (x.before) rows.unshift(['', 'رصيد قبل هالفترة', '', '', A(x.before, c)]);
    if (s.sections.length > 1 || c === 'USD') d.text(c === 'USD' ? 'الحساب بالدولار' : 'الحساب بالليرة السورية', { w: 700, size: 28 });
    d.table([{ h: 'التاريخ', x: W - M - 20 }, { h: 'البيان', x: 975, w: 385 }, { h: 'قيمة الشغل', x: 500, a: 'center' }, { h: 'المدفوع', x: 330, a: 'center' }, { h: `الرصيد ${UN(c)}`, x: M + 20, a: 'left', b: 1 }], rows);
    d.total(x.balance >= 0 ? 'إجمالي المطلوب' : 'رصيد لصالح الزبون', SYP(Math.abs(x.balance), c), true); d.y += 16;
  }
  return d.done();
}
export async function reportPages(r, shop) {
  await ready(shop); const d = new Doc(shop, 'تقرير', [['من تاريخ', dt(r.from)], ['إلى تاريخ', dt(r.to)]]); d.y += 10;
  const two = [{ h: 'البند', x: W - M - 20, w: 600, b: 1 }, { h: 'ل.س', x: M + 20, a: 'left', b: 1 }];
  d.table(two, [['المبيعات', n(r.sales)], ['مصاريف الشغل', n(r.expenses)], ['الربح', n(r.profit)], ['السحب الشخصي', n(r.drawn)], ['شراء أصول', n(r.invested)], ['الباقي بعد السحب والأصول', n(r.left_after)], ['المقبوض من الزباين', n(r.received)], ['بالصندوق اليوم، سوري', n(r.cash.SYP)], ['بالصندوق اليوم، دولار', SYP(r.cash.USD, 'USD')], ['ديون الزباين اليوم', n(r.receivable)]]);
  if (r.categories.length) d.table([{ ...two[0], h: 'المصاريف حسب النوع' }, two[1]], r.categories.map((c) => [c.category, n(c.total)]));
  if (r.customers.length) d.table([{ ...two[0], h: 'أكتر الزباين شغل' }, two[1]], r.customers.map((c) => [c.name, n(c.total)])); return d.done();
}
export async function weekPages(w, shop) {
  await ready(shop); const d = new Doc(shop, 'حساب الأسبوع', [['من السبت', dt(w.from)], ['إلى الجمعة', dt(w.to)]]); d.y += 10;
const hasUsd = w.opening.USD || w.closing.USD || w.items.some((i) => i.kind === 'fx' || i.currency === 'USD'), box = (b) => n(b.SYP) + (hasUsd ? `  |  ${SYP(b.USD, 'USD')}` : ''), one = (v, c) => (c === 'USD' ? SYP(v, c) : n(v));
  const rows = [['', 'الصندوق أول الأسبوع', '', '', box(w.opening)]]; let c = { ...w.opening };
  for (const i of w.items) {
    let a = '', b = ''; if (i.kind === 'fx') { const k = i.direction === 'sell' ? 1 : -1; c = { SYP: c.SYP + k * i.syp, USD: c.USD - k * i.usd }; a = k > 0 ? n(i.syp) : SYP(i.usd, 'USD'); b = k > 0 ? SYP(i.usd, 'USD') : n(i.syp); }
    else { c = { ...c, [i.currency]: c[i.currency] + (i.kind === 'in' ? i.amount : -i.amount) }; if (i.kind === 'in') a = one(i.amount, i.currency); else b = one(i.amount, i.currency); }
    rows.push([dt(i.date), `${i.title}، ${i.note}`, a, b, box(c)]);
  }
  d.table([{ h: 'التاريخ', x: W - M - 20 }, { h: 'البيان', x: 985, w: 300 }, { h: 'داخل', x: 600, a: 'center' }, { h: 'طالع', x: 450, a: 'center' }, { h: hasUsd ? 'الصندوق ل.س | $' : 'الصندوق', x: M + 20, a: 'left', b: 1 }], rows);
  d.total('الصندوق آخر الأسبوع', SYP(w.closing.SYP), true); if (hasUsd) d.total('ومعه دولار', SYP(w.closing.USD, 'USD'), true);
  d.total('مجموع الداخل (ل.س)', n(w.received)); d.total('مجموع الطالع (ل.س)', n(w.spent)); d.total('شغل الأسبوع (ل.س)', n(w.sales)); if (hasUsd) d.text('المجاميع محسوبة بالليرة، والدولار على سعر يوم كل عملية.', { c: GREY, size: 22 }); return d.done();
}
export function toPdf(pages) {
  const enc = new TextEncoder(), parts = [], off = []; let len = 0; const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; }, obj = (k, f) => { off[k] = len; put(`${k} 0 obj\n`); f(); put('\nendobj\n'); };
  put('%PDF-1.4\n'); obj(1, () => put('<</Type/Catalog/Pages 2 0 R>>')); obj(2, () => put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`));
  pages.forEach((c, i) => { const a = 3 + i * 3, j = Uint8Array.from(atob(c.toDataURL('image/jpeg', .92).split(',')[1]), (x) => x.charCodeAt(0)), s = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';
    obj(a, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${a + 1} 0 R>>>>/Contents ${a + 2} 0 R>>`)); obj(a + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>stream\n`); put(j); put('\nendstream'); }); obj(a + 2, () => put(`<</Length ${s.length}>>stream\n${s}\nendstream`)); });
  const x = len, k = off.length; put(`xref\n0 ${k}\n0000000000 65535 f \n` + off.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${k}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(parts, { type: 'application/pdf' });
}
// Cost sheets: for the owner (every cost and the profit) or for the customer (only prices). list: results of costOf.
const U = (v) => (v == null ? '' : `${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`);
export async function costPages(list, shop, { client = false, today }) {
  await ready(shop); const d = new Doc(shop, docTitle(client), [['التاريخ', dt(today)], ['عدد الموديلات', String(list.length)]]); d.y += 10;
  const allRates = list.every((x) => x.rate), sum = (k) => list.reduce((s, x) => s + x[k], 0), sumU = (k) => (allRates ? list.reduce((s, x) => s + x.usd_of[k], 0) : null);
  if (client) {
    d.table([{ h: 'الموديل', x: W - M - 20, w: 330, b: 1 }, { h: 'العدد', x: 735, a: 'center' }, { h: 'سعر القطعة ل.س', x: 590, a: 'center' }, { h: 'سعر القطعة $', x: 430, a: 'center' }, { h: 'المجموع ل.س', x: M + 20, a: 'left', b: 1 }],
      list.map((x) => [x.name, qtyf(x.pcs), n(x.price), U(x.usd_of.price), n(x.total_price)]));
    d.total('المجموع', `${n(sum('total_price'))} ل.س`, true); if (allRates) d.total('بالدولار', U(sumU('total_price')), true);
  } else {
    d.table([{ h: 'الموديل', x: W - M - 20, w: 220, b: 1 }, { h: 'العدد', x: 860, a: 'center' }, { h: 'تكلفة القطعة', x: 730, a: 'center' }, { h: 'سعر البيع', x: 560, a: 'center' }, { h: 'سعر البيع $', x: 400, a: 'center' }, { h: 'ربح الكمية', x: M + 20, a: 'left', b: 1 }],
      list.map((x) => [x.name, qtyf(x.pcs), n(x.cost), n(x.price), U(x.usd_of.price), n(x.total_profit)]));
    d.total('مبيع الكمية كلها', `${n(sum('total_price'))} ل.س`); if (allRates) d.total('وبالدولار', U(sumU('total_price')));
    d.total('ربح الكمية كلها', `${n(sum('total_profit'))} ل.س`, true); if (allRates) d.total('وبالدولار', U(sumU('total_profit')), true);
    for (const x of list) {
      d.y += 20; d.room(420); d.text(`${x.name}  (${qtyf(x.pcs)} قطعة)`, { w: 700, size: 32 }); d.y += 6;
      const r = (label, v) => [label, n(v), U(x.rate ? v / x.rate : null)];
      d.table([{ h: 'البند', x: W - M - 20, w: 560, b: 1, ar: 1 }, { h: 'للقطعة ل.س', x: 430, a: 'center' }, { h: 'للقطعة $', x: M + 20, a: 'left' }],
        [r(clothText(x), x.cloth), ...x.parts.map((p) => r(p.name, p.syp)), r('تكلفة القطعة', x.cost), ['نسبة الربح', `${qtyf(x.margin)}%`, ''], r('ربح القطعة', x.profit)]);
      d.total('سعر البيع المقترح', `${n(x.price)} ل.س`, true); if (x.rate) d.total('وبالدولار', U(x.usd_of.price), true);
    }
  }
  const rates = [...new Set(list.filter((x) => x.rate).map((x) => n(x.rate)))]; d.y += 10; if (rates.length) d.text(`الدولار محسوب على سعر ${rates.join(' و ')} ل.س`, { c: GREY, size: 22 });
  return d.done();
}
