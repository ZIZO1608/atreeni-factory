import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { costOf, costWorkbook } from '../public/cost.js';

const jacket = { name: 'جاكيت', kg: 12, pcs: 100, usd: 4.5, rate: 14700, c0: 9000, c1: 1500, c2: 0, c3: 0, c4: 2000, c5: 0, c6: 0, c7: 500, margin: 20 };
test('cost: pounds and dollars agree, profit is price minus cost', () => {
  const c = costOf(jacket);
  assert.equal(Math.round(c.cloth), 7938);                       // 12 kg × 4.5 $ × 14,700 ÷ 100 pieces
  assert.equal(Math.round(c.cost), 7938 + 9000 + 1500 + 2000 + 500);
  assert.equal(Math.round(c.price), Math.round(c.cost * 1.2));
  assert.equal(c.usd_of.cost.toFixed(4), (c.cost / 14700).toFixed(4));
  assert.equal(Math.round(c.total_profit), Math.round((c.price - c.cost) * 100));
  assert.deepEqual(c.parts.map((p) => p.name), ['قص وخياطة', 'أمبلاج', 'سحابات', 'مصاريف تانية']);
});
test('cost: no rate means no dollar figures, not wrong ones', () => {
  const c = costOf({ ...jacket, rate: 0, usd: 0 }); assert.equal(c.usd_of.price, null); assert.equal(c.cloth, 0);
});
test('cost: the Excel file is a valid zip with the logo and every model', () => {
  const list = [costOf(jacket), costOf({ ...jacket, name: 'هودي', pcs: 50, margin: 30 })];
  const shop = { shop_name: 'Atreeni Factory', owner: 'جوزيف عتريني', phone: '0999', address: 'حلب', invoice_footer: 'شكراً' };
  for (const client of [false, true]) {
    const b = costWorkbook(list, shop, { client, today: '2026-12-21', logo: { png: fs.readFileSync('public/logo.png'), w: 1320, h: 1420 } });
    assert.equal(Buffer.from(b.slice(0, 4)).toString('hex'), '504b0304');
    const s = Buffer.from(b).toString('utf8'); assert.ok(s.includes('xl/media/logo.png')); assert.ok(s.includes('هودي')); assert.equal(s.includes('تكلفة القطعة'), !client);
    if (process.env.XLSX_OUT) fs.writeFileSync(`${process.env.XLSX_OUT}/${client ? 'client' : 'full'}.xlsx`, b);
  }
});
