// Branded pickers. The real <select> and date field stay in the form and keep the value; only what people see and tap is replaced.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const show = (d) => d.split('-').reverse().join('/'), p2 = (n) => String(n).padStart(2, '0');
export const MONTHS = ['كانون التاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين التاني', 'كانون الأول'];
function pop(title, cls, html) {
  const d = document.createElement('dialog'); d.className = 'pick ' + cls; d.setAttribute('aria-label', title); d.innerHTML = html; document.body.append(d);
  d.addEventListener('close', () => d.remove()); d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) d.close(); }); d.showModal(); return d;
}
const titleOf = (el) => el.closest('label')?.querySelector('span')?.textContent || el.getAttribute('aria-label') || '';
const fire = (el) => { for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true })); };
function hook(el, refresh) {        // keep the visible button right when code sets the value
  const p = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value'); Object.defineProperty(el, 'value', { configurable: true, get() { return p.get.call(this); }, set(v) { p.set.call(this, v); refresh(); } });
}
function front(el, icon) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pk'; b.setAttribute('aria-haspopup', 'dialog'); b.innerHTML = `<span class="v"></span><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>`; el.before(b); el.classList.add('nat'); el.tabIndex = -1; return b; }

function select(el) {
  const b = front(el, 'M6 9l6 6 6-6'), refresh = () => { const o = el.selectedOptions[0]; b.firstChild.textContent = o?.textContent || ''; b.classList.toggle('ph', !o || !o.value); };
  hook(el, refresh); new MutationObserver(refresh).observe(el, { childList: true }); refresh();
  b.addEventListener('click', (e) => {
    e.preventDefault(); const opts = [...el.options], t = titleOf(el), many = opts.length > 8;
    const d = pop(t, 'opts', `<div class="ph3"><h3>${esc(t)}</h3><button type="button" class="ib" data-x aria-label="إغلاق">✕</button></div><div class="tape2"></div>${many ? '<div class="find"><input type="search" placeholder="دوّر…" aria-label="بحث"></div>' : ''}<div class="ol" role="listbox">${opts.map((o, i) => `<button type="button" role="option" aria-selected="${o.selected}" data-i="${i}" ${o.value === 'new' || o.value === '+' ? 'class="add"' : ''}>${esc(o.textContent)}</button>`).join('')}</div>`);
    const items = [...d.querySelectorAll('[data-i]')]; (d.querySelector('[aria-selected=true]') || items[0])?.focus();
    d.querySelector('input')?.addEventListener('input', (x) => items.forEach((i) => { i.hidden = !i.textContent.includes(x.target.value.trim()); }));
    d.addEventListener('keydown', (x) => { const k = { ArrowDown: 1, ArrowUp: -1 }[x.key]; if (!k) return; x.preventDefault(); const v = items.filter((i) => !i.hidden); v[(v.indexOf(document.activeElement) + k + v.length) % v.length]?.focus(); });
    d.addEventListener('click', (x) => { const i = x.target.closest('[data-i]'); if (!i) return; d.close(); el.value = opts[i.dataset.i].value; el.selectedIndex = Number(i.dataset.i); refresh(); b.focus(); fire(el); });
  });
}
function date(el) {
  const b = front(el, 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5'), refresh = () => { b.firstChild.textContent = el.value ? show(el.value) : 'اختار التاريخ'; b.firstChild.classList.toggle('num', !!el.value); b.classList.toggle('ph', !el.value); }; hook(el, refresh); refresh();
  b.addEventListener('click', (e) => {
    e.preventDefault(); const n = new Date(), today = `${n.getFullYear()}-${p2(n.getMonth() + 1)}-${p2(n.getDate())}`; let [y, m] = (el.value || (el.max && el.max < today ? el.max : today)).split('-').map(Number), years = false;
    const d = pop(titleOf(el) || 'التاريخ', 'cal', '<div class="c"></div>'), box = d.firstChild, off = (x) => (el.max && x > el.max) || (el.min && x < el.min);
    const draw = () => {
      const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 1) % 7, len = new Date(Date.UTC(y, m, 0)).getUTCDate();
      box.innerHTML = `<div class="ch"><button type="button" data-m="-1" aria-label="الشهر الماضي">›</button><button type="button" data-y>${years ? 'اختار الشهر' : MONTHS[m - 1]} <span class="num">${y}</span></button><button type="button" data-m="1" aria-label="الشهر الجاي">‹</button></div><div class="tape2"></div>` +
        (years ? `<div class="mg">${MONTHS.map((t, i) => `<button type="button" data-mo="${i + 1}" aria-pressed="${i + 1 === m}">${t}</button>`).join('')}</div>` : `<div class="cg">${['سبت', 'أحد', 'اتنين', 'تلاتا', 'أربعا', 'خميس', 'جمعة'].map((t) => `<b>${t}</b>`).join('')}${'<i></i>'.repeat(lead)}${Array.from({ length: len }, (_, i) => { const x = `${y}-${p2(m)}-${p2(i + 1)}`; return `<button type="button" data-d="${x}" aria-label="${show(x)}" ${x === el.value ? 'aria-pressed="true"' : ''} class="${x === today ? 'now' : ''}" ${off(x) ? 'disabled' : ''}>${i + 1}</button>`; }).join('')}</div>`) +
        `<div class="cf"><button type="button" class="btn" data-d="${today}" ${off(today) ? 'disabled' : ''}>اليوم</button><button type="button" class="btn" data-x>إغلاق</button></div>`;
    };
    draw(); (box.querySelector('[aria-pressed=true]') || box.querySelector('.now'))?.focus();
    box.addEventListener('click', (x) => { const t = x.target.closest('button'); if (!t) return; const s = t.dataset;
      if (s.m) { if (years) y += Number(s.m); else { m += Number(s.m); if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } } draw(); } else if ('y' in s) { years = !years; draw(); } else if (s.mo) { m = Number(s.mo); years = false; draw(); } else if (s.d) { d.close(); el.value = s.d; b.focus(); fire(el); } });
    box.addEventListener('keydown', (x) => { const k = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 7, ArrowUp: -7 }[x.key], cur = document.activeElement?.dataset?.d; if (!k || !cur || !document.activeElement.closest('.cg')) return; x.preventDefault(); const t = new Date(cur + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); const nx = t.toISOString().slice(0, 10); if (off(nx)) return; [y, m] = nx.split('-').map(Number); draw(); box.querySelector(`.cg [data-d="${nx}"]`)?.focus(); });
  });
}
const dress = (r) => { for (const el of r.querySelectorAll('select:not(.nat),input[type=date]:not(.nat)')) (el.tagName === 'SELECT' ? select : date)(el); };
new MutationObserver((l) => { for (const x of l) for (const n of x.addedNodes) if (n.nodeType === 1 && n.parentNode) dress(n.parentNode); }).observe(document.body, { childList: true, subtree: true }); dress(document);
