import { addDays } from './engine.js';
// Invented names and numbers, for showing the system only.
export function seedDemo(core, t) {
  const h = (m, p, b) => core.handle(m, p, {}, b), d = (n) => addDays(t, n);
  h('PUT', '/settings', { opening_cash: 1500000, opening_cash_usd: 200 }); h('POST', '/rate', { rate: 14700, mode: 'auto' });
  const C = [['محل النور', '0900000001', 0], ['أبو كريم للألبسة', '0900000002', 450000], ['بوتيك ليان', '0900000003', 0], ['شركة الريم', '0900000004', 0], ['سامر', '', 0], ['معرض الياسمين', '0900000006', 0]]
    .map(([name, phone, opening_balance]) => h('POST', '/customers', { name, phone, opening_balance }).id);
  for (const [name, price] of [['خياطة هودي', 7500], ['تفصيل هودي', 2000], ['خياطة بنطلون', 8500], ['تفصيل بنطلون', 2000], ['خياطة بلوزة', 7500], ['خياطة جاكيت', 15000], ['خياطة بيجاما', 12000], ['عراوي', 300], ['أمبلاج', 1500]]) h('POST', '/work-types', { name, price });
  const inv = (c, issue, due, lines, paid_now = 0, currency = 'SYP') => h('POST', '/invoices', { customer_id: C[c], issue_date: d(issue), due_date: d(due), paid_now, currency, lines: lines.map(([description, qty, unit_price]) => ({ description, qty, unit_price })) });
  inv(0, -40, -30, [['خياطة هودي', 158, 7500], ['تفصيل هودي', 158, 2000]], 1000000);
  inv(1, -33, -23, [['خياطة بنطلون', 105, 8500], ['تفصيل بنطلون', 105, 2000]]);
  inv(3, -26, -12, [['خياطة جاكيت', 90, 15000]], 600000);
  inv(0, -18, -4, [['خياطة بلوزة', 236, 7500], ['عراوي', 236, 300]], 800000);
  inv(2, -11, -2, [['خياطة بيجاما', 64, 12000], ['أمبلاج', 64, 1500]], 300000);
  inv(4, -6, 8, [['خياطة بنطلون', 48, 8500]], 408000);
  inv(0, -3, 11, [['خياطة جاكيت', 75, 15000], ['أمبلاج', 75, 1500]], 500000);
  inv(5, -1, 13, [['خياطة هودي', 120, 7500], ['تفصيل هودي', 120, 2000]]);
  inv(3, -10, 4, [['خياطة جاكيت', 60, 1.75], ['تفصيل جاكيت', 60, 0.35]], 50, 'USD');
  const pay = (c, amount, n, notes = '') => h('POST', '/payments', { customer_id: C[c], amount, paid_on: d(n), notes });
  pay(0, 501000, -28, 'دفعة تانية'); pay(1, 900000, -20); pay(1, 652500, -9); pay(3, 400000, -8, 'دفعة تانية');
  h('POST', '/exchanges', { direction: 'sell', usd: 100, syp: 1470000, day: d(-4) });
  const W = [['عامل ١', 10800], ['عامل ٢', 10800], ['عاملة ٣', 11700]].map(([name, hourly_rate]) => h('POST', '/workers', { name, hourly_rate }).id);
  const M = (name, unit, low, on_hand) => h('POST', '/materials', { name, unit, low, on_hand }).id, mats = { فليس: M('قماش فليس', 'كغ', 5, 0), خيط: M('خيط بوليستر', 'بكرة', 10, 0), سحاب: M('سحاب 20 سم', 'قطعة', 100, 60) };
  const buy = (n, category, material_id, material_qty, amount, supplier) => h('POST', '/expenses', { spent_on: d(n), category, material_id, material_qty, amount, supplier });
  const ex = (n, category, description, amount, worker_id) => h('POST', '/expenses', { spent_on: d(n), category, description, amount, worker_id });
  for (let n = -13; n <= 0; n++) if (new Date(d(n) + 'T12:00:00Z').getUTCDay() !== 5) W.forEach((w, i) => h('POST', '/attendance', { worker_id: w, day: d(n), hours: (n + i) % 4 === 0 ? 8 : 9 }));
  W.forEach((w) => ex(-6, '', '', 500000, w));
  ex(-30, 'أجور', 'أجور أسبوعية', 900000); buy(-24, 'خيطان', mats.خيط, 24, 120000, 'محل الخيطان'); ex(-21, 'أمبير وكهربا', 'أمبير', 280000); ex(-15, 'مواد تانية', 'مطاط', 250000);
  ex(-12, 'تفصيل وشغل خارجي', 'تفصيل برا', 330000); ex(-7, 'أمبير وكهربا', 'أمبير', 280000); ex(-5, 'سحب شخصي', 'سحب', 300000); ex(-2, 'مواد تانية', 'سحابات', 95000);
  buy(-10, 'قماش', mats.فليس, 20, 520000, 'تاجر القماش'); h('POST', `/materials/${mats.فليس}/move`, { kind: 'use', qty: 11.5, day: d(-6), note: 'طلبية هودي' }); h('POST', `/materials/${mats.خيط}/move`, { kind: 'use', qty: 9, day: d(-8) }); h('POST', '/expenses', { spent_on: d(-9), category: 'أصول', description: 'ماكينة أوفر', amount: 120, currency: 'USD' });
  for (const [name, qty, value, n] of [['ماكينة درزة', 4, 1200, -900], ['ماكينة حبكة', 2, 900, -700], ['مكواية بخار', 1, 150, -400], ['طاولة قص', 1, 200, -900]]) h('POST', '/assets', { name, qty, value, currency: 'USD', bought_on: d(n) });
  const ord = (c, title, qty, due, stage) => { const o = h('POST', '/orders', { customer_id: C[c], title, qty, due_date: d(due) }); if (stage) h('POST', `/orders/${o.id}/stage`, { stage }); };
  ord(5, 'هودي شتوي', 140, 1, 3); ord(0, 'جاكيت مبطن', 96, 4, 2); ord(2, 'بيجاما ولادي', 72, 7, 1); ord(3, 'بنطلون كارغو', 110, 12, 0);
}
