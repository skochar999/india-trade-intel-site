// N. Watchlist & thesis monitoring: list stored in this browser (localStorage), exportable/importable as CSV;
// per company shows the facts that exist (signals, exposure rows, audit) and thesis fields as they arrive.
import * as D from '../data.js';
import { esc, table, int, crN, num, pctRaw, NA, grade, link, date, progress, downloadCSV, txt } from '../ui.js';
import { watchlist, starBtn, wireStars } from '../store.js';

export async function render(host) {
  const wl = watchlist.all();
  host.innerHTML = `<div class="page-head"><h1>Watchlist & thesis monitoring</h1><span class="sub">${int(wl.length)} companies · stored only in this browser (not in the encrypted data)</span></div>
    <div class="controls"><button class="btn" id="n-csv" type="button">Export CSV</button><label class="btn" style="cursor:pointer">Import CSV<input id="n-imp" type="file" accept=".csv,text/csv" hidden></label>
      <span class="small muted">Add companies with ☆ in the screener or on a company page.</span></div>
    <div id="n-t"></div><div id="n-sig" style="margin-top:12px"></div>
    <div class="grid" style="margin-top:12px">${['Upcoming catalysts & expected milestones', 'Changes in estimated earnings & valuation', 'Outstanding questions & evidence requiring review'].map((x) => `<div class="span-4">${progress(x, `Per-company fields come from theses (${int(D.rowsOf('theses'))} rows), projections and research notes (${int(D.rowsOf('research_notes'))}).`)}</div>`).join('')}</div>`;
  wireStars(host);
  host.querySelector('#n-csv').addEventListener('click', () => downloadCSV('watchlist', watchlist.all(), ['isin', 'name', 'added', 'thesis_status', 'note']));
  host.querySelector('#n-imp').addEventListener('change', async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    const text = await file.text();
    const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
    const head = parseCSVLine(lines.shift() || '').map((h) => h.trim().toLowerCase());
    const idx = (k) => head.indexOf(k);
    const cur = watchlist.all(); const have = new Set(cur.map((w) => w.isin));
    for (const l of lines) { const c = parseCSVLine(l); const isin = (c[idx('isin')] || '').trim(); if (/^[A-Z0-9:]{6,20}$/i.test(isin) && !have.has(isin)) { cur.push({ isin, name: c[idx('name')] || '', added: c[idx('added')] || new Date().toISOString().slice(0, 10), thesis_status: c[idx('thesis_status')] || 'watching', note: c[idx('note')] || '' }); have.add(isin); } }
    watchlist.replace(cur); render(host);
  });
  if (!wl.length) { host.querySelector('#n-t').innerHTML = '<p class="muted">Your watchlist is empty.</p>'; return; }
  const isins = wl.map((w) => w.isin);
  const rows = await D.q(`
    with s as (select isin, count(*) n_sig, max(date)::VARCHAR last_sig from company_signals group by isin),
    g as (select isin, count(*) n_geo, bool_or(basis in ('reported','verified')) ok from v_company_geo_current group by isin)
    select c.isin, c.company_name, c.nse_symbol, c.industry, c.mcap_cr, c.screen_status, c.research_tier, v.pe_ttm, v.ret_1y_pct, s.n_sig, s.last_sig, g.n_geo, g.ok, a.verdict
    from companies c left join valuations v using (isin) left join s using (isin) left join g using (isin) left join company_audit a using (isin) where c.isin in (${D.litList(isins)})`);
  const by = new Map(rows.map((r) => [r.isin, r]));
  const merged = wl.map((w) => ({ ...w, ...(by.get(w.isin) || { company_name: w.name || w.isin }) }));
  table(host.querySelector('#n-t'), [
    { k: 'star', l: '★', nosort: true, csv: false, f: (v, r) => starBtn(r.isin, r.company_name) },
    { k: 'company_name', l: 'Company', f: (v, r) => `<a href="#/company/${esc(r.isin)}">${esc(v)}</a>` }, { k: 'nse_symbol', l: 'Symbol', f: txt }, { k: 'industry', l: 'Industry', cls: 'clip' },
    { k: 'mcap_cr', l: 'Mcap ₹ cr', num: true, f: crN }, { k: 'pe_ttm', l: 'P/E', num: true, f: (v) => num(v, 1) }, { k: 'ret_1y_pct', l: '1y', num: true, f: (v) => pctRaw(v) },
    { k: 'n_geo', l: 'Geo rows', num: true, f: int }, { k: 'n_sig', l: 'Signals', num: true, f: int }, { k: 'last_sig', l: 'Latest signal', f: date }, { k: 'verdict', l: 'Audit', f: txt },
    { k: 'thesis_status', l: 'Thesis status', f: (v, r) => `<select data-isin="${esc(r.isin)}" data-f="thesis_status">${['watching', 'researching', 'thesis intact', 'thesis at risk', 'thesis broken', 'closed'].map((s) => `<option${s === v ? ' selected' : ''}>${s}</option>`).join('')}</select>` },
    { k: 'note', l: 'My note', f: (v, r) => `<input type="text" data-isin="${esc(r.isin)}" data-f="note" value="${esc(v || '')}" style="width:220px" aria-label="note">` },
    { k: 'added', l: 'Added', f: date },
  ], merged, { csv: false, filter: false });
  host.querySelector('#n-t').addEventListener('change', (e) => { const t = e.target.closest('[data-isin][data-f]'); if (t) watchlist.update(t.dataset.isin, { [t.dataset.f]: t.value }); });
  const sig = await D.q(`select s.date::VARCHAR date, c.company_name, s.isin, s.kind, s.markets, s.text, s.grade, s.source_url from company_signals s join companies c using (isin) where s.isin in (${D.litList(isins)}) order by s.date desc nulls last limit 200`);
  host.querySelector('#n-sig').innerHTML = '<section class="card"><h2>Recent developments for watchlist companies</h2><div id="n-st"></div></section>';
  table(host.querySelector('#n-st'), [{ k: 'date', l: 'Date', f: date }, { k: 'company_name', l: 'Company', f: (v, r) => `<a href="#/company/${esc(r.isin)}">${esc(v)}</a>` }, { k: 'kind', l: 'Kind' }, { k: 'markets', l: 'Markets', f: txt }, { k: 'text', l: 'Text', cls: 'wrap' }, { k: 'grade', l: 'Grade', f: grade }, { k: 'source_url', l: 'Source', f: (v) => link(v) }], sig, { short: true, empty: 'No concall/filing signals recorded for these companies.' });
}

function parseCSVLine(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}
