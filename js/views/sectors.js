// C. Sector opportunity: world market size, India share and growth by sector/subsector/product group (BACI),
// modelled opportunity (opp engine), drill-down to HS6. Company rankings/earnings/capacity: research in progress.
import * as D from '../data.js';
import { esc, table, usd, pct, pp, chg, num, int, NA, progress, est, qs, setQS, spinner, card } from '../ui.js';
import { OPP_NOTE } from './exec.js';

export async function render(host) {
  const p = qs();
  const s = p.get('s'), sub = p.get('sub');
  host.innerHTML = `<div class="page-head"><h1>Sector opportunity</h1><span class="sub">${s ? `<a href="#/sectors">All sectors</a> › ${sub ? `<a href="#/sectors?s=${encodeURIComponent(s)}">${esc(s)}</a> › ${esc(sub)}` : esc(s)}` : '11 sectors · HS6 taxonomy (HS2012)'}</span></div><div id="s-body">${spinner('Decrypting India export data…')}</div>`;
  const body = host.querySelector('#s-body');
  const okE = await D.ensure('india_exports');
  const okO = D.has('opp_product_rollup') && (await D.ensure('opp_product_rollup'));
  const level = !s ? 'sector' : !sub ? 'subsector' : 'product';
  const where = [s ? `sector = ${D.lit(s)}` : '', sub ? `subsector = ${D.lit(sub)}` : ''].filter(Boolean).join(' and ') || 'true';
  const grpCol = level === 'sector' ? 'sector' : level === 'subsector' ? 'subsector' : 'product';
  const rows = await D.q(`
    with t as (select sector, subsector, product, trim(h) hs6 from product_taxonomy, unnest(string_split(hs6_list, ',')) u(h) where ${where}),
    e as (select hs6, max(export_value_usd) filter (where year = 2024) x24, max(export_value_usd) filter (where year = 2019) x19,
             max(world_value_usd) filter (where year = 2024) w24, max(world_value_usd) filter (where year = 2019) w19 from ${okE ? 'india_exports' : '(select null hs6, null year, null export_value_usd, null world_value_usd)'} group by hs6)
    select t.${grpCol} grp, count(distinct t.hs6) n_hs6, sum(e.x24) x24, sum(e.x19) x19, sum(e.w24) w24, sum(e.w19) w19
    from t left join e using (hs6) group by 1 order by x24 desc nulls last`);
  for (const r of rows) {
    r.sh24 = r.w24 ? r.x24 / r.w24 : null; r.sh19 = r.w19 ? r.x19 / r.w19 : null;
    r.dsh = r.sh24 != null && r.sh19 != null ? (r.sh24 - r.sh19) * 100 : null;
    r.cagr = r.x19 > 0 && r.x24 > 0 ? (r.x24 / r.x19) ** 0.2 - 1 : null;
    r.wcagr = r.w19 > 0 && r.w24 > 0 ? (r.w24 / r.w19) ** 0.2 - 1 : null;
  }
  if (okO && level !== 'product') {
    const o = await D.q(`select ${level === 'sector' ? 'sector' : 'subsector'} grp, dx_fy31, dx_fy31_low, dx_fy31_high, lr_gain_usd from opp_product_rollup where level = ${D.lit(level)} and scenario = 'S1_PW' ${s ? `and sector = ${D.lit(s)}` : ''}`);
    const om = new Map(o.map((x) => [x.grp, x]));
    for (const r of rows) Object.assign(r, { dx_fy31: om.get(r.grp)?.dx_fy31 ?? null, dx_lo: om.get(r.grp)?.dx_fy31_low ?? null, dx_hi: om.get(r.grp)?.dx_fy31_high ?? null });
  }
  const label = { sector: 'Sector', subsector: 'Subsector', product: 'Product group' }[level];
  body.innerHTML = `<div class="grid">
    <section class="card span-12"><h2>${esc(label)}s: global market and India's position<span class="asof">CY2024 vs 2019 · BACI HS12</span></h2><div id="s-t"></div>
      <div class="card-note">World market = world exports of the HS6s in the group (includes intra-EU trade). India share = India exports ÷ world exports. Δ share in percentage points; CAGR = 2019–24 compound growth. ${okO && level !== 'product' ? `FY31 modelled change: ${esc(OPP_NOTE)}` : ''}</div></section>
    ${level === 'product' ? '<section class="card span-12"><h2>HS6 in this subsector</h2><div id="s-hs"></div></section>' : ''}
    ${card('Competing exporting countries', '<p class="small">By product and market in <a href="#/rivals">India vs rival countries</a> and on each product page (top-10 suppliers).</p>', { cls: 'span-4' })}
    ${card('Tariff changes and relative cost competitiveness', '<p class="small">Per HS6 × market in <a href="#/product">Products</a>; per market summary in <a href="#/country">Countries</a>. Landed-cost (freight, unit value) comparisons arrive with the competitor-cost dataset (competitor_costs: ' + int(D.rowsOf('competitor_costs')) + ' rows).</p>', { cls: 'span-4' })}
    ${card('Ranked listed beneficiaries · earnings impact · capacity · risks · conclusion', progress('Sector → company', `Company cells (${int(D.rowsOf('company_cells'))}), projections (${int(D.rowsOf('projections'))}), conclusions not yet produced.`), { cls: 'span-4' })}
  </div>`;
  const cols = [
    { k: 'grp', l: label, f: (v) => (level === 'sector' ? `<a href="#/sectors?s=${encodeURIComponent(v)}">${esc(v)}</a>` : level === 'subsector' ? `<a href="#/sectors?s=${encodeURIComponent(s)}&sub=${encodeURIComponent(v)}">${esc(v)}</a>` : esc(v)), cls: 'wrap' },
    { k: 'n_hs6', l: 'HS6', num: true, f: int },
    { k: 'w24', l: 'World market 2024', num: true, f: (v) => usd(v) }, { k: 'wcagr', l: 'World CAGR', num: true, f: (v) => chg(v) },
    { k: 'x24', l: 'India exports 2024', num: true, f: (v) => usd(v) }, { k: 'cagr', l: 'India CAGR', num: true, f: (v) => chg(v) },
    { k: 'sh24', l: 'India share', num: true, f: (v) => pct(v, 2) }, { k: 'dsh', l: 'Δ share', num: true, f: (v) => pp(v, 2) },
  ];
  if (okO && level !== 'product') cols.push({ k: 'dx_fy31', l: 'FY31 modelled', num: true, f: (v) => (v == null ? NA : usd(v) + est(OPP_NOTE)) }, { k: 'dx_lo', l: 'low', num: true, f: (v) => usd(v) }, { k: 'dx_hi', l: 'high', num: true, f: (v) => usd(v) });
  table(body.querySelector('#s-t'), cols, rows, { csv: `sectors_${level}`, sortBy: 'x24', onRow: level === 'product' ? null : (r) => { if (level === 'sector') location.hash = `#/sectors?s=${encodeURIComponent(r.grp)}`; else location.hash = `#/sectors?s=${encodeURIComponent(s)}&sub=${encodeURIComponent(r.grp)}`; } });
  if (level === 'product') {
    const hs = await D.q(`with t as (select product, trim(h) hs6 from product_taxonomy, unnest(string_split(hs6_list, ',')) u(h) where ${where})
      select t.hs6, t.product, c.description, e.export_value_usd x24, e.world_share, e.rca, e.export_cagr_5y ${okO ? ', o.dx_fy31' : ''}
      from t left join hs_codes c on c.hs_code = t.hs6 left join ${okE ? 'india_exports' : '(select null hs6, null year, null export_value_usd, null world_share, null rca, null export_cagr_5y)'} e on e.hs6 = t.hs6 and e.year = 2024
      ${okO ? `left join opp_product_rollup o on o.level = 'hs6' and o.key = t.hs6 and o.scenario = 'S1_PW'` : ''} order by x24 desc nulls last`);
    table(body.querySelector('#s-hs'), [
      { k: 'hs6', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}">${esc(v)}</a>` }, { k: 'product', l: 'Group', cls: 'clip' }, { k: 'description', l: 'Description', cls: 'clip' },
      { k: 'x24', l: 'India exports 2024', num: true, f: (v) => usd(v) }, { k: 'world_share', l: 'World share', num: true, f: (v) => pct(v, 2) }, { k: 'rca', l: 'RCA', num: true, f: (v) => num(v, 2) },
      { k: 'export_cagr_5y', l: 'CAGR 19–24', num: true, f: (v) => chg(v) }, ...(okO ? [{ k: 'dx_fy31', l: 'FY31 modelled', num: true, f: (v) => (v == null ? NA : usd(v) + est(OPP_NOTE)) }] : []),
    ], hs, { csv: `hs6_${sub}`, onRow: (r) => { location.hash = `#/product/${r.hs6}`; } });
  }
}
