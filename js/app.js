// Shell: unlock, navigation, routing, global search, theme, freshness.
import * as D from './data.js';
import { esc, $, el, errorBox, spinner, daysSince } from './ui.js';
import { prefs, shortlist, shortlistText } from './store.js';

// ---------------------------------------------------------------- theme (before unlock, no data involved)
function applyTheme(t) { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
applyTheme(prefs.get('theme', null));
$('#theme-btn').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = cur === 'dark' ? 'light' : 'dark';
  applyTheme(next); prefs.set('theme', next);
});

// ---------------------------------------------------------------- views
// Top layer (plain, card-based): home, deal, companies, explore, company. Research desk: the detailed views, unchanged
// in substance, listed with plain names (no letters) on #/desk. `sec` = which main-nav item is highlighted.
export const VIEWS = [
  { id: 'home', label: 'What matters now', mod: 'home', sec: 'home' },
  { id: 'deal', label: 'Deals', mod: 'deal', sec: 'deal' },
  { id: 'companies', label: 'Companies', mod: 'companies', sec: 'companies' },
  { id: 'company', label: 'Company', mod: 'company', sec: 'companies', desc: 'Every fact we hold on one company, with sources.' },
  { id: 'explore', label: 'Products & markets', mod: 'explore', sec: 'explore' },
  { id: 'desk', label: 'Research desk', mod: 'desk', sec: 'desk' },
  { id: 'portfolio', label: 'Paper portfolio', mod: 'portfolio', sec: 'home', needs: 'paper_portfolio' },   // exists only when the data does
  // research desk
  { id: 'exec', label: 'Detailed overview', mod: 'exec', desk: 'Overview', desc: 'Policy developments, catalysts, modelled top products and sectors, build log.' },
  { id: 'agreements', label: 'Agreements', mod: 'agreements', desk: 'Trade & policy', desc: 'All 30 agreements: status, dates, odds, milestones and sources.' },
  { id: 'deals', label: 'Deal explorer (full tables)', mod: 'deals', desk: 'Trade & policy', desc: 'Every deal with subsector, HS-line and company tables, bands and filters.' },
  { id: 'sectors', label: 'Sectors', mod: 'sectors', desk: 'Trade & policy', desc: 'Sector to subsector to product drill-down with market size and modelled FY31.' },
  { id: 'product', label: 'Products (HS codes)', mod: 'product', desk: 'Trade & policy', desc: 'One product across 18 markets: shares, suppliers, duties by origin.' },
  { id: 'country', label: 'Countries', mod: 'country', desk: 'Trade & policy', desc: 'One market: what it imports, from whom, and where India is gaining.' },
  { id: 'rivals', label: 'India vs rival countries', mod: 'rivals', desk: 'Trade & policy', desc: 'Duty gap and share change against 16 rival suppliers in 18 markets.' },
  { id: 'negative', label: 'Import competition risk', mod: 'negative', desk: 'Trade & policy', desc: 'Where India\'s own EU-deal tariff cuts let imports compete at home.' },
  { id: 'screener', label: 'Company screener', mod: 'screener', desk: 'Companies', desc: 'Filter the whole listed universe by relevance, size, liquidity and signals.' },
  { id: 'competitors', label: 'Global competitor companies', mod: 'competitors', desk: 'Companies', desc: 'Foreign companies competing with Indian exporters (research pending).' },
  { id: 'scenario', label: 'Scenarios', mod: 'scenario', desk: 'Companies', desc: 'US deal / no deal / status quo and their weights; assumptions register.' },
  { id: 'watchlist', label: 'Watchlist & notes', mod: 'watchlist', desk: 'Companies', desc: 'Your starred companies and notes (kept in this browser).' },
  { id: 'timeline', label: 'Timeline & alerts', mod: 'timeline', desk: 'Research operations', desc: 'All dated events: milestones, policy measures, company signals.' },
  { id: 'quality', label: 'Data quality', mod: 'quality', desk: 'Research operations', desc: 'Screening funnel, 93 checks, freshness, conflicts, known issues.' },
  { id: 'sources', label: 'Sources & method', mod: 'sources', desk: 'Research operations', desc: 'Source registry, methodology, assumptions and grade conventions.' },
];
const secOf = (v) => v.sec || 'desk';
function closeNav() { /* kept for older views that call it indirectly */ }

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
  f.setAttribute('role', 'link'); f.tabIndex = 0;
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
  const hash = location.hash && location.hash.startsWith('#/') ? location.hash : '#/home';
  const [path] = hash.slice(2).split('?');
  const parts = path.split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const v = VIEWS.find((x) => x.id === parts[0] && (!x.needs || D.has(x.needs))) || VIEWS[0];
  const sec = secOf(v);
  for (const a of document.querySelectorAll('#topnav a, #botnav a, .desk-link')) {
    const on = a.dataset.sec === sec;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.body.dataset.layer = v.desk ? 'desk' : 'top';
  closeShortlist();
  const main = $('#main');
  const token = ++renderToken;
  main.dataset.route = hash; main.dataset.state = 'loading';   // state is read by the end-to-end test
  main.innerHTML = spinner();
  document.title = `${v.label} · India trade intel`;
  try {
    const mod = await import(`./views/${v.mod}.js`);
    if (token !== renderToken) return;
    const host = el('div', { class: v.desk ? 'desk-view' : 'top-view' });
    main.innerHTML = '';
    if (v.desk) main.append(el('nav', { class: 'crumb', 'aria-label': 'Breadcrumb' }, `<a href="#/desk">Research desk</a><span aria-hidden="true">/</span><span>${esc(v.label)}</span>`));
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
    items = [...co.map((r) => ({ kind: 'Company', code: r.nse_symbol || r.bse_code || '', text: r.company_name, href: `#/company/${r.isin}` })),
      ...hs.map((r) => ({ kind: 'Product', code: r.hs_code, text: r.description, href: `#/product/${r.hs_code}` }))];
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

// ---------------------------------------------------------------- shortlist ("Model this"), visible on every page
function closeShortlist() { const p = $('#sl-panel'); if (p && !p.hidden) { p.hidden = true; $('#sl-btn').setAttribute('aria-expanded', 'false'); } }
function paintShortlistCount() {
  const n = shortlist.all().length;
  $('#sl-count').textContent = String(n);
  $('#sl-btn').classList.toggle('has', n > 0);
  $('#sl-btn').setAttribute('aria-label', `Shortlist: ${n} compan${n === 1 ? 'y' : 'ies'}`);
}
function paintShortlistPanel() {
  const body = $('#sl-body'); const items = shortlist.all();
  body.innerHTML = items.length ? `<ol class="sl-list">${items.map((x) => `<li><a href="#/company/${esc(x.isin)}">${esc(x.name || x.isin)}</a><span class="sl-why">${esc(x.why || [x.deal, x.subsector].filter(Boolean).join(' · ') || '')}</span><button type="button" class="sl-rm" data-isin="${esc(x.isin)}" aria-label="Remove ${esc(x.name || x.isin)}">Remove</button></li>`).join('')}</ol>
      <div class="sl-actions"><button class="btn-primary" id="sl-copy" type="button">Copy shortlist</button><button class="btn-quiet" id="sl-clear" type="button">Clear all</button><span id="sl-msg" class="sl-msg" role="status"></span></div>
      <p class="sl-note">Paste the copied text to Claude in chat to request the models. The list is kept in this browser only.</p>
      <textarea id="sl-text" class="sl-text" readonly rows="6" aria-label="Shortlist text">${esc(shortlistText())}</textarea>`
    : '<p class="sl-empty">Nothing here yet. Tick <b>Model this</b> next to any company and it appears here, ready to copy.</p>';
}
function setupShortlist() {
  paintShortlistCount();
  const btn = $('#sl-btn'), panel = $('#sl-panel');
  btn.addEventListener('click', () => { const open = panel.hidden; panel.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open) { paintShortlistPanel(); $('#sl-close').focus(); } });
  $('#sl-close').addEventListener('click', () => { closeShortlist(); btn.focus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { closeShortlist(); btn.focus(); } });
  panel.addEventListener('click', async (e) => {
    const rm = e.target.closest('.sl-rm');
    if (rm) { shortlist.remove(rm.dataset.isin); return; }
    if (e.target.id === 'sl-clear') { shortlist.clear(); return; }
    if (e.target.id === 'sl-copy') {
      const msg = $('#sl-msg'); const txt = shortlistText();
      try { await navigator.clipboard.writeText(txt); msg.textContent = 'Copied. Paste it to Claude.'; }
      catch { const ta = $('#sl-text'); ta.focus(); ta.select(); try { document.execCommand('copy'); msg.textContent = 'Copied. Paste it to Claude.'; } catch { msg.textContent = 'Select the text below and copy it.'; } }
    }
  });
  window.addEventListener('shortlist:change', (e) => {
    paintShortlistCount();
    if (!panel.hidden) paintShortlistPanel();
    const isin = e.detail?.isin;
    for (const cb of document.querySelectorAll('input.model-this')) {
      if (!isin || cb.dataset.isin === isin) cb.checked = shortlist.has(cb.dataset.isin);
    }
    for (const b of document.querySelectorAll('button.model-btn')) {
      if (!isin || b.dataset.isin === isin) { const on = shortlist.has(b.dataset.isin); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On shortlist ✓' : 'Model this'; }
    }
  });
  // Any "Model this" checkbox or button on any page carries its shortlist item as JSON in data-item.
  document.addEventListener('change', (e) => {
    const cb = e.target.closest?.('input.model-this'); if (!cb) return;
    let item = { isin: cb.dataset.isin }; try { item = JSON.parse(cb.dataset.item || '{}'); } catch { /* keep isin only */ }
    shortlist.set({ ...item, isin: cb.dataset.isin }, cb.checked);
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button.model-btn'); if (!b) return;
    let item = { isin: b.dataset.isin }; try { item = JSON.parse(b.dataset.item || '{}'); } catch { /* keep isin only */ }
    shortlist.set({ ...item, isin: b.dataset.isin }, !shortlist.has(b.dataset.isin));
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
    renderFresh(); setupSearch(); setupShortlist();
    await route();
  } catch (err) {
    console.warn(err.message);
    statusEl.className = 'lock-status err';
    statusEl.textContent = err instanceof D.WrongPassphrase ? err.message : `Could not open the data: ${err.message}`;
    btn.disabled = false; $('#pass').select();
  }
});
$('#lock-btn').addEventListener('click', () => D.lock());
