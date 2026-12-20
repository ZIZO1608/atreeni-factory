import express from 'express'; import { openDb } from './db.js'; import * as webpushNs from 'web-push';
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { createCore, AppError } from './core/engine.js'; import { seedDemo } from './core/demo-data.js';

const webpush = webpushNs.default ?? webpushNs;
const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.DATA_DIR || path.join(here, 'data'), TZ = process.env.APP_TZ || 'Asia/Damascus', PASSWORD = process.env.APP_PASSWORD || '';
if (PASSWORD.length < 8) { console.error('APP_PASSWORD is missing or shorter than 8 characters. Set it and start again.'); process.exit(1); }
fs.mkdirSync(path.join(DATA, 'backups'), { recursive: true });
const db = openDb(path.join(DATA, 'atreeni.db'));
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset' });
const clock = () => { const n = new Date(), p = Object.fromEntries(fmt.formatToParts(n).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), iso: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${p.timeZoneName.slice(3) || 'Z'}` }; };   // written in the workshop's own time, so a date shown after midnight is right
const core = createCore(db, clock);
const log = (event, extra = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...extra }));
if (process.env.DEMO === '1' && !db.prepare('SELECT 1 FROM customers').get()) { seedDemo(core, clock().date); log('demo_seeded'); }

// ---------- sign-in: one owner, one password, long-lived signed cookie. Changing the password signs every device out.
db.exec('CREATE TABLE IF NOT EXISTS secrets (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
const secret = (k, make) => { const r = db.prepare('SELECT value FROM secrets WHERE key=?').get(k); if (r) return JSON.parse(r.value); const v = make(); db.prepare('INSERT INTO secrets VALUES (?,?)').run(k, JSON.stringify(v)); return v; };
const signKey = crypto.createHash('sha256').update(secret('cookie', () => crypto.randomBytes(32).toString('hex')) + '\0' + PASSWORD).digest();
const sign = (v) => crypto.createHmac('sha256', signKey).update(v).digest('base64url');
const same = (a, b) => { const h = (x) => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
const DAYS = 90;
const signedIn = (req) => { const m = /(?:^|;\s*)sid=(\d+)\.([\w-]+)/.exec(req.headers.cookie || ''); return !!m && Number(m[1]) > Date.now() && same(sign(m[1]), m[2]); };
const tries = new Map();

const vapid = secret('vapid', () => webpush.generateVAPIDKeys());
webpush.setVapidDetails(process.env.PUSH_CONTACT || 'mailto:admin@example.com', vapid.publicKey, vapid.privateKey);
async function push(n) {
  const subs = db.prepare('SELECT * FROM push_subs').all(); let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try { await webpush.sendNotification(JSON.parse(s.sub), JSON.stringify(n), { TTL: 86400, timeout: 15000 }); sent++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) db.prepare('DELETE FROM push_subs WHERE endpoint=?').run(s.endpoint); else log('push_failed', { status: e.statusCode || null, message: e.message }); }
  }));
  return { devices: subs.length, sent };
}
// ---------- dollar price service. The key is read from the environment and only ever sent from here to that service.
const R = { url: process.env.RATE_API_URL || '', key: process.env.RATE_API_KEY || '', header: process.env.RATE_API_HEADER || 'Authorization', field: process.env.RATE_API_FIELD || 'rate', times: Number(process.env.RATE_MULTIPLIER || 1), every: Math.max(5, Number(process.env.RATE_EVERY_MINUTES || 60)) * 6e4 };
let nextRate = 0, rateLast = null;
const Why = (ar, en) => Object.assign(new Error(en), { ar });
// what the owner sees on the rate page: why the last try worked or not. The key itself is never included.
const rateStatus = () => { let host = ''; try { host = new URL(R.url).host; } catch { /* shown as not set */ } return { configured: !!R.url, host, field: R.field, header: R.header, has_key: !!R.key, multiplier: R.times, every_minutes: R.every / 6e4, last: rateLast }; };
async function refreshRate() {
  if (!R.url) throw new AppError('خدمة سعر الدولار مو مربوطة لسه: RATE_API_URL فاضي بـ Coolify. اكتب السعر بإيدك لهلق');
  const at = clock().iso;
  try {
    let u; try { u = new URL(R.url); } catch { throw Why('رابط الخدمة RATE_API_URL مو مكتوب صح', 'bad RATE_API_URL'); }
    if (u.protocol !== 'https:' && u.hostname !== 'localhost') throw Why('رابط الخدمة لازم يبلش بـ https://', 'RATE_API_URL must be https');
    let r; try { r = await fetch(u, { headers: { Accept: 'application/json', ...(R.key ? { [R.header]: R.header.toLowerCase() === 'authorization' ? `Bearer ${R.key}` : R.key } : {}) }, redirect: 'manual', signal: AbortSignal.timeout(15000) }); }
    catch (e) { throw Why(e.name === 'TimeoutError' ? 'الخدمة ما ردّت خلال 15 ثانية' : `ما قدر السيرفر يوصل للخدمة (${u.host})`, e.message); }
    if (r.status >= 300 && r.status < 400) throw Why(`الرابط عم يحوّل لرابط تاني${r.headers.get('location') ? `: ${r.headers.get('location')}` : ''}. حط الرابط النهائي بـ RATE_API_URL`, `redirect ${r.status}`);
    if (r.status === 401 || r.status === 403) throw Why(`الخدمة رفضت المفتاح (${r.status}). تأكد من RATE_API_KEY، ومن RATE_API_HEADER (هلق: ${R.header})`, `HTTP ${r.status}`);
    if (!r.ok) throw Why(`الخدمة ردّت بخطأ ${r.status}`, `HTTP ${r.status}`);
    const body = await r.text(); let data, v;
    try { data = JSON.parse(body); } catch { if (/^\s*"?[\d.,]+"?\s*$/.test(body)) v = body.replace(/"/g, ''); else throw Why(`الجواب مو JSON. أوله: ${body.slice(0, 80)}`, 'not json'); }
    if (v === undefined) v = typeof data === 'number' || typeof data === 'string' ? data : R.field.split('.').reduce((o, k) => o?.[k], data);
    const raw = Number(String(v ?? '').replace(/,/g, '')), num = raw * R.times;
    if (!(raw > 0)) {
      const keys = (o, p = '', d = 0) => (o && typeof o === 'object' && d < 3 ? Object.entries(o).flatMap(([k, x]) => (x && typeof x === 'object' ? keys(x, p + k + '.', d + 1) : [`${p}${k}=${String(x).slice(0, 20)}`])) : []);
      throw Why(`ما لقينا رقم بمكان "${R.field}". هاد اللي إجا بالجواب: ${keys(data).slice(0, 12).join('، ') || body.slice(0, 80)}. حط المكان الصح بـ RATE_API_FIELD`, `no number at "${R.field}"`);
    }
    const out = core.receiveRate(num); for (const n of out.notices) await push(n); log('rate', { rate: num, applied: out.applied, reason: out.reason });
    const msg = out.applied ? `وصل السعر ${num.toLocaleString('en-US')} وانحفظ` : out.reason === 'manual' ? `وصل السعر ${num.toLocaleString('en-US')} بس التحديث محطوط "بإيدي بس". غيّره لـ "لحاله من الإنترنت" واحفظ` : `وصل السعر ${num.toLocaleString('en-US')} بس بعيد أكتر من 25% عن المسجل ${out.last.toLocaleString('en-US')}. إذا صح، اكتبه بإيدك مرة. وإذا الخدمة بالليرة الجديدة حط RATE_MULTIPLIER = 100`;
    rateLast = { at, ok: out.applied, rate: num, message: msg }; return { applied: out.applied, message: msg };
  } catch (e) {
    rateLast = { at, ok: false, message: e.ar || 'صار خطأ وما قدرنا نجيب السعر' }; log('rate_failed', { message: e.message });
    throw new AppError(`ما وصل سعر الدولار: ${rateLast.message}`, 502);
  }
}
async function tick() {
  if (R.url && Date.now() >= nextRate) { nextRate = Date.now() + R.every; await refreshRate().catch(() => {}); }
  try {
    const made = [...core.runNotices(), ...(R.url ? core.rateStale() : [])];
    const late = made.filter((n) => n.kind === 'late'), rest = made.filter((n) => n.kind !== 'late');
    if (late.length > 3) rest.unshift({ kind: 'late', title: `${late.length} فواتير متأخرة`, body: 'افتح التنبيهات لتشوف مين لازم يدفع', url: '#/notifications' }); else rest.unshift(...late);
    for (const n of rest) await push(n);
    const b = path.join(DATA, 'backups', `${clock().date}.db`);
    if (!fs.existsSync(b)) {
      await db.backup(b + '.tmp'); fs.renameSync(b + '.tmp', b); log('backup_done');
      for (const f of fs.readdirSync(path.dirname(b)).filter((f) => /^\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -30)) fs.unlinkSync(path.join(path.dirname(b), f));
    }
  } catch (e) { log('tick_failed', { message: e.message, stack: e.stack }); }
}

const app = express(); app.disable('x-powered-by'); app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.set({ 'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000'); next();
});
app.get('/healthz', (req, res) => { db.prepare('SELECT 1').get(); res.json({ ok: true }); });
app.use('/api', express.json({ limit: '600kb' }), (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'GET' && !req.is('json')) return res.status(415).json({ error: 'طلب مو مقبول' });   // blocks cross-site form posts
  next();
});
app.post('/api/login', (req, res) => {
  const now = Date.now(), t = tries.get(req.ip) || { n: 0, until: 0 };
  if (t.until > now) return res.status(429).json({ error: 'محاولات كتيرة، جرّب بعد ربع ساعة' });
  if (!same(req.body?.password ?? '', PASSWORD)) { t.n++; if (t.n >= 8) { t.until = now + 9e5; t.n = 0; } if (tries.size > 5000) tries.clear(); tries.set(req.ip, t); log('login_failed', { ip: req.ip }); return res.status(401).json({ error: 'كلمة السر غلط' }); }
  tries.delete(req.ip); const exp = String(now + DAYS * 864e5);
  res.cookie('sid', `${exp}.${sign(exp)}`, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: DAYS * 864e5, encode: String }).json({ ok: true });
});
app.use('/api', (req, res, next) => (signedIn(req) ? next() : res.status(401).json({ error: 'سجّل دخول', login: true })));
app.post('/api/logout', (req, res) => res.clearCookie('sid', { httpOnly: true, sameSite: 'strict', secure: req.secure }).json({ ok: true }));
app.get('/api/push/key', (req, res) => res.json({ key: vapid.publicKey }));
app.post('/api/push/subscribe', (req, res) => {
  const s = req.body; let u; try { u = new URL(s.endpoint); } catch { /* handled below */ }
  if (!u || u.protocol !== 'https:' || !s.keys?.p256dh || !s.keys?.auth) return res.status(400).json({ error: 'اشتراك الإشعارات مو مظبوط' });
  db.prepare('INSERT INTO push_subs VALUES (?,?,?) ON CONFLICT (endpoint) DO UPDATE SET sub=excluded.sub').run(s.endpoint, JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }), clock().iso); res.json({ ok: true });
});
app.post('/api/push/test', async (req, res) => res.json(await push({ title: 'الإشعارات شغّالة', body: 'هيك رح توصلك التذكيرات', url: '#/notifications' })));
app.post('/api/rate/refresh', async (req, res) => res.json(await refreshRate()));
app.get('/api/rate/status', (req, res) => res.json(rateStatus()));
app.get('/api/backup', async (req, res, next) => {
  const f = path.join(DATA, `download-${crypto.randomUUID()}.db`);
  try { await db.backup(f); const c = openDb(f); c.exec('PRAGMA journal_mode = DELETE; DROP TABLE secrets; DELETE FROM push_subs; VACUUM'); c.close(); res.download(f, `atreeni-${clock().date}.db`, () => fs.rm(f, () => {})); } catch (e) { fs.rm(f, () => {}); next(e); }
});
app.use('/api', (req, res) => res.json(core.handle(req.method, req.path, req.query, req.body)));
app.use(express.static(path.join(here, 'public'), { setHeaders: (res, f) => res.set('Cache-Control', /fonts|icons/.test(f) ? 'public, max-age=2592000' : 'no-cache') }));
app.use((err, req, res, next) => {
  if (err instanceof AppError) return res.status(err.status).json({ error: err.message });
  if (err.type?.startsWith('entity.')) return res.status(400).json({ error: 'طلب مو مقبول' });
  log('request_failed', { method: req.method, path: req.path, message: err.message, stack: err.stack }); res.status(500).json({ error: 'صار خطأ بالسيرفر، جرّب مرة تانية' });
});
const server = app.listen(Number(process.env.PORT || 3000), () => { log('started', { port: server.address().port }); tick(); });
const timer = setInterval(tick, 6e4);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { clearInterval(timer); server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); });
