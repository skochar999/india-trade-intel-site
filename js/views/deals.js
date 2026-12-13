// B+. Deal explorer: a deal happens -> which subsectors gain most -> which companies gain most -> shortlist for a
// 5-year model. Market/sector numbers: opportunity engine (opp-v1.0+); company numbers: exposure first pass
// (exp-fp-v0.1). Everything is a model estimate, conditional on entry into force; no company has a 5-year model yet
// unless intel.projections says so.
import * as D from '../data.js';
import { esc, table, usd, pct, pp, num, NA, NA_LONG, crN, status, grade, kpi, est, progress, qs, setQS, isNum, spinner } from '../ui.js';
import { loadNames, cname } from './common.js';
import { SCENARIO_LABELS } from '../config.js';
import { shortlist } from '../store.js';

const SCEN_US = ['S1_PW', 'S1_B1', 'S1_B2', 'S1_B3'];
const FP_NOTE = 'First-pass estimate (exposure model exp-fp-v0.1 on opportunity engine opp-v1.0; S1_PW; priors uncalibrated; grade D unless the company row says otherwise). No 5-year model yet.';
const fp = (has5y) => (has5y ? '<span class="chip st-pass" title="5-year model exists">5y</span>' : `<span class="est" title="${esc(FP_NOTE)}">fp</span>`);
const gapv = (v) => (isNum(v) ? `<span style="color:${v < -0.05 ? 'var(--good)' : v > 0.05 ? 'var(--bad)' : 'inherit'}">${pp(v)}</span>` : NA);
const VCHIP = { 'deep pass': 'st-pass', verified: 'st-scheduled', 'first-pass': 'st-warn' };

export async function render(host, parts, ctx = {}) {
  const embedded = !!ctx.embedded;   // inside the top-layer deal page, behind "Show full detail"
  await loadNames();
  if (!D.has('deal_markets')) { host.innerHTML = `<div class="page-head"><h1>Deal explorer</h1></div>${progress('Deal explorer', 'The opportunity engine output is not in this build.')}`; return; }
  await Promise.all([D.ensure('deal_markets'), D.ensure('deal_subsector'), D.ensure('deal_cells'), D.ensure('deal_companies')]);
  const deals = await D.q(`select d.*, a.name ag_name, a.status, a.eif_probability_12m p12, a.eif_probability_24m p24, a.entry_into_force::VARCHAR eif_actual,
      a.concluded::VARCHAR concluded, a.signed::VARCHAR signed, a.latest_development ld, a.latest_development_date ldd
    from deal_markets d left join agreements a using (agreement_id)`);
  const id = deals.some((d) => d.deal_id === parts[0]) ? parts[0] : (deals.find((d) => d.deal_id === 'in_can_cepa') || deals[0]).deal_id;
  const deal = deals.find((d) => d.deal_id === id);
  const markets = deal.markets.split(',');
  const isUS = markets.includes('USA');
  const p = qs();
  let scen = isUS && SCEN_US.includes(p.get('sc')) ? p.get('sc') : 'S1_PW';
  let sub = p.get('ss') || '';
  const fx = D.manifest.deals?.fx_usd_inr;
  const toCr = (vUsd) => (isNum(vUsd) && fx ? (vUsd * fx) / 1e7 : null);
  const inForce = deal.status === 'operational';

  host.innerHTML = `${embedded ? '' : `<div class="page-head"><h1>Deal explorer</h1><span class="sub">deal → sectors → companies → shortlist for a 5-year model · <a href="#/deal/${esc(id)}">simple view</a></span></div>
    <div class="pills" style="margin-bottom:10px" role="tablist">${deals.map((d) => `<a class="pill" aria-pressed="${d.deal_id === id}" href="#/deals/${esc(d.deal_id)}">${esc(d.label)}</a>`).join('')}</div>`}
    <section class="card" id="dl-head"></section>
    <div class="grid" style="margin-top:12px">
      <section class="card span-12"><h2>Which subsectors gain most${est(FP_NOTE)}<span class="asof">${esc(markets.map(cname).join(' + '))} · ${esc(scen)}</span></h2><div id="dl-sec">${spinner()}</div></section>
      <section class="card span-12" id="dl-hs" hidden></section>
      <section class="card span-12"><h2>Which companies gain most${est(FP_NOTE)}<span class="asof" id="dl-co-asof"></span></h2><div id="dl-co">${spinner()}</div></section>
      <section class="card span-12"><h2>Shortlist: request a 5-year model</h2><div id="dl-sl"></div></section>
    </div>`;

  // ---------------------------------------------------------------- header
  const tot = await D.q1(`select sum(tam_2024_usd) tam, sum(india_2024_usd) ind, sum(dx_fy29) d29, sum(dx_fy31) d31, sum(dx_fy31_low) d31l, sum(dx_fy31_high) d31h,
      sum(lr_gain_usd) lr, sum(dx_fy31_relative_only) rel31 from deal_subsector where importer in (${D.litList(markets)}) and scenario = ${D.lit(scen)}`);
  const usBranches = isUS ? await D.q(`select scenario, sum(dx_fy31) d31, sum(dx_fy31_relative_only) rel31, sum(dx_fy29) d29 from deal_subsector where importer = 'USA' group by 1`) : [];
  let pol = {}; try { pol = JSON.parse(deal.policy_json || '{}'); } catch { pol = {}; }
  const head = host.querySelector('#dl-head');
  head.innerHTML = `<h2>${esc(deal.ag_name || deal.label)} ${status(deal.status)}<span class="asof">markets: ${esc(markets.map((m) => `${cname(m)} (${m})`).join(', '))}</span></h2>
    <dl class="kv">
      <dt>Status</dt><dd>${status(deal.status)} ${deal.concluded ? `· concluded ${esc(deal.concluded)}` : ''} ${deal.signed ? `· signed ${esc(deal.signed)}` : ''} ${deal.eif_actual ? `· in force since ${esc(deal.eif_actual)}` : ''}</dd>
      <dt>Working EIF date</dt><dd>${esc(deal.working_eif || 'n/a')} ${inForce ? '' : '<span class="est" title="working assumption used by the opportunity engine, not a legal date">assumed</span>'}</dd>
      <dt>P(EIF) 12m / 24m</dt><dd>${deal.p12 == null ? (inForce ? 'in force' : NA_LONG) : `${pct(deal.p12, 0)} / ${pct(deal.p24, 0)} ${est('analyst judgement (agreements workstream)')}`}</dd>
      ${deal.ld ? `<dt>Latest</dt><dd><b>${esc(deal.ldd || '')}</b> ${esc(deal.ld)}</dd>` : ''}
      ${pol.india_pref ? `<dt>India's preference (model)</dt><dd>${esc(pol.india_pref)}${pol.excluded_hs4 ? ` · excluded HS4: ${esc(pol.excluded_hs4.join(', '))}` : ''}</dd>` : ''}
      ${deal.eif_note ? `<dt>Basis</dt><dd class="small">${esc(deal.eif_note)}</dd>` : ''}
    </dl>
    ${inForce ? '<div class="banner info" style="margin-top:8px">In force: figures are the still-to-come effect beyond what 2024 trade already reflects (opportunity scenario S0/S1).</div>'
      : `<div class="banner warn" style="margin-top:8px"><b>Results are conditional on entry into force</b>${deal.working_eif ? ` on ${esc(deal.working_eif)}` : ''}. They are not probability-weighted by P(EIF)${deal.p24 != null ? ` (24m: ${pct(deal.p24, 0)})` : ''}.</div>`}
    ${isUS ? `<div class="controls" style="margin-top:8px"><span class="small muted">US branch:</span><div class="pills" id="dl-sc">${SCEN_US.map((s) => `<button type="button" class="pill" data-s="${s}" aria-pressed="${s === scen}" title="${esc(SCENARIO_LABELS[s] || s)}">${esc(s.replace('S1_', ''))}</button>`).join('')}</div></div>
      <table class="t" style="max-width:720px"><thead><tr><th>Branch</th><th class="num">FY29</th><th class="num">FY31 total</th><th class="num">FY31 relative-only</th><th class="num">market-wide drag</th></tr></thead><tbody>${SCEN_US.map((s) => { const b = usBranches.find((x) => x.scenario === s) || {}; return `<tr${s === scen ? ' class="sel"' : ''}><td title="${esc(SCENARIO_LABELS[s] || '')}">${esc(s)}</td><td class="num">${usd(b.d29)}</td><td class="num">${usd(b.d31)}</td><td class="num">${usd(b.rel31)}</td><td class="num">${isNum(b.d31) && isNum(b.rel31) ? usd(b.d31 - b.rel31) : NA}</td></tr>`; }).join('')}</tbody></table>
      <div class="card-note">Total = India's modelled US export change; relative-only = the part from India's position vs rivals (nest quantity fixed); the rest is the all-origin demand contraction from duties every supplier pays.</div>` : ''}
    <div class="kpis" style="margin-top:10px">
      ${kpi('Market imports 2024', usd(tot?.tam), 'CY2024, BACI')}
      ${kpi('India exports 2024', usd(tot?.ind), `${pct(tot?.tam ? tot.ind / tot.tam : null, 2)} share`)}
      ${kpi('Extra exports FY29', `${usd(tot?.d29)}${est(FP_NOTE)}`, `₹${crN(toCr(tot?.d29))} cr`)}
      ${kpi('Extra exports FY31', `${usd(tot?.d31)}${est(FP_NOTE)}`, `band ${usd(tot?.d31l)} to ${usd(tot?.d31h)} · ₹${crN(toCr(tot?.d31))} cr`)}
      ${kpi('Long-run gain', `${usd(tot?.lr)}${est(FP_NOTE)}`, `₹${crN(toCr(tot?.lr))} cr`)}
    </div>
    <div class="card-note">USD at model prices; ₹ at ${fx ? num(fx, 2) : 'n/a'} INR/USD (exposure build). FY = Indian fiscal year (FY31 = Apr 2030–Mar 2031). Scenario ${esc(scen)}: ${esc(SCENARIO_LABELS[scen] || '')}.</div>`;
  head.querySelector('#dl-sc')?.addEventListener('click', (e) => { const b = e.target.closest('button[data-s]'); if (!b) return; setQS({ sc: b.dataset.s }); render(host, [id], ctx); });

  // ---------------------------------------------------------------- subsectors
  const secs = await D.q(`select sector, subsector, sum(tam_2024_usd) tam, sum(india_2024_usd) ind, sum(sam_usd) sam, sum(dx_fy29) d29, sum(dx_fy31) d31,
      sum(dx_fy31_low) d31l, sum(dx_fy31_high) d31h, sum(dx_fy31_relative_only) rel31, sum(lr_gain_usd) lr,
      sum(gap_pre * tam_2024_usd) / nullif(sum(tam_2024_usd) filter (where gap_pre is not null), 0) gap_pre,
      sum(gap_end * tam_2024_usd) / nullif(sum(tam_2024_usd) filter (where gap_end is not null), 0) gap_end,
      sum(n_hs6) n_hs6, string_agg(top_rivals, ' | ') rivals
    from deal_subsector where importer in (${D.litList(markets)}) and scenario = ${D.lit(scen)} group by all order by d31 desc nulls last`);
  for (const r of secs) { r.d31cr = toCr(r.d31); r.lrcr = toCr(r.lr); r.d29cr = toCr(r.d29); }
  let secT;
  const secCols = [
    { k: 'subsector', l: 'Subsector', f: (v, r) => `<b>${esc(v)}</b><div class="faint small">${esc(r.sector || '')}</div>`, cls: 'wrap' },
    { k: 'd29', l: 'FY29 $', num: true, f: (v) => usd(v) }, { k: 'd31', l: 'FY31 $', num: true, f: (v) => usd(v) },
    { k: 'd31cr', l: 'FY31 ₹ cr', num: true, f: (v) => crN(v) },
    { k: 'd31l', l: 'FY31 low–high', num: true, f: (v, r) => `${usd(r.d31l)}–${usd(r.d31h)}`, sort: (r) => r.d31l },
    { k: 'lr', l: 'Long run $', num: true, f: (v) => usd(v) }, { k: 'lrcr', l: 'Long run ₹ cr', num: true, f: (v) => crN(v) },
    ...(isUS ? [{ k: 'rel31', l: 'FY31 relative-only', num: true, f: (v) => usd(v) }] : []),
    { k: 'ind', l: 'India exports 2024', num: true, f: (v) => usd(v) }, { k: 'tam', l: 'Market size 2024', num: true, f: (v) => usd(v) },
    { k: 'gap_pre', l: 'Gap before', num: true, f: gapv, title: "India's duty minus top-5 rivals' (pp, import-weighted); negative = India pays less" },
    { k: 'gap_end', l: 'Gap after', num: true, f: gapv },
    { k: 'rivals', l: 'Top rivals displaced (FY31)', cls: 'clip small', f: (v) => (v ? `<span title="${esc(v)}">${esc(v)}</span>` : NA) },
  ];
  secT = table(host.querySelector('#dl-sec'), secCols, secs, {
    csv: `deal_${id}_subsectors`, sortBy: 'd31', short: true,
    rowClass: (r) => (r.subsector === sub ? 'sel' : ''),
    onRow: (r) => { sub = sub === r.subsector ? '' : r.subsector; setQS({ ss: sub }); secT.rerender(); hsPanel(); companies(); },
    foot: 'Click a subsector to see its HS6 lines and filter the company list (click again to clear). Opportunity engine, all HS6 in the subsector; gaps weighted by 2024 imports.',
  });

  // ---------------------------------------------------------------- HS6 lines for a subsector
  async function hsPanel() {
    const box = host.querySelector('#dl-hs');
    if (!sub) { box.hidden = true; return; }
    box.hidden = false; box.innerHTML = spinner();
    await D.ensure('opp_market_product', markets);
    const rows = await D.q(`select importer, hs6, description, tam_2024_usd tam, india_2024_usd ind, -gap_pre_pp gap_pre, -gap_end_pp gap_end, dx_fy29, dx_fy31, dx_fy31_low, dx_fy31_high, lr_gain_usd, top_rivals_displaced, sized, flags
      from opp_market_product where importer in (${D.litList(markets)}) and scenario = ${D.lit(scen)} and subsector = ${D.lit(sub)} order by dx_fy31 desc nulls last`);
    box.innerHTML = `<h2>HS6 lines: ${esc(sub)}${est(FP_NOTE)}<span class="asof">${rows.length} lines · click a code for the product page</span></h2><div id="dl-hst"></div>`;
    table(box.querySelector('#dl-hst'), [
      ...(markets.length > 1 ? [{ k: 'importer', l: 'Market' }] : []),
      { k: 'hs6', l: 'HS6', f: (v, r) => `<a href="#/product/${esc(v)}?m=${esc(r.importer)}">${esc(v)}</a>` }, { k: 'description', l: 'Product', cls: 'clip' },
      { k: 'dx_fy29', l: 'FY29', num: true, f: (v) => usd(v) }, { k: 'dx_fy31', l: 'FY31', num: true, f: (v) => usd(v) },
      { k: 'dx_fy31_low', l: 'low', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_high', l: 'high', num: true, f: (v) => usd(v) }, { k: 'lr_gain_usd', l: 'Long run', num: true, f: (v) => usd(v) },
      { k: 'ind', l: 'India 2024', num: true, f: (v) => usd(v) }, { k: 'tam', l: 'Imports 2024', num: true, f: (v) => usd(v) },
      { k: 'gap_pre', l: 'Gap before', num: true, f: gapv }, { k: 'gap_end', l: 'Gap after', num: true, f: gapv },
      { k: 'top_rivals_displaced', l: 'Rivals displaced', cls: 'clip small' },
      { k: 'sized', l: 'Sized', f: (v) => (v ? '' : '<span class="faint small" title="India 2024 share below 0.5% or excluded: not sized">not sized</span>') },
    ], rows, { short: true, csv: `deal_${id}_${sub}_hs6`, sortBy: 'dx_fy31' });
  }

  // ---------------------------------------------------------------- companies
  const f = { mmin: p.get('mmin') || '', ver: p.get('ver') === '1', liq: p.get('liq') || '' };
  const co = host.querySelector('#dl-co');
  co.innerHTML = `<div class="controls">
      <label>Min mcap ₹ cr <input type="number" id="dl-mmin" min="0" value="${esc(f.mmin)}"></label>
      <label><input type="checkbox" id="dl-ver"${f.ver ? ' checked' : ''}> verified / deep pass only</label>
      <label>Liquidity <select id="dl-liq"><option value="">all</option><option value="liquid"${f.liq === 'liquid' ? ' selected' : ''}>exclude illiquid (&gt;60d)</option>${['easy<=5d', 'ok<=20d', 'hard<=60d', 'illiquid>60d'].map((x) => `<option${f.liq === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
      <span class="small muted" id="dl-sub-note"></span></div><div id="dl-cot"></div>
    <div class="card-note">EBITDA impact FY31 = price channel + contribution margin (cm_base) × extra export volume, ₹ cr, S1_PW. ${isUS ? 'US: price channel = absorption of relative duty increases; branch columns are company totals for the US (all subsectors).' : ''} India-made export base: company E_c (FY26) with its grade; "in market" = the cells for ${esc(markets.join('+'))}${sub ? ` / ${esc(sub)}` : ''}. Every figure is first pass (<span class="est">fp</span>) until a 5-year model exists. Liquidity band assumes positions under ₹2 cr.</div>`;
  let coT = null;
  const rowMap = new Map();
  async function companies() {
    host.querySelector('#dl-co-asof').textContent = `${markets.join('+')}${sub ? ' · ' + sub : ''} · FY31 · S1_PW`;
    host.querySelector('#dl-sub-note').innerHTML = sub ? `Filtered to subsector <b>${esc(sub)}</b> (click it again above to clear).` : '';
    const rows = await D.q(`
      with c as (select isin, sum(dexp_vol_S1_PW_fy29_cr) v29, sum(dexp_vol_S1_PW_fy31_cr) v31, sum(price_channel_fy29_cr) p29,
          sum(coalesce(price_channel_fy31_cr, 0) + coalesce(us_price_absorption_fy31_cr, 0)) p31, sum(E_base_cr) e_mkt, sum(E_high_cr) e_mkt_hi,
          string_agg(distinct method, ', ') methods, string_agg(distinct subsector, '; ') subs
        from deal_cells where market in (${D.litList(markets)}) ${sub ? `and subsector = ${D.lit(sub)}` : ''} group by isin)
      select c.*, k.company, k.nse_symbol, k.sector_primary, k.subsector_primary, k.liquidity_band, k.mcap_cr, k.ebitda_ttm_cr, k.cm_base,
        k.E_c_base_cr, k.E_grade, k.E_basis, k.E_method, k.vstatus, k.deep_pass, k.vconf, k.model5y, k.data_confidence, k.flags,
        k.k_pct_per_cr, k.debitda_us_S1_B1_fy31_base b1, k.debitda_us_S1_B2_fy31_base b2, k.debitda_us_S1_B3_fy31_base b3, k.uplift_usrel_fy31_base usrel
      from c join deal_companies k using (isin)
      where abs(coalesce(c.v31, 0)) + abs(coalesce(c.p31, 0)) > 0.001`);
    for (const r of rows) {
      r.eb31 = (r.p31 || 0) + (isNum(r.cm_base) ? r.cm_base * (r.v31 || 0) : 0);
      if (!isNum(r.cm_base) && !r.p31) r.eb31 = null;
      r.pct_eb = isNum(r.eb31) && r.ebitda_ttm_cr > 0 ? r.eb31 / r.ebitda_ttm_cr : null;
      // % of market cap: the exposure model's capitalisation (after-tax, reference multiple, discounted), as on the top layer
      r.pct_mc = isNum(r.eb31) && isNum(r.k_pct_per_cr) ? (r.eb31 * r.k_pct_per_cr) / 100 : null;
      r.sl = shortlist.has(r.isin);
      rowMap.set(r.isin, r);
    }
    const view = rows.filter((r) => (!f.mmin || (r.mcap_cr ?? -1) >= +f.mmin) && (!f.ver || r.vstatus !== 'first-pass')
      && (!f.liq || (f.liq === 'liquid' ? r.liquidity_band !== 'illiquid>60d' && r.liquidity_band !== 'no_trades_in_window' : r.liquidity_band === f.liq)));
    const cols = [
      { k: 'sl', l: 'Model this', title: 'Request a 5-year model (shortlist kept in this browser)', csv: false, sort: (r) => (shortlist.has(r.isin) ? 1 : 0),
        f: (v, r) => `<input type="checkbox" class="dl-req" data-isin="${esc(r.isin)}" aria-label="Request 5-year model for ${esc(r.company)}"${shortlist.has(r.isin) ? ' checked' : ''}>` },
      { k: 'company', l: 'Company', f: (v, r) => `<a href="#/company/${esc(r.isin)}">${esc(v)}</a><div class="faint small">${esc(r.nse_symbol || r.isin)} · ${esc(r.subsector_primary || '')}</div>`, cls: 'wrap' },
      { k: 'v31', l: 'FY31 extra exports ₹ cr', num: true, f: (v, r) => `${num(v, 1)} ${fp(r.model5y)}` },
      { k: 'eb31', l: 'EBITDA impact ₹ cr', num: true, f: (v, r) => `${num(v, 2)} ${fp(r.model5y)}`, title: 'price + cm_base × volume, FY31' },
      { k: 'pct_eb', l: '% TTM EBITDA', num: true, f: (v, r) => (v == null ? `<span class="na" title="TTM EBITDA unavailable or ≤ 0">–</span>` : pct(v, 2)) },
      { k: 'pct_mc', l: '% mcap', num: true, f: (v) => pct(v, 3), title: 'Capitalised: EBITDA effect after tax × reference P/E, discounted (exposure model), as a share of market cap' },
      ...(isUS ? [
        { k: 'b1', l: 'US B1 deal', num: true, f: (v) => num(v, 2), title: 'company US dEBITDA FY31, branch B1 (₹ cr)' },
        { k: 'b2', l: 'US B2 no deal', num: true, f: (v) => num(v, 2) }, { k: 'b3', l: 'US B3 status quo', num: true, f: (v) => num(v, 2) },
        { k: 'usrel', l: 'US relative-only', num: true, f: (v) => num(v, 2), title: 'uplift_usrel_fy31_base: India-vs-rival part (₹ cr)' },
      ] : []),
      { k: 'E_c_base_cr', l: 'India-made exports ₹ cr', num: true, f: (v, r) => `${v == null ? '<span class="na" title="no base estimate">–</span>' : crN(v)} ${grade(r.E_grade)}`, title: 'company E_c, FY26, with grade' },
      { k: 'e_mkt', l: 'of which in market', num: true, f: (v, r) => `${v == null ? NA : num(v, 1)}<div class="faint small" title="${esc(r.methods || '')}">${esc((r.methods || '').replace(/_/g, ' '))}</div>` },
      { k: 'vstatus', l: 'Verification', f: (v, r) => `<span class="chip ${VCHIP[v] || ''}" title="${esc(r.deep_pass || '')}${r.vconf ? ' · confidence ' + esc(r.vconf) : ''}">${esc(v)}</span>` },
      { k: 'liquidity_band', l: 'Liquidity', cls: 'small' },
      { k: 'mcap_cr', l: 'Mcap ₹ cr', num: true, f: (v) => crN(v) },
    ];
    coT = table(host.querySelector('#dl-cot'), cols, view, { csv: `deal_${id}${sub ? '_' + sub : ''}_companies`, sortBy: 'pct_mc', pageSize: 100, empty: 'No company has modelled exposure here (or the filters exclude all).' });
  }
  host.querySelector('#dl-co').addEventListener('change', (e) => {
    const t = e.target;
    if (t.classList.contains('dl-req')) {
      const r = rowMap.get(t.dataset.isin) || {};
      shortlist.set({ isin: t.dataset.isin, name: r.company || t.dataset.isin, nse: r.nse_symbol || '', deal: deal.label, markets: markets.join('+'),
        subsector: sub || r.subs || r.subsector_primary || '', ebitda_cr: isNum(r.eb31) ? r.eb31.toFixed(2) : 'n/a',
        pct_mcap: isNum(r.pct_mc) ? `${(r.pct_mc * 100).toFixed(3)}%` : 'n/a', pct_ebitda: isNum(r.pct_eb) ? `${(r.pct_eb * 100).toFixed(2)}%` : 'n/a',
        exports_cr: isNum(r.v31) ? r.v31.toFixed(1) : 'n/a', verification: r.vstatus, scenario: scen }, t.checked);
      renderShortlist();
      return;
    }
    if (t.id === 'dl-mmin' || t.id === 'dl-ver' || t.id === 'dl-liq') {
      f.mmin = host.querySelector('#dl-mmin').value; f.ver = host.querySelector('#dl-ver').checked; f.liq = host.querySelector('#dl-liq').value;
      setQS({ mmin: f.mmin, ver: f.ver ? '1' : '', liq: f.liq }); companies();
    }
  });
  host.querySelector('#dl-mmin').addEventListener('input', () => { f.mmin = host.querySelector('#dl-mmin').value; setQS({ mmin: f.mmin }); companies(); });

  // ---------------------------------------------------------------- shortlist
  function shortlistText() {
    const items = shortlist.all();
    const lines = items.map((x, i) => `${i + 1}. ${x.name} (NSE: ${x.nse || 'n/a'}, ISIN ${x.isin}) — why: ${x.deal} [${x.markets}]${x.subsector ? ` · ${x.subsector}` : ''} · FY31 extra exports ₹${x.exports_cr} cr, EBITDA impact ₹${x.ebitda_cr} cr (${x.pct_ebitda} of TTM EBITDA, ${x.pct_mcap} of mcap) · ${x.verification || 'first-pass'} · first-pass estimate, ${x.scenario}`);
    return `Please build 5-year models for (${items.length}, from the Deal explorer, ${new Date().toISOString().slice(0, 10)}):\n${lines.join('\n')}`;
  }
  function renderShortlist() {
    const box = host.querySelector('#dl-sl');
    const items = shortlist.all();
    box.innerHTML = items.length ? `<div class="controls"><button class="btn primary" id="dl-copy" type="button">Copy shortlist</button><button class="btn" id="dl-clear" type="button">Clear</button><span class="small muted" id="dl-copied" role="status"></span></div>
      <textarea id="dl-text" readonly rows="${Math.min(12, items.length + 2)}" style="width:100%;font:12px var(--mono);background:var(--surface-2);color:var(--text);border:1px solid var(--border);border-radius:4px;padding:6px" aria-label="Shortlist text">${esc(shortlistText())}</textarea>
      <div class="card-note">Stored only in this browser. Paste the text to Claude in chat to request the models.</div>`
      : '<p class="muted small">Tick "Model this" on any company to add it. The list is stored in this browser only.</p>';
    box.querySelector('#dl-copy')?.addEventListener('click', async () => {
      const txt = shortlistText(); const msg = box.querySelector('#dl-copied');
      try { await navigator.clipboard.writeText(txt); msg.textContent = 'Copied.'; }
      catch { const ta = box.querySelector('#dl-text'); ta.focus(); ta.select(); try { document.execCommand('copy'); msg.textContent = 'Copied.'; } catch { msg.textContent = 'Select the text and copy it manually.'; } }
    });
    box.querySelector('#dl-clear')?.addEventListener('click', () => { shortlist.clear(); renderShortlist(); companies(); });
  }
  renderShortlist();
  await Promise.all([hsPanel(), companies()]);
}
