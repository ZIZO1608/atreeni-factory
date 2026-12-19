import { build } from 'esbuild'; import fs from 'node:fs';
const js = (await build({ entryPoints: ['demo/main.js'], bundle: true, minify: true, format: 'iife', write: false, platform: 'browser', external: ['fs', 'path', 'crypto', 'node:fs', 'node:crypto'], charset: 'utf8' })).outputFiles[0].text.replaceAll('</script', '<\\/script');
const b64 = (f) => fs.readFileSync(f).toString('base64');
const css = fs.readFileSync('public/styles.css', 'utf8').replace(/url\(fonts\/([^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${b64('public/fonts/' + f)})`);
fs.writeFileSync('demo/index.html', `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>Atreeni Factory، نسخة تجريبية</title>
<meta name="claude:search" content="نسخة تجريبية من سيستم ورشة خياطة على الموبايل. فواتير ودفعات وكشف حساب وطلبيات وأجور عمال وصندوق وتقارير وحاسبة تكلفة. الأسماء والأرقام وهمية.">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}
.demo{background:#f4c20d;color:#14181b;text-align:center;font-size:14px;font-weight:600;padding:8px 16px}</style></head>
<body><p class="demo">نسخة تجريبية. الأسماء والأرقام وهمية، واللي بتسجّله بينمسح لما تسكّر الصفحة.</p><main id="app"><p class="empty">عم يفتح…</p></main><div id="nav"></div>
<script>window.__logo="data:image/png;base64,${b64('public/logo.png')}"</script><script>${js}</script></body></html>`);
