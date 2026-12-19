'use strict';
// Amounts in words — Arabic (تفقيط) and English — for invoices, receipts and cheques.
// Same rules and output as scripts/amount_words.py (tested against each other).
//   const { amountInWords } = require('./amount-words');
//   amountInWords(250000, 'SYP', 'ar') → 'فقط مئتان وخمسون ألف ليرة سورية لا غير'
//   amountInWords(1250.5, 'USD', 'en') → 'One thousand two hundred fifty US dollars and fifty cents only'
// Works in Node and the browser (also as an ES module: export { amountInWords }).

const CURRENCIES = {
  SYP: { gender: 'f', decimals: 0,
    ar: { one: 'ليرة سورية', one_after: 'واحدة', two: 'ليرتان سوريتان', few: 'ليرات سورية', acc: 'ليرة سورية', gen: 'ليرة سورية' },
    en: ['Syrian pound', 'Syrian pounds'], sub: null },
  USD: { gender: 'm', decimals: 2,
    ar: { one: 'دولار أمريكي', one_after: 'واحد', two: 'دولاران أمريكيان', few: 'دولارات أمريكية', acc: 'دولاراً أمريكياً', gen: 'دولار أمريكي' },
    en: ['US dollar', 'US dollars'],
    sub: { gender: 'm', ar: { one: 'سنت', one_after: 'واحد', two: 'سنتان', few: 'سنتات', acc: 'سنتاً', gen: 'سنت' }, en: ['cent', 'cents'] } },
  EUR: { gender: 'm', decimals: 2,
    ar: { one: 'يورو', one_after: 'واحد', two: 'يوروان', few: 'يوروهات', acc: 'يورو', gen: 'يورو' },
    en: ['euro', 'euros'],
    sub: { gender: 'm', ar: { one: 'سنت', one_after: 'واحد', two: 'سنتان', few: 'سنتات', acc: 'سنتاً', gen: 'سنت' }, en: ['cent', 'cents'] } },
  SAR: { gender: 'm', decimals: 2,
    ar: { one: 'ريال سعودي', one_after: 'واحد', two: 'ريالان سعوديان', few: 'ريالات سعودية', acc: 'ريالاً سعودياً', gen: 'ريال سعودي' },
    en: ['Saudi riyal', 'Saudi riyals'],
    sub: { gender: 'f', ar: { one: 'هللة', one_after: 'واحدة', two: 'هللتان', few: 'هللات', acc: 'هللة', gen: 'هللة' }, en: ['halala', 'halalas'] } },
  AED: { gender: 'm', decimals: 2,
    ar: { one: 'درهم إماراتي', one_after: 'واحد', two: 'درهمان إماراتيان', few: 'دراهم إماراتية', acc: 'درهماً إماراتياً', gen: 'درهم إماراتي' },
    en: ['UAE dirham', 'UAE dirhams'],
    sub: { gender: 'm', ar: { one: 'فلس', one_after: 'واحد', two: 'فلسان', few: 'فلوس', acc: 'فلساً', gen: 'فلس' }, en: ['fils', 'fils'] } },
};

const ONES_M = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const ONES_F = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع'];
const TENS = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مائة', 'مئتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
const SCALES = [[1e9, ['مليار', 'ملياران', 'مليارا', 'مليارات', 'ملياراً']],
                [1e6, ['مليون', 'مليونان', 'مليونا', 'ملايين', 'مليوناً']],
                [1e3, ['ألف', 'ألفان', 'ألفا', 'آلاف', 'ألفاً']]];

function below100(n, fem) {
  const ones = fem ? ONES_F : ONES_M;
  if (n === 0) return '';
  if (n < 10) return ones[n];
  if (n === 10) return fem ? 'عشر' : 'عشرة';
  if (n < 20) {
    const u = n - 10;
    if (u === 1) return fem ? 'إحدى عشرة' : 'أحد عشر';
    if (u === 2) return fem ? 'اثنتا عشرة' : 'اثنا عشر';
    return `${ones[u]} ${fem ? 'عشرة' : 'عشر'}`;
  }
  const t = Math.floor(n / 10), u = n % 10;
  if (u === 0) return TENS[t];
  const first = u === 1 ? (fem ? 'إحدى' : 'واحد') : ones[u];
  return `${first} و${TENS[t]}`;
}

function triplet(n, fem, beforeNoun) {
  const h = Math.floor(n / 100), rest = n % 100, parts = [];
  if (h) parts.push(h === 2 && rest === 0 && beforeNoun ? 'مئتا' : HUNDREDS[h]);
  if (rest) parts.push(below100(rest, fem));
  return parts.join(' و');
}

function arabicNumber(n, fem = false) {
  if (n === 0) return 'صفر';
  const groups = [];
  let rem = n;
  for (const [value, [one, two, twoC, few, acc]] of SCALES) {
    const g = Math.floor(rem / value);
    rem = rem % value;
    if (!g) continue;
    const last = rem === 0;
    if (g === 1) groups.push(one);
    else if (g === 2) groups.push(last ? twoC : two);
    else if (g % 100 >= 3 && g % 100 <= 10 && g < 100) groups.push(`${triplet(g, false, true)} ${few}`);
    else if (g % 100 >= 11) groups.push(`${triplet(g, false, false)} ${last ? one : acc}`);
    else groups.push(`${triplet(g, false, true)} ${g % 100 >= 3 && g % 100 <= 10 ? few : one}`);
  }
  if (rem) groups.push(triplet(rem, fem, true));
  return groups.join(' و');
}

function arWithNoun(n, f, fem) {
  if (n === 1) return `${f.one} ${f.one_after}`;
  if (n === 2) return f.two;
  const words = arabicNumber(n, fem), r = n % 100;
  if (r >= 3 && r <= 10) return `${words} ${f.few}`;
  if (r >= 11) return `${words} ${f.acc}`;
  return `${words} ${f.gen}`;
}

const EN_ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function englishNumber(n) {
  if (n === 0) return 'zero';
  const b1000 = (x) => {
    const h = Math.floor(x / 100), r = x % 100, out = [];
    if (h) out.push(`${EN_ONES[h]} hundred`);
    if (r) out.push(r < 20 ? EN_ONES[r] : EN_TENS[Math.floor(r / 10)] + (r % 10 ? '-' + EN_ONES[r % 10] : ''));
    return out.join(' ');
  };
  const parts = [];
  for (const [v, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
    const g = Math.floor(n / v); n %= v;
    if (g) parts.push(`${b1000(g)} ${name}`);
  }
  if (n) parts.push(b1000(n));
  return parts.join(' ');
}

// exact decimal split without float drift: "1250.505" → whole 1250, frac 51 (2 decimals, half-up)
function split(amount, dec) {
  let s = typeof amount === 'number' ? amount.toFixed(Math.min(dec + 4, 10)) : String(amount).replace(/[,\s]/g, '');
  const [i, f = ''] = s.split('.');
  const frac = (f + '0'.repeat(dec + 1)).slice(0, dec + 1);
  let scaled = BigInt(i) * 10n ** BigInt(dec) + BigInt(frac.slice(0, dec) || '0');
  if (Number(frac[dec] || '0') >= 5) scaled += 1n;
  const base = 10n ** BigInt(dec);
  return dec ? [Number(scaled / base), Number(scaled % base)] : [Number(scaled), 0];
}

function amountInWords(amount, currency, lang = 'ar', wrap = true) {
  const cur = CURRENCIES[currency];
  if (!cur) {
    const [whole] = split(amount, 0);
    const words = (lang === 'ar' ? arabicNumber(whole) : englishNumber(whole)) + ` ${currency}`;
    return wrap ? (lang === 'ar' ? `فقط ${words} لا غير` : `${words[0].toUpperCase()}${words.slice(1)} only`) : words;
  }
  const [whole, frac] = split(amount, cur.decimals);
  if (lang === 'ar') {
    const parts = [];
    if (whole || !frac) parts.push(whole ? arWithNoun(whole, cur.ar, cur.gender === 'f') : `صفر ${cur.ar.gen}`);
    if (frac && cur.sub) parts.push(arWithNoun(frac, cur.sub.ar, cur.sub.gender === 'f'));
    const words = parts.join(' و');
    return wrap ? `فقط ${words} لا غير` : words;
  }
  const [one, many] = cur.en, parts = [];
  if (whole || !frac) parts.push(`${englishNumber(whole)} ${whole === 1 ? one : many}`);
  if (frac && cur.sub) parts.push(`${englishNumber(frac)} ${frac === 1 ? cur.sub.en[0] : cur.sub.en[1]}`);
  let words = parts.join(' and ');
  words = words[0].toUpperCase() + words.slice(1);
  return wrap ? `${words} only` : words;
}

export { amountInWords };
