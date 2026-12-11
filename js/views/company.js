// G. Company research page: a template that renders whatever facts exist, each figure with grade/basis and source.
import * as D from '../data.js';
import { esc, table, int, num, pctRaw, NA, NA_LONG, cr, crN, status, txt, grade, basis, link, linkify, date, progress, card, kpi, est } from '../ui.js';
import { starBtn, wireStars } from '../store.js';

const MEASURE = {
  exports_pct_of_revenue_unknown_boundary: 'Exports % of revenue (legacy; boundary unknown)',
  india_made_exports_pct_of_revenue_unknown_boundary: 'India-made exports % of revenue (legacy; boundary unknown)',
  sales_to_market_unknown_boundary: 'Sales to market (legacy; denominator unknown)',
  exports_pct_of_turnover_standalone: 'Exports % of standalone turnover (BRSR)',
  non_india_revenue_pct_consolidated: 'Non-India revenue % (consolidated; NOT exports from India)',
  india_made_exports_to_market: 'India-made exports % of consolidated revenue',
  sales_to_market: 'Sales to market % (consolidated)',
};

export async function render(host, parts) {
  const isin = parts[0];
  if (!isin) {
    host.innerHTML = `<div class="page-head"><h1>Company research pages</h1></div><p>Open a company from the <a href="#/screener">screener</a>, the <a href="#/watchlist">watchlist</a> or the search box (press <kbd>/</kbd>).</p>
      ${progress('Full research pages', 'Tier 1–2 company research (business overview, products, plants, customers, financials, projections, valuation, thesis) is not yet produced; each page renders whatever facts exist today.')}`;
    return;
  }
  const c = await D.q1(`select *, mcap_as_of::VARCHAR mcap_as_of_s, screened_on::VARCHAR screened_on_s from companies where isin = ${D.lit(isin)}`);
  if (!c) { host.innerHTML = `<p>Unknown company <code>${esc(isin)}</code>. <a href="#/screener">Screener</a></p>`; return; }
  const [v, geo, geoOld, aud, cap, cust, sig, prod, fin, plants, subs, proj, th, scr] = await Promise.all([
    D.q1(`select *, as_of::VARCHAR as_of_s from valuations where isin = ${D.lit(isin)}`),
    D.q(`select period, scope, market, measure, pct_of_revenue, revenue_cr, low, base, high, basis, grade, source_url, page_or_table, published::VARCHAR published, retrieved::VARCHAR retrieved, note, method, entered_by from v_company_geo_current where isin = ${D.lit(isin)} order by measure, market`),
    D.q(`select period, market, measure, pct_of_revenue, basis, grade, source_url, note, superseded_by from company_geo_revenue where isin = ${D.lit(isin)} and superseded_by is not null`),
    D.q1(`select * from company_audit where isin = ${D.lit(isin)}`),
    D.q(`select product, capacity, unit, utilisation_pct, capex_cr, commissioning, readiness, basis, grade, source_url, as_of::VARCHAR as_of, note from company_capacity where isin = ${D.lit(isin)}`),
    D.q(`select customer, customer_country, relationship, share_pct, basis, grade, source_url, as_of::VARCHAR as_of, note from company_customers where isin = ${D.lit(isin)}`),
    D.q(`select date::VARCHAR date, kind, markets, text, source_url, grade, period, source_type, basis from company_signals where isin = ${D.lit(isin)} order by date desc nulls last`),
    D.q(`select * from company_products where isin = ${D.lit(isin)}`),
    D.q(`select * from company_financials where isin = ${D.lit(isin)} order by period`),
    D.q(`select * from plants where isin = ${D.lit(isin)}`),
    D.q(`select * from subsidiaries where isin = ${D.lit(isin)}`),
    D.q(`select * from projections where isin = ${D.lit(isin)}`),
    D.q(`select *, as_of::VARCHAR as_of_s from theses where isin = ${D.lit(isin)} order by as_of desc`),
    D.q(`select screened_on::VARCHAR screened_on, method, decision, reason, reviewer from screen_register where isin = ${D.lit(isin)}`),
  ]);
  const dates = [c.mcap_as_of_s, v?.as_of_s, aud?.audited_on, ...geo.map((g) => g.retrieved), ...sig.map((s) => s.date)].filter(Boolean).map(String).sort();
  const updated = dates.at(-1);
  host.innerHTML = `<div class="page-head"><h1>${esc(c.company_name)}</h1>${starBtn(c.isin, c.company_name)}<span class="sub">${esc(c.nse_symbol ? 'NSE:' + c.nse_symbol : '')} ${esc(c.bse_code ? 'BSE:' + c.bse_code : '')} · ${esc(c.isin)} · ${esc(c.industry || '')} · last updated ${esc(updated || 'n/a')}</span></div>
    ${aud && /material/.test(aud.verdict) ? `<div class="banner bad">Audit 11 Dec 2026: <b>${esc(aud.verdict)}</b> — ${esc(aud.verdict_note || '')}</div>` : ''}
    <div class="kpis" style="margin-bottom:12px">
      ${kpi('Market cap', cr(c.mcap_cr), `as of ${esc(c.mcap_as_of_s || 'n/a')} · ${esc(c.mcap_source || '')}`)}
      ${kpi('ADTV', c.adtv_cr == null ? NA : `₹${num(c.adtv_cr, 2)} cr`, esc(c.liquidity_flag || ''))}
      ${kpi('P/E (TTM)', num(v?.pe_ttm, 1), `Screener snapshot ${esc(v?.as_of_s || '')} ${grade(v?.grade)} ${basis(v?.basis)}`)}
      ${kpi('ROCE / OPM', `${pctRaw(v?.roce_pct)} / ${pctRaw(v?.opm_pct)}`, 'latest FY (Screener; period as reported there)')}
      ${kpi('Research tier', c.research_tier == null ? '<span class="na">unassigned</span>' : esc(c.research_tier), esc(c.screen_status || ''))}
    </div>
    <div class="grid">
      ${card('Identity and universe fields', `<dl class="kv">
        <dt>ISIN</dt><dd class="mono">${esc(c.isin)}</dd><dt>Listing</dt><dd>${txt(c.listing)} ${c.sme ? '<span class="chip">SME</span>' : ''} · ${txt(c.status)}</dd>
        <dt>Industry / sector</dt><dd>${txt(c.industry)} / ${txt(c.sector)} / ${txt(c.subsector)}</dd>
        <dt>Entity type · size</dt><dd>${txt(c.entity_type)} · ${txt(c.size_band)}</dd>
        <dt>Relevance class</dt><dd>${txt(c.relevance_class)} · import exposure ${txt(c.import_exposure)}</dd>
        <dt>Screen</dt><dd>${status(c.screen_status)} ${esc(c.screen_reason || '')} (${esc(c.screened_on_s || '')})</dd>
        <dt>Distress flag</dt><dd>${txt(c.distress_flag)}</dd>
        <dt>Screen register</dt><dd>${scr.map((s) => `${esc(s.screened_on)} ${esc(s.decision)}: ${esc(s.reason)} <span class="faint">(${esc(s.method)})</span>`).join('<br>') || NA_LONG}</dd>
      </dl>`, { cls: 'span-6' })}
      ${card('Valuation and financial snapshot', v ? `<dl class="kv">
        <dt>Price</dt><dd>${v.price == null ? NA_LONG : '₹' + num(v.price, 2)}</dd><dt>Mcap (NSE / Screener)</dt><dd>${cr(v.mcap_nse_cr)} / ${cr(v.mcap_screener_cr)} <span class="faint">${esc(v.mcap_source || '')}</span></dd>
        <dt>EV, net debt</dt><dd>${cr(v.ev_cr)}, ${cr(v.net_debt_cr)}</dd><dt>P/E TTM · EV/EBITDA</dt><dd>${num(v.pe_ttm, 1)} · ${num(v.ev_ebitda_ttm, 1)}</dd>
        <dt>Mcap / sales</dt><dd>${num(v.mcap_to_sales, 2)} <span class="faint">(sales period unstated in source)</span></dd>
        <dt>ROCE · ROE · OPM</dt><dd>${pctRaw(v.roce_pct)} · ${pctRaw(v.roe_pct)} · ${pctRaw(v.opm_pct)}</dd>
        <dt>1y return · promoter</dt><dd>${pctRaw(v.ret_1y_pct)} · ${pctRaw(v.promoter_pct)}</dd>
        <dt>Provenance</dt><dd>${esc(v.source_id || '')} ${grade(v.grade)} ${basis(v.basis)} · as of ${esc(v.as_of_s || '')}</dd></dl>` : NA_LONG, { cls: 'span-6', asOf: v?.as_of_s ? `as of ${v.as_of_s}` : '' })}
      ${card('Geographic revenue and export exposure', '<div id="g-geo"></div>', { cls: 'span-12', note: 'Foreign revenue ≠ exports from India. Legacy rows carry conservative grades (boundary unknown); audited rows replace superseded legacy rows (shown below). Missing = unavailable, never 0.' })}
      ${geoOld.length ? card(`Superseded legacy rows (${geoOld.length})`, '<details><summary>show</summary><div id="g-old"></div></details>', { cls: 'span-12' }) : ''}
      ${aud ? card('Re-verification (audit)', `<dl class="kv"><dt>Verdict</dt><dd><b>${esc(aud.verdict)}</b> (${esc(aud.audited_on || '')}, confidence ${esc(aud.confidence || 'n/a')})</dd><dt>Note</dt><dd>${linkify(aud.verdict_note || '')}</dd>
        <dt>Our record</dt><dd>${linkify(aud.our_record || '')}</dd><dt>Verified</dt><dd>${linkify(aud.verified_summary || '')}</dd><dt>Overseas manufacturing</dt><dd>${linkify(aud.overseas_manufacturing || '') || NA_LONG}</dd>
        <dt>Products / HS</dt><dd>${linkify(aud.products_hs || '') || NA_LONG} <span class="est" title="HS codes in the audit are estimates (grade D)">est.</span></dd><dt>Mgmt FTA comment</dt><dd>${linkify(aud.mgmt_fta_comment || '') || NA_LONG}</dd>
        <dt>Flags</dt><dd>${esc(aud.flags || '')}</dd><dt>Sources</dt><dd id="g-asrc"></dd><dt>Method</dt><dd class="small">${esc(aud.method_note || '')}</dd></dl>`, { cls: 'span-12' }) : ''}
      ${card('Capacity and readiness', cap.length ? '<div id="g-cap"></div>' : NA_LONG, { cls: 'span-6' })}
      ${card('Major customers', cust.length ? '<div id="g-cust"></div>' : NA_LONG, { cls: 'span-6', note: 'Legacy free text kept verbatim (unparsed).' })}
      ${card(`Signals: concall / filing FTA comments (${sig.length})`, sig.length ? '<div id="g-sig"></div>' : NA_LONG, { cls: 'span-12' })}
      ${card('Products, HS codes, plants, subsidiaries', prod.length || plants.length || subs.length ? '<div id="g-prod"></div>' : progress('Product-level breakdown and footprint', `company_products ${prod.length}, plants ${plants.length}, subsidiaries ${subs.length} rows for this company.`), { cls: 'span-6' })}
      ${card('Historical financials', fin.length ? '<div id="g-fin"></div>' : progress('Financial history (INR crore, FY)', 'company_financials not yet loaded for this company.'), { cls: 'span-6' })}
      ${card('Competing suppliers, agreements, tariffs, landed cost', progress('Product → market linkage', 'Requires company HS6 mapping; then relevant HS codes link to D (tariff history/future, competing suppliers) and H.'), { cls: 'span-6' })}
      <div class="span-12" id="g-ver"></div>
      <div class="span-12" id="g-extra"></div>
      ${card('Projections, scenarios, valuation, thesis, catalysts, indicators', proj.length || th.length ? '<div id="g-th"></div>' : progress('Investment research', 'No projections or thesis recorded yet. The earnings bridge (METHODOLOGY s4) runs after exposure cells exist.'), { cls: 'span-6' })}
    </div>`;
  wireStars(host);
  table(host.querySelector('#g-geo'), [
    { k: 'measure', l: 'Measure', f: (val) => `<span title="${esc(val)}">${esc(MEASURE[val] || val)}</span>`, cls: 'wrap' },
    { k: 'market', l: 'Market', f: (val) => esc(String(val || '').replace(/^TXT:/, '“') + (String(val || '').startsWith('TXT:') ? '”' : '')) },
    { k: 'period', l: 'Period', f: txt }, { k: 'scope', l: 'Scope', f: txt },
    { k: 'pct_of_revenue', l: '% of revenue', num: true, f: (val, r) => (val == null ? (r.note?.includes('named_no_pct') ? '<span class="na" title="market named, % not disclosed">named</span>' : NA) : pctRaw(val, 1) + (['estimated', 'derived'].includes(r.basis) ? est(`basis ${r.basis}; ${r.method || ''}`) : '')) },
    { k: 'revenue_cr', l: '₹ cr', num: true, f: (val) => crN(val) },
    { k: 'grade', l: 'Grade', f: grade }, { k: 'basis', l: 'Basis', f: basis },
    { k: 'source_url', l: 'Source', f: (val, r) => (val ? link(val) + (r.page_or_table ? ` <span class="faint small">${esc(r.page_or_table)}</span>` : '') : '<span class="na">no URL</span>') },
    { k: 'retrieved', l: 'Retrieved', f: date }, { k: 'method', l: 'Method', cls: 'small', f: txt }, { k: 'note', l: 'Note', cls: 'clip small' }, { k: 'entered_by', l: 'Entered by', cls: 'small' },
  ], geo, { csv: `geo_${isin}`, filter: geo.length > 10, short: true, empty: 'No geography rows: exposure unavailable (not zero).' });
  if (geoOld.length) table(host.querySelector('#g-old'), [{ k: 'measure', l: 'Measure' }, { k: 'market', l: 'Market' }, { k: 'pct_of_revenue', l: '%', num: true, f: (x) => pctRaw(x, 1) }, { k: 'grade', l: 'Grade', f: grade }, { k: 'basis', l: 'Basis', f: basis }, { k: 'superseded_by', l: 'Superseded by' }, { k: 'note', l: 'Note', cls: 'clip' }], geoOld, { filter: false, short: true });
  if (aud) { let s = []; try { s = JSON.parse(aud.sources_json || '[]'); } catch { /* keep empty */ } host.querySelector('#g-asrc').innerHTML = s.map((x) => `${grade(x.grade)} ${link(x.url, x.name)} <span class="faint small">${esc(x.page_or_table || '')} · ${esc(x.published || '')}</span>`).join('<br>') || NA_LONG; }
  if (cap.length) table(host.querySelector('#g-cap'), [{ k: 'readiness', l: 'Readiness' }, { k: 'utilisation_pct', l: 'Utilisation', num: true, f: (x) => pctRaw(x, 0) }, { k: 'capex_cr', l: 'Capex ₹ cr', num: true, f: crN }, { k: 'commissioning', l: 'Commissioning', cls: 'wrap' }, { k: 'grade', l: 'Grade', f: grade }, { k: 'basis', l: 'Basis', f: basis }, { k: 'source_url', l: 'Source', f: (x) => link(x) }, { k: 'note', l: 'Note', cls: 'clip small', f: (x) => (x ? `<span title="${esc(x)}">${esc(x)}</span>` : NA) }], cap, { filter: false, short: true });
  if (cust.length) table(host.querySelector('#g-cust'), [{ k: 'customer', l: 'Customer(s)', cls: 'wrap' }, { k: 'customer_country', l: 'Country', f: txt }, { k: 'share_pct', l: 'Share', num: true, f: (x) => pctRaw(x, 0) }, { k: 'grade', l: 'Grade', f: grade }, { k: 'basis', l: 'Basis', f: basis }, { k: 'source_url', l: 'Source', f: (x) => link(x) }], cust, { filter: false, short: true });
  if (sig.length) table(host.querySelector('#g-sig'), [{ k: 'date', l: 'Date', f: date }, { k: 'period', l: 'Period', f: txt }, { k: 'kind', l: 'Kind' }, { k: 'markets', l: 'Markets', f: txt }, { k: 'text', l: 'Text', cls: 'wrap' }, { k: 'grade', l: 'Grade', f: grade }, { k: 'source_url', l: 'Source', f: (x) => link(x) }], sig, { short: true, csv: `signals_${isin}` });
  if (prod.length || plants.length || subs.length) { const el = host.querySelector('#g-prod'); const rowsP = prod.map((p) => ({ type: 'product', name: p.product, detail: [p.hs6, p.made_in].filter(Boolean).join(' · '), grade: p.grade, src: p.source_url })).concat(plants.map((p) => ({ type: 'plant', name: p.location, detail: [p.country, p.products].filter(Boolean).join(' · '), grade: p.grade, src: p.source_url }))).concat(subs.map((s) => ({ type: 'subsidiary', name: s.name, detail: [s.country, s.role].filter(Boolean).join(' · '), grade: s.grade, src: s.source_url })));
    table(el, [{ k: 'type', l: 'Type' }, { k: 'name', l: 'Name', cls: 'wrap' }, { k: 'detail', l: 'Detail', cls: 'wrap' }, { k: 'grade', l: 'Grade', f: grade }, { k: 'src', l: 'Source', f: (x) => link(x) }], rowsP, { filter: false, short: true }); }
  if (fin.length) table(host.querySelector('#g-fin'), [{ k: 'period', l: 'Period (FY)' }, { k: 'scope', l: 'Scope' }, { k: 'item', l: 'Item' }, { k: 'value_cr', l: '₹ cr', num: true, f: crN }, { k: 'grade', l: 'Grade', f: grade }, { k: 'source_id', l: 'Source' }], fin, { short: true, csv: `fin_${isin}` });
  if (proj.length || th.length) table(host.querySelector('#g-th'), [{ k: 'k', l: 'Item' }, { k: 'v', l: 'Value', cls: 'wrap' }], [...th.map((t) => ({ k: `Thesis (${t.as_of_s}, ${t.status})`, v: t.thesis })), ...proj.map((p) => ({ k: `${p.fiscal_year} ${p.line_item} (${p.scenario_id}, ${p.model_version})`, v: `${p.increment} ${p.unit}` }))], { filter: false, short: true });
  await verification(host.querySelector('#g-ver'), isin);
  await extraTables(host.querySelector('#g-extra'), isin);
}

// Any other per-company table in the core bundle (e.g. tables added by later research phases) is rendered generically,
// with grade/basis badges and source links recognised by column name.
const HANDLED = new Set(['company_verification', 'companies', 'valuations', 'company_geo_revenue', 'v_company_geo_current', 'company_audit', 'company_capacity', 'company_customers',
  'company_signals', 'company_products', 'company_financials', 'plants', 'subsidiaries', 'projections', 'theses', 'screen_register', 'v_company_screen']);
async function extraTables(el, isin) {
  const sets = Object.values(D.manifest.datasets).filter((d) => d.bundles[0] === 'core' && d.rows > 0 && d.columns?.includes('isin') && !HANDLED.has(d.name));
  let html = '';
  const todo = [];
  for (const d of sets) {
    const rows = await D.q(`select * from "${d.name}" where isin = ${D.lit(isin)}`);
    if (!rows.length) continue;
    const id = `gx-${d.name}`;
    html += card(esc(d.name.replace(/_/g, ' ')), `<div id="${id}"></div>`, { cls: '', note: esc(d.description || '') });
    todo.push([id, d, rows]);
  }
  el.innerHTML = html ? `<div style="display:grid;gap:12px">${html}</div>` : '';
  for (const [id, d, rows] of todo) {
    const cols = Object.keys(rows[0]).filter((k) => k !== 'isin' && !/_json$/.test(k)).map((k) => {
      const c = { k, l: k.replace(/_/g, ' ') };
      if (k === 'grade' || k.endsWith('_grade')) c.f = grade;
      else if (k === 'basis' || k.endsWith('_basis')) c.f = basis;
      else if (/url$/.test(k)) c.f = (x) => link(x);
      else if (/_cr$/.test(k)) { c.num = true; c.f = crN; }
      else if (/_pct($|_)/.test(k)) { c.num = true; c.f = (x) => pctRaw(x, 1); }
      else if (typeof rows[0][k] === 'boolean') c.f = (x) => (x == null ? NA : x ? 'yes' : 'no');
      else if (typeof rows[0][k] === 'number') { c.num = true; c.f = (x) => num(x, 2); }
      else c.cls = 'clip';
      return c;
    });
    table(host_(id), cols, rows, { filter: false, short: true, csv: `${d.name}_${isin}` });
  }
}
const host_ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- phase-4 verification (company_verification.record_json)
const srcCell = (x) => (x == null || x === '' ? NA : safeLink(x));
function safeLink(x) { const m = String(x).match(/https?:\/\/\S+/); return m ? link(m[0]) + esc(String(x).replace(m[0], '')) : esc(x); }
function objTable(el, list, csvName) {
  if (!list?.length) { el.innerHTML = NA_LONG; return; }
  const FIRST = ['market', 'scope', 'pct', 'of', 'period', 'product', 'hs4_or_hs6', 'hs_grade', 'pct_of_revenue', 'made_in_india', 'location', 'country', 'project', 'amount_cr', 'commissioning', 'status', 'customer', 'certification', 'comment'];
  const keys = [...new Set(list.flatMap((o) => Object.keys(o || {})))].sort((a, b) => (FIRST.indexOf(a) + 1 || 99) - (FIRST.indexOf(b) + 1 || 99));
  table(el, keys.map((k) => {
    const c = { k, l: k.replace(/_/g, ' ') };
    if (k === 'grade' || k.endsWith('_grade')) c.f = grade;
    else if (k === 'basis') c.f = basis;
    else if (k === 'source' || k.endsWith('url')) c.f = srcCell;
    else if (k === 'pct' || k.endsWith('_pct') || k.startsWith('pct_')) { c.num = true; c.f = (x) => pctRaw(x, 1); }
    else if (k.endsWith('_cr')) { c.num = true; c.f = crN; }
    else c.f = (x) => (x == null || x === '' ? NA : typeof x === 'boolean' ? (x ? 'yes' : 'no') : typeof x === 'object' ? esc(JSON.stringify(x)) : esc(x));
    if (!c.num) c.cls = 'wrap';
    return c;
  }), list, { filter: list.length > 12, short: true, csv: csvName });
}
const FACT_LABEL = {
  consolidated_cr: ['Revenue, consolidated', 'cr'], standalone_cr: ['Revenue, standalone', 'cr'],
  brsr_export_pct: ['BRSR exports % of turnover', 'pct'], india_made_exports_cr: ['India-made exports', 'cr'],
  india_made_exports_pct_of_consolidated: ['India-made exports % of consolidated revenue', 'pct'],
  overseas_plant_revenue_cr: ['Overseas-plant revenue (not India exports)', 'cr'], overseas_distribution_revenue_cr: ['Overseas distribution-subsidiary revenue', 'cr'],
  merchant_or_trading_share: ['Merchant / trading share', 'pct'],
};
async function verification(el, isin) {
  if (!D.has('company_verification')) return;
  const rows = await D.q(`select * from company_verification where isin = ${D.lit(isin)} order by fy desc`);
  if (!rows.length) { el.innerHTML = ''; return; }
  const parts = [];
  rows.forEach((row, i) => {
    let r = {}; try { r = JSON.parse(row.record_json || '{}'); } catch { r = {}; }
    const facts = [];
    for (const grp of ['revenue', 'exports']) for (const [k, v] of Object.entries(r[grp] || {})) {
      if (!v || typeof v !== 'object') continue;
      const [label, unit] = FACT_LABEL[k] || [k.replace(/_/g, ' '), /_cr$/.test(k) ? 'cr' : /pct|share/.test(k) ? 'pct' : ''];
      facts.push({ item: label, value: v.value, unit, period: v.period, grade: v.grade, basis: v.basis, page_or_table: v.page_or_table, source_url: v.source_url, note: v.note });
    }
    const vf = r.verdict_vs_firstpass || {};
    const id = `gv${i}`;
    parts.push(card(`Verified exposure (phase 4) · ${esc(row.fy || r.fy || '')}`, `
      <dl class="kv">
        <dt>Confidence</dt><dd>${esc(row.confidence || r.confidence || 'n/a')} · batch ${esc(row.verify_batch || '')} · ${esc(r.entered_by || '')}${r.retrieved ? ` · retrieved ${esc(r.retrieved)}` : ''}</dd>
        <dt>Versus first pass</dt><dd>exposure ${vf.exposure_ok === false || row.exposure_ok === false ? '<span class="chip st-fail">corrected</span>' : vf.exposure_ok ? '<span class="chip st-pass">confirmed</span>' : NA} · product mix ${vf.product_mix_ok === false || row.product_mix_ok === false ? '<span class="chip st-fail">corrected</span>' : vf.product_mix_ok ? '<span class="chip st-pass">confirmed</span>' : NA}</dd>
        <dt>Verifier note</dt><dd>${linkify(row.verdict_note || vf.notes || '') || NA_LONG}</dd>
        ${r.source_note ? `<dt>Source note</dt><dd>${linkify(r.source_note)}</dd>` : ''}
      </dl>
      <h3 style="margin-top:10px">Revenue and India-made exports <span class="faint small">(foreign revenue ≠ exports from India)</span></h3><div id="${id}-f"></div>
      <h3 style="margin-top:10px">Revenue by destination</h3><div id="${id}-d"></div>
      <div class="grid" style="margin-top:10px">
        <div class="span-6"><h3>Products and HS codes <span class="est" title="HS codes assigned by the extractor: grade D unless stated">est.</span></h3><div id="${id}-p"></div></div>
        <div class="span-6"><h3>Plants</h3><div id="${id}-pl"></div></div>
        <div class="span-6"><h3>Capex</h3><div id="${id}-cx"></div></div>
        <div class="span-6"><h3>Customers and certifications</h3><div id="${id}-cu"></div></div>
        <div class="span-6"><h3>FTA commentary</h3><div id="${id}-fta"></div></div>
        <div class="span-6"><h3>Risks noted · open questions</h3><ul>${[...(r.risks_noted || []).map((x) => `<li>${esc(x)}</li>`), ...(r.open_questions || []).map((x) => `<li><span class="chip st-warn">open</span> ${esc(x)}</li>`)].join('') || `<li>${NA_LONG}</li>`}</ul></div>
      </div>`, { cls: '', asOf: r.retrieved ? `retrieved ${r.retrieved}` : '', note: 'company_verification (filing extraction, phase 4). Figures carry their own grade/basis; missing = unavailable, never 0. The verified rows also feed the geography table above (method phase4_verification).' }));
    rows[i]._r = r; rows[i]._facts = facts; rows[i]._id = id;
  });
  el.innerHTML = `<div style="display:grid;gap:12px">${parts.join('')}</div>`;
  for (const row of rows) {
    const r = row._r, id = row._id;
    table(el.querySelector(`#${id}-f`), [
      { k: 'item', l: 'Item', cls: 'wrap' },
      { k: 'value', l: 'Value', num: true, f: (v, x) => (v == null ? NA_LONG : x.unit === 'cr' ? cr(v) : x.unit === 'pct' ? pctRaw(v, 1) : esc(v)) + (['derived', 'estimated'].includes(x.basis) && v != null ? est(`basis ${x.basis}`) : '') },
      { k: 'period', l: 'Period', f: txt }, { k: 'grade', l: 'Grade', f: (v, x) => (v == null && x.basis === 'unavailable' ? NA : grade(v)) }, { k: 'basis', l: 'Basis', f: basis },
      { k: 'source_url', l: 'Source', f: (v, x) => (v ? link(v) : NA) + (x.page_or_table ? ` <span class="faint small">${esc(x.page_or_table)}</span>` : '') },
      { k: 'note', l: 'Note', cls: 'wrap small', f: txt },
    ], row._facts, { filter: false, short: true, csv: `verified_exports_${isin}` });
    objTable(el.querySelector(`#${id}-d`), r.destinations, `verified_destinations_${isin}`);
    objTable(el.querySelector(`#${id}-p`), r.products);
    objTable(el.querySelector(`#${id}-pl`), r.plants);
    objTable(el.querySelector(`#${id}-cx`), r.capex);
    objTable(el.querySelector(`#${id}-cu`), [...(r.customers || []).map((c) => (typeof c === 'object' ? c : { customer: c })), ...(r.certifications || []).map((c) => (typeof c === 'object' ? c : { certification: c }))]);
    objTable(el.querySelector(`#${id}-fta`), (r.fta_commentary || []).map((c) => (typeof c === 'object' ? c : { comment: c })));
  }
}
