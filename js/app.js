// Shell: unlock, navigation, routing, global search, theme, freshness.
import * as D from './data.js';
import { esc, $, el, errorBox, spinner, daysSince } from './ui.js';
import { prefs } from './store.js';

// ---------------------------------------------------------------- theme (before unlock, no data involved)
function applyTheme(t) { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
applyTheme(prefs.get('theme', null));
$('#theme-btn').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = cur === 'dark' ? 'light' : 'dark';
  applyTheme(next); prefs.set('theme', next);
});

// ---------------------------------------------------------------- views
// status: how complete the view is, driven by data presence (computed after unlock)
export const VIEWS = [
  { id: 'exec', letter: 'A', label: 'Executive', mod: 'exec' },
  { id: 'agreements', letter: 'B', label: 'Agreements', mod: 'agreements' },
  { id: 'deals', letter: 'B+', label: 'Deal explorer', mod: 'deals' },
  { id: 'sectors', letter: 'C', label: 'Sectors', mod: 'sectors' },
  { id: 'product', letter: 'D', label: 'Product / HS', mod: 'product' },
  { id: 'country', letter: 'E', label: 'Country', mod: 'country' },
  { id: 'screener', letter: 'F', label: 'Company screener', mod: 'screener' },
  { id: 'company', letter: 'G', label: 'Company page', mod: 'company' },
  { id: 'rivals', letter: 'H', label: 'Competitor countries', mod: 'rivals' },
  { id: 'competitors', letter: 'I', label: 'Global competitors', mod: 'competitors' },
  { id: 'scenario', letter: 'J', label: 'Scenarios', mod: 'scenario' },
  { id: 'negative', letter: 'K', label: 'Negative impact', mod: 'negative' },
  { id: 'quality', letter: 'L', label: 'Research & DQ', mod: 'quality' },
  { id: 'timeline', letter: 'M', label: 'Timeline & alerts', mod: 'timeline' },
  { id: 'watchlist', letter: 'N', label: 'Watchlist & thesis', mod: 'watchlist' },
  { id: 'sources', letter: 'O', label: 'Sources & method', mod: 'sources' },
];
function viewStatus(id) {
  const h = D.has;
  switch (id) {
    case 'agreements': case 'quality': case 'sources': return h('agreements') ? 'full' : 'pending';
    case 'product': case 'country': case 'rivals': return h('market_hs6') && h('relative_duty') ? 'full' : 'partial';
    case 'negative': return h('opp_negative') ? 'partial' : 'pending';
    case 'deals': return h('deal_subsector') && h('deal_companies') ? 'full' : h('deal_subsector') ? 'partial' : 'pending';
    case 'competitors': return h('intl_competitors') ? 'partial' : 'pending';
    case 'company': return h('company_products') || h('projections') ? 'full' : 'partial';
    case 'timeline': return h('timeline') ? 'full' : 'partial';
    default: return 'partial';
  }
}
function buildNav() {
  const nav = $('#nav');
  const groups = [['Overview', ['exec']], ['Trade & policy', ['agreements', 'deals', 'sectors', 'product', 'country', 'rivals', 'negative']], ['Companies', ['screener', 'company', 'competitors', 'scenario', 'watchlist']], ['Research ops', ['timeline', 'quality', 'sources']]];
  const title = { full: 'implemented with data', partial: 'partly implemented: some sections await research', pending: 'awaiting research data' };
  nav.innerHTML = groups.map(([g, ids]) => `<div class="nav-sep">${esc(g)}</div>` + ids.map((id) => {
    const v = VIEWS.find((x) => x.id === id); const s = viewStatus(id);
    return `<a href="#/${id}" data-id="${id}"><span class="letter">${v.letter}</span>${esc(v.label)}<span class="dot ${s === 'full' ? '' : s}" title="${title[s]}"></span></a>`;
  }).join('')).join('');
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) closeNav(); });
}
function closeNav() { $('#nav').classList.remove('open'); $('#nav-toggle').setAttribute('aria-expanded', 'false'); }
$('#nav-toggle').addEventListener('click', () => { const o = $('#nav').classList.toggle('open'); $('#nav-toggle').setAttribute('aria-expanded', String(o)); });

// ---------------------------------------------------------------- freshness
export function staleSources() {
  return (D.manifest?.sources || []).map((s) => {
    const age = daysSince(s.as_of), lag = daysSince(s.period_end);
    const reasons = [];
    if (s.as_of == null) reasons.push('refresh date unavailable');
    else if (age > s.stale_after_days) reasons.push(`refreshed ${age} d ago (> ${s.stale_after_days} d)`);
    if (s.max_lag_days && lag != null && lag > s.max_lag_days) reasons.push(`latest period ${s.period_end} is ${lag} d old (> ${s.max_lag_days} d)`);
    return { ...s, age, lag, stale: reasons.length > 0, reasons };
  });
}
function renderFresh() {
  const f = $('#fresh'); const ss = staleSources(); const n = ss.filter((s) => s.stale).length;
  f.textContent = `Data ${D.manifest.as_of}${n ? ` · ${n} stale` : ''}`;
  f.classList.toggle('stale', n > 0);
  f.title = ss.map((s) => `${s.stale ? '⚠ ' : ''}${s.name}: as of ${s.as_of ?? 'unavailable'}${s.period_end ? `, period to ${s.period_end}` : ''}${s.reasons.length ? ' — ' + s.reasons.join('; ') : ''}`).join('\n');
  f.onclick = () => { location.hash = '#/quality?tab=fresh'; };
}

// ---------------------------------------------------------------- loader bar
let loads = new Map();
D.onProgress(({ label, got, total, done }) => {
  if (label === 'manifest') return;
  if (done) loads.delete(label); else loads.set(label, { got, total });
  const bar = $('#loadbar');
  if (!loads.size) { bar.hidden = true; return; }
  let g = 0, t = 0; for (const v of loads.values()) { g += v.got; t += v.total; }
  bar.hidden = false;
  bar.querySelector('div').style.width = `${t ? (100 * g / t).toFixed(0) : 0}%`;
  bar.querySelector('span').textContent = `Decrypting data: ${[...loads.keys()].join(', ')} — ${(g / 1e6).toFixed(1)} / ${(t / 1e6).toFixed(1)} MB`;
});

// ---------------------------------------------------------------- router
let renderToken = 0;
async function route() {
  if (!D.manifest) return;
  const hash = location.hash || '#/exec';
  const [path] = hash.slice(2).split('?');
  const parts = path.split('/').map(decodeURIComponent);
  const v = VIEWS.find((x) => x.id === parts[0]) || VIEWS[0];
  for (const a of document.querySelectorAll('#nav a')) a.classList.toggle('active', a.dataset.id === v.id);
  const main = $('#main');
  const token = ++renderToken;
  main.dataset.route = hash; main.dataset.state = 'loading';   // state is read by the end-to-end test
  main.innerHTML = spinner();
  document.title = `${v.label} · Trade intelligence`;
  try {
    const mod = await import(`./views/${v.mod}.js`);
    if (token !== renderToken) return;
    const host = el('div');
    main.innerHTML = '';
    main.append(host);
    await mod.render(host, parts.slice(1), { isCurrent: () => token === renderToken });
    if (token === renderToken) main.dataset.state = 'done';
  } catch (e) {
    console.error(e);
    if (token === renderToken) { main.innerHTML = errorBox(e); main.dataset.state = 'error'; }
  }
  if (token === renderToken) { main.focus({ preventScroll: true }); window.scrollTo(0, 0); }
}
window.addEventListener('hashchange', route);

// ---------------------------------------------------------------- global search
function setupSearch() {
  const inp = $('#gsearch'), list = $('#gsearch-list');
  let items = [], sel = -1, timer = null, seq = 0;
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); sel = -1; };
  const paint = () => {
    list.innerHTML = items.map((it, i) => `<li role="option" id="gs-${i}" aria-selected="${i === sel}" data-i="${i}"><span class="kind">${esc(it.kind)}</span><span><b>${esc(it.code)}</b> ${esc(it.text)}</span></li>`).join('') || '<li class="muted">No matches</li>';
    list.hidden = false; inp.setAttribute('aria-expanded', 'true');
    if (sel >= 0) inp.setAttribute('aria-activedescendant', `gs-${sel}`);
  };
  const go = (it) => { if (!it) return; close(); inp.value = ''; location.hash = it.href; };
  async function search(qv) {
    const my = ++seq; const s = qv.trim(); if (s.length < 2) { close(); return; }
    const like = D.lit(`%${s}%`), pre = D.lit(`${s.replace(/\D/g, '')}%`);
    const isCode = /^\d{2,6}$/.test(s.replace(/[.\s]/g, ''));
    const hs = await D.q(`select hs_code, description from hs_codes where level = 6 and (${isCode ? `hs_code like ${pre}` : `description ilike ${like}`}) order by hs_code limit 12`);
    const co = isCode ? [] : await D.q(`select isin, company_name, nse_symbol, bse_code from companies where company_name ilike ${like} or nse_symbol ilike ${like} or isin = upper(${D.lit(s)}) order by mcap_cr desc nulls last limit 8`);
    if (my !== seq) return;
    items = [...hs.map((r) => ({ kind: 'HS6', code: r.hs_code, text: r.description, href: `#/product/${r.hs_code}` })),
      ...co.map((r) => ({ kind: 'Company', code: r.nse_symbol || r.bse_code || '', text: r.company_name, href: `#/company/${r.isin}` }))];
    sel = items.length ? 0 : -1; paint();
  }
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => search(inp.value).catch(console.error), 120); });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); paint(); e.preventDefault(); }
    else if (e.key === 'Enter') { go(items[sel]); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); inp.blur(); }
  });
  list.addEventListener('mousedown', (e) => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); go(items[+li.dataset.i]); } });
  inp.addEventListener('blur', () => setTimeout(close, 120));
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) { e.preventDefault(); inp.focus(); }
  });
}

// ---------------------------------------------------------------- unlock flow
const form = $('#lock-form'), statusEl = $('#lock-status'), btn = $('#unlock-btn');
D.startDuckDB().catch((e) => console.warn('DuckDB preload failed; retrying on unlock', e));
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const pass = $('#pass').value;
  btn.disabled = true; statusEl.className = 'lock-status';
  try {
    await D.unlock(pass, (m) => { statusEl.textContent = m; });
    $('#pass').value = '';
    $('#lock').hidden = true; $('#app').hidden = false;
    buildNav(); renderFresh(); setupSearch();
    await route();
  } catch (err) {
    console.warn(err.message);
    statusEl.className = 'lock-status err';
    statusEl.textContent = err instanceof D.WrongPassphrase ? err.message : `Could not open the data: ${err.message}`;
    btn.disabled = false; $('#pass').select();
  }
});
$('#lock-btn').addEventListener('click', () => D.lock());
