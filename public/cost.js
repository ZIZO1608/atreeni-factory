// One place that turns a cost sheet into numbers, so the screen, the PDF and the Excel file always agree.
import { xlsx } from './xlsx.js';
export const PARTS = ['قص وخياطة', 'أمبلاج', 'طبع', 'اكسسوار', 'سحابات', 'عراوي', 'زرار', 'مصاريف تانية'];
const N = (x) => Number(x) || 0;

/** v: { name, kg, pcs, usd, rate, c0..c7, margin } → every amount in pounds, and in dollars when a rate is known */
export function costOf(v) {
  const kg = N(v.kg), pcs = N(v.pcs), usd = N(v.usd), rate = N(v.rate), margin = N(v.margin);
  const cloth = pcs ? (kg * usd * rate) / pcs : 0;
  const parts = PARTS.map((name, i) => ({ name, syp: N(v['c' + i]) })).filter((p) => p.syp);
  const cost = cloth + parts.reduce((s, p) => s + p.syp, 0), price = cost * (1 + margin / 100), profit = price - cost;
  const $ = (x) => (rate ? x / rate : null);
  return { name: String(v.name || '').trim() || 'بلا اسم', kg, pcs, usd, rate, margin, parts, cloth, cost, price, profit,
    total_cost: cost * pcs, total_price: price * pcs, total_profit: profit * pcs,
    usd_of: { cloth: $(cloth), cost: $(cost), price: $(price), profit: $(profit), total_cost: $(cost * pcs), total_price: $(price * pcs), total_profit: $(profit * pcs) } };
}

const dmy = (d) => d.split('-').reverse().join('/');
export const docTitle = (client) => (client ? 'عرض سعر' : 'حسبة تكلفة');
export const clothText = (c) => `قماش: ${c.kg} كغ، الكيلو بـ ${c.usd} دولار، على سعر ${Math.round(c.rate).toLocaleString('en-US')}، مقسوم على ${c.pcs} قطعة`;

/**
 * The same cost sheets as an Excel file. client: only what the customer should see (price per piece and totals), no costs or profit.
 * list: results of costOf. shop: the settings (shop_name, owner, phone, address, invoice_footer). logo: { png, w, h } or null.
 */
export function costWorkbook(list, shop, { client = false, logo = null, today }) {
  const c = (v, s) => ({ v, s }), syp = (v) => c(Math.round(v), 'syp'), usd = (v) => (v == null ? c('', 'usd') : c(v, 'usd'));
  const head = client ? ['الموديل', 'العدد', 'سعر القطعة ل.س', 'سعر القطعة $', 'المجموع ل.س', 'المجموع $']
    : ['الموديل', 'العدد', 'تكلفة القطعة ل.س', 'تكلفة القطعة $', 'سعر البيع ل.س', 'سعر البيع $', 'ربح الكمية ل.س', 'ربح الكمية $'];
  const n = head.length, last = String.fromCharCode(64 + n), rows = [], merges = [], line = (r, h) => { if (h) r.h = h; rows.push(r); return rows.length; };
  const wide = (r, k = 2) => merges.push(`${String.fromCharCode(64 + k + 1)}${r}:${last}${r}`);
  wide(line([null, null, c(docTitle(client), 'title')], 34)); wide(line([null, null, c(shop.shop_name, 'bold')]));
  wide(line([null, null, c([shop.owner, shop.phone].filter(Boolean).join('  ·  '), 'grey')])); wide(line([null, null, c(shop.address || '', 'grey')]));
  wide(line([null, null, c(`التاريخ ${dmy(today)}`, 'grey')])); line([], 14);
  line(head.map((h) => c(h, 'head')), 34);
  for (const x of list) line(client ? [c(x.name, 'bold'), c(x.pcs, 'qty'), syp(x.price), usd(x.usd_of.price), syp(x.total_price), usd(x.usd_of.total_price)]
    : [c(x.name, 'bold'), c(x.pcs, 'qty'), syp(x.cost), usd(x.usd_of.cost), syp(x.price), usd(x.usd_of.price), syp(x.total_profit), usd(x.usd_of.total_profit)], 24);
  const sum = (k) => list.reduce((s, x) => s + x[k], 0), sumU = (k) => (list.every((x) => x.rate) ? list.reduce((s, x) => s + x.usd_of[k], 0) : null);
  line([c('المجموع', 'tlabel'), c(sum('pcs'), 'tsyp'), ...(client ? [c('', 'tlabel'), c('', 'tlabel'), c(Math.round(sum('total_price')), 'tsyp'), c(sumU('total_price') ?? '', 'tusd')]
    : [c('', 'tlabel'), c('', 'tlabel'), c('', 'tlabel'), c('', 'tlabel'), c(Math.round(sum('total_profit')), 'tsyp'), c(sumU('total_profit') ?? '', 'tusd')])], 28);
  if (!client) {
    line([c('مبيع الكمية كلها', 'tlabel'), c('', 'tlabel'), c('', 'tlabel'), c('', 'tlabel'), c('', 'tlabel'), c('', 'tlabel'), c(Math.round(sum('total_price')), 'tsyp'), c(sumU('total_price') ?? '', 'tusd')], 28);
    for (const x of list) {
      line([], 14); const t = line([c(`${x.name}  (${x.pcs} قطعة)`, 'title')], 30); merges.push(`A${t}:${last}${t}`);
      line([c('البند', 'head'), c('للقطعة ل.س', 'head'), c('للقطعة $', 'head')], 28);
      const item = (label, v, s = 'text') => line([c(label, s), syp(v), usd(x.rate ? v / x.rate : null)]);
      item(clothText(x), x.cloth); for (const p of x.parts) item(p.name, p.syp);
      item('تكلفة القطعة', x.cost, 'bold'); line([c('نسبة الربح', 'text'), c(x.margin, 'pct'), c('', 'usd')]);
      line([c('سعر البيع المقترح', 'tlabel'), c(Math.round(x.price), 'tsyp'), c(x.usd_of.price ?? '', 'tusd')], 26);
      item('ربح القطعة', x.profit); item('ربح الكمية كلها', x.total_profit, 'bold');
    }
  }
  line([], 14); const rates = [...new Set(list.filter((x) => x.rate).map((x) => Math.round(x.rate).toLocaleString('en-US')))];
  if (rates.length) wide(line([c(`الدولار محسوب على سعر ${rates.join(' و ')} ل.س`, 'grey')]), 0);
  if (shop.invoice_footer) wide(line([c(shop.invoice_footer, 'grey')]), 0);
  return xlsx({ sheet: docTitle(client), title: `${docTitle(client)} ${shop.shop_name}`, rows, merges, logo, widths: client ? [30, 9, 17, 15, 18, 16] : [38, 9, 16, 14, 16, 14, 17, 15] });
}
