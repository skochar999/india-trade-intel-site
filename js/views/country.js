// E. Country intelligence: per importer, largest imports, growth, sourcing countries, India's presence,
// products where India gains share, agreements and policy measures, relative-duty summary, modelled opportunity.
import * as D from '../data.js';
import { esc, table, usd, pct, pp, num, int, NA, NA_LONG, kpi, lineChart, barList, progress, est, status, chg, isNum, spinner, linkify } from '../ui.js';
import { loadNames, cname, cnameHtml, SRC, hsDesc } from './common.js';
import { IMPORTER_NAMES, SCENARIO_LABELS } from '../config.js';
import { OPP_NOTE } from './exec.js';

const gapv = (v) => (isNum(v) ? `<span style="color:${v < -0.05 ? 'var(--good)' : v > 0.05 ? 'var(--bad)' : 'inherit'}">${pp(v)}</span>` : NA);

export async function render(host, parts) {
  await loadNames();
  const imps = D.manifest.target_importers || Object.keys(IMPORTER_NAMES);
  const m = imps.includes(parts[0]) ? parts[0] : 'USA';
  host.innerHTML = `<div class="page-head"><h1>Country intelligence</h1><span class="sub">18 tariff-engine markets · trade CY (BACI HS12) · EUN = extra-EU27 imports</span></div>
    <div class="pills" style="margin-bottom:12px">${imps.map((i) => `<a class="pill" aria-pressed="${i === m}" href="#/country/${i}">${esc(IMPORTER_NAMES[i] || i)}</a>`).join('')}</div>
    <div id="c-body">${spinner(`Decrypting ${cname(m)} data…`)}</div>`;
  const body = host.querySelector('#c-body');

  const tot = await D.q(`select year, sum(value_usd) tot, sum(value_usd) filter (where exporter = 'IND') ind from importer_suppliers where importer = ${D.lit(m)} group by year order by year`);
  const sup = await D.q(`with y as (select exporter, sum(value_usd) filter (where year = 2024) v24, sum(value_usd) filter (where year = 2019) v19 from importer_suppliers where importer = ${D.lit(m)} group by exporter),
      t as (select sum(v24) t24, sum(v19) t19 from y)
    select exporter, v24, v19, v24 / t24 s24, v19 / t19 s19, (v24 / t24 - v19 / t19) * 100 dpp, rank() over (order by v24 desc nulls last) rk from y, t order by v24 desc nulls last limit 25`);
  const t24 = tot.find((r) => r.year === 2024), t19 = tot.find((r) => r.year === 2019);
  const indRank = sup.find((r) => r.exporter === 'IND')?.rk;
  const okG = await D.ensure('market_growth', m);
  const okR = await D.ensure('relative_duty');
  const ags = await D.q(`select agreement_id, name, status, entry_into_force::VARCHAR eif, eif_probability_12m p12, latest_development_date ldd, latest_development ld from agreements where list_contains(string_split(partners, ','), ${D.lit(m)}) order by status, name`);
  const pms = await D.q(`select measure_id, name, family, status, coalesce(effective::VARCHAR, effective_text) eff, for_india, rate, target_country from policy_measures where imposing_country = ${D.lit(m)} order by status, eff desc nulls last`);

  body.innerHTML = `
    <div class="kpis" style="margin-bottom:12px">
      ${kpi('Total imports 2024', usd(t24?.tot), `CAGR 2019–24 ${t24 && t19 && t19.tot > 0 ? chg((t24.tot / t19.tot) ** (1 / 5) - 1) : NA}`)}
      ${kpi('Imports from India 2024', usd(t24?.ind), `CAGR 2019–24 ${t24 && t19 && t19.ind > 0 ? chg((t24.ind / t19.ind) ** (1 / 5) - 1) : NA}`)}
      ${kpi('India share 2024', pct(t24 ? t24.ind / t24.tot : null, 2), t24 && t19 ? `${pp((t24.ind / t24.tot - t19.ind / t19.tot) * 100, 2)} vs 2019` : '')}
      ${kpi('India rank among suppliers', indRank ? `#${indRank}` : NA, '2024, all products')}
    </div>
    <div class="grid">
      <section class="card span-6"><h2>India's share of ${esc(cname(m))}'s imports<span class="asof">CY 2012–2024</span></h2>${lineChart([{ name: 'India share', color: 'var(--india)', points: tot.map((r) => ({ x: r.year, y: r.tot ? r.ind / r.tot : null, note: usd(r.ind).replace(/<[^>]+>/g, '') })) }], { yFmt: (v) => pct(v, 1), caption: `All goods. ${SRC.baci} 2012 base unreliable.` })}</section>
      <section class="card span-6"><h2>Major sourcing countries 2024<span class="asof">share of imports; Δ vs 2019</span></h2><div id="c-sup"></div></section>
      <section class="card span-12"><h2>Largest imports and import growth<span class="asof">HS6, CY2024 vs 2019</span></h2><div id="c-big"></div></section>
      <section class="card span-12"><h2>Products where India is gaining share<span class="asof">HS6 with imports ≥ $25m in 2024; share change 2019→2024</span></h2><div id="c-gain"></div></section>
      <section class="card span-6"><h2>Relative duty summary<span class="asof">weighted by India's 2024 exports to ${esc(cname(m))}</span></h2><div id="c-rel"></div></section>
      <section class="card span-6"><h2>Relevant trade agreements and measures</h2><div id="c-ag"></div><h3 style="margin-top:10px">Policy measures imposed by ${esc(cname(m))}</h3><div id="c-pm"></div></section>
      <section class="card span-12"><h2>Modelled opportunity by sector${est(OPP_NOTE)}</h2><div id="c-opp"></div></section>
      <section class="card span-12"><h2>Largest potential Indian beneficiaries</h2>${progress('Company ranking per market', `Needs company × market × HS6 cells (company_cells: ${int(D.rowsOf('company_cells'))} rows) and the earnings bridge.`)}</section>
    </div>`;

  table(body.querySelector('#c-sup'), [
    { k: 'rk', l: '#', num: true, f: int }, { k: 'exporter', l: 'Supplier', f: (v) => (v === 'IND' ? `<b>${esc(cname(v))}</b>` : esc(cname(v))) },
    { k: 'v24', l: 'Value 2024', num: true, f: (v) => usd(v) }, { k: 's24', l: 'Share', num: true, f: (v) => pct(v) }, { k: 'dpp', l: 'Δ share', num: true, f: (v) => pp(v) },
  ], sup, { filter: false, short: true, csv: `suppliers_${m}`, rowClass: (r) => (r.exporter === 'IND' ? 'sel' : '') });

  if (okG) {
    const big = await D.q(`select hs6, imports_2024, imports_2019, imports_cagr_5y, share_2024, share_2019, share_change_pp_5y, supplier_2024 from market_growth where importer = ${D.lit(m)} and supplier = 'IND' order by imports_2024 desc nulls last limit 400`);
    const desc = await hsDesc(big.map((r) => r.hs6));
    for (const r of big) r.desc = desc(r.hs6);
    table(body.querySelector('#c-big'), [
      { k: 'hs6', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}?m=${m}">${esc(v)}</a>` }, { k: 'desc', l: 'Product', cls: 'clip' },
      { k: 'imports_2024', l: 'Imports 2024', num: true, f: (v) => usd(v) }, { k: 'imports_cagr_5y', l: 'CAGR 19–24', num: true, f: (v) => chg(v) },
      { k: 'supplier_2024', l: 'From India', num: true, f: (v) => usd(v) }, { k: 'share_2024', l: 'India share', num: true, f: (v) => pct(v) },
      { k: 'share_change_pp_5y', l: 'Δ 19–24', num: true, f: (v) => pp(v) },
    ], big, { short: true, csv: `largest_imports_${m}`, sortBy: 'imports_2024', foot: 'Top 400 HS6 by 2024 imports; sort by CAGR for import growth. Shares are fractions of the importer total; Δ in percentage points.' });
    const gain = await D.q(`select hs6, imports_2024, imports_cagr_5y, supplier_2019, supplier_2024, share_2019, share_2024, share_change_pp_5y, share_change_pp_10y from market_growth where importer = ${D.lit(m)} and supplier = 'IND' and imports_2024 >= 25e6 and share_change_pp_5y > 0 order by share_change_pp_5y desc limit 300`);
    const desc2 = await hsDesc(gain.map((r) => r.hs6));
    // who lost share in those products (largest decline among tracked rivals)
    const losers = gain.length ? await D.q(`select hs6, arg_min(supplier, share_change_pp_5y) loser, min(share_change_pp_5y) lchg from market_growth where importer = ${D.lit(m)} and supplier <> 'IND' and hs6 in (${D.litList(gain.map((r) => r.hs6))}) group by hs6`) : [];
    const lmap = new Map(losers.map((r) => [r.hs6, r]));
    for (const r of gain) { r.desc = desc2(r.hs6); const l = lmap.get(r.hs6); r.loser = l?.loser; r.lchg = l?.lchg; }
    table(body.querySelector('#c-gain'), [
      { k: 'hs6', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}?m=${m}">${esc(v)}</a>` }, { k: 'desc', l: 'Product', cls: 'clip' },
      { k: 'imports_2024', l: 'Imports 2024', num: true, f: (v) => usd(v) },
      { k: 'share_2019', l: 'India 2019', num: true, f: (v) => pct(v) }, { k: 'share_2024', l: 'India 2024', num: true, f: (v) => pct(v) },
      { k: 'share_change_pp_5y', l: 'Δ 19–24', num: true, f: (v) => pp(v) }, { k: 'share_change_pp_10y', l: 'Δ 14–24', num: true, f: (v) => pp(v) },
      { k: 'supplier_2024', l: 'India 2024 value', num: true, f: (v) => usd(v) },
      { k: 'loser', l: 'Biggest tracked loser', f: (v, r) => (v ? `${esc(cname(v))} ${pp(r.lchg)}` : NA), sort: (r) => r.lchg },
    ], gain, { short: true, csv: `india_gaining_${m}`, sortBy: 'share_change_pp_5y', foot: 'Tracked rivals: CHN VNM BGD IDN THA MEX TUR PAK MYS KHM LKA DEU ITA USA JPN KOR. Arithmetic only; no causal reading.' });
  } else body.querySelector('#c-big').innerHTML = body.querySelector('#c-gain').innerHTML = NA_LONG;

  if (okR) {
    const w = await D.q1(`select sum(india_2024_usd) w, sum(india_2024_usd * ind_ave_now) / nullif(sum(india_2024_usd) filter (where ind_ave_now is not null), 0) ind,
        sum(india_2024_usd * rivals_tw_ave_now) filter (where gap_now_pp is not null) / nullif(sum(india_2024_usd) filter (where gap_now_pp is not null), 0) riv,
        sum(india_2024_usd * gap_now_pp) filter (where gap_now_pp is not null) / nullif(sum(india_2024_usd) filter (where gap_now_pp is not null), 0) gap,
        sum(india_2024_usd * gap_pre_agreement_pp) filter (where gap_pre_agreement_pp is not null) / nullif(sum(india_2024_usd) filter (where gap_pre_agreement_pp is not null), 0) gpre,
        sum(india_2024_usd * gap_eufta_y5_pp) filter (where gap_eufta_y5_pp is not null) / nullif(sum(india_2024_usd) filter (where gap_eufta_y5_pp is not null), 0) gy5,
        sum(india_2024_usd * gap_us_xcap_with_deal_pp) filter (where gap_us_xcap_with_deal_pp is not null) / nullif(sum(india_2024_usd) filter (where gap_us_xcap_with_deal_pp is not null), 0) gdeal,
        sum(india_2024_usd * gap_us_xcap_no_deal_pp) filter (where gap_us_xcap_no_deal_pp is not null) / nullif(sum(india_2024_usd) filter (where gap_us_xcap_no_deal_pp is not null), 0) gnodeal,
        count(*) filter (where gap_now_pp < -0.5) nadv, count(*) filter (where gap_now_pp > 0.5) ndis, count(*) filter (where gap_now_pp is not null) n,
        sum(india_2024_usd) filter (where gap_now_pp < -0.5) vadv, sum(india_2024_usd) filter (where gap_now_pp > 0.5) vdis,
        any_value(tariff_source) src, string_agg(distinct flags, ';') flags
      from relative_duty where importer = ${D.lit(m)}`);
    const worst = await D.q(`select hs6, india_2024_usd, ind_ave_now, rivals_tw_ave_now, gap_now_pp, rival1, flags from relative_duty where importer = ${D.lit(m)} and gap_now_pp > 0.5 order by india_2024_usd desc nulls last limit 100`);
    const d3 = await hsDesc(worst.map((r) => r.hs6));
    for (const r of worst) r.desc = d3(r.hs6);
    const fl = [...new Set((w.flags || '').split(';').filter(Boolean))];
    body.querySelector('#c-rel').innerHTML = `<table class="t"><tbody>
      <tr><td>India applicable AVE now</td><td class="num">${isNum(w.ind) ? num(w.ind, 2) + '%' : NA}</td></tr>
      <tr><td>Top-5 rivals (trade-weighted) now</td><td class="num">${isNum(w.riv) ? num(w.riv, 2) + '%' : NA}</td></tr>
      <tr><td><b>Gap now</b> (India − rivals)</td><td class="num"><b>${gapv(w.gap)}</b></td></tr>
      <tr><td>Gap before India's latest agreement</td><td class="num">${gapv(w.gpre)}</td></tr>
      ${m === 'EUN' ? `<tr><td>Gap at EU-India FTA year 5 <span class="chip st-scheduled">scheduled</span></td><td class="num">${gapv(w.gy5)}</td></tr>` : ''}
      ${m === 'USA' ? `<tr><td>Gap, xcap 301 with deal <span class="chip st-proposed">proposed</span></td><td class="num">${gapv(w.gdeal)}</td></tr><tr><td>Gap, xcap 301 no deal <span class="chip st-proposed">proposed</span></td><td class="num">${gapv(w.gnodeal)}</td></tr>` : ''}
      <tr><td>HS6 where India has a duty advantage (&gt;0.5 pp)</td><td class="num">${int(w.nadv)} of ${int(w.n)} · ${usd(w.vadv)} India exports</td></tr>
      <tr><td>HS6 where India is disadvantaged (&gt;0.5 pp)</td><td class="num">${int(w.ndis)} · ${usd(w.vdis)}</td></tr>
    </tbody></table>
    <div class="card-note">Weights: India's 2024 exports to ${esc(cname(m))} by HS6 (BACI). Main rate source: ${esc(w.src || 'n/a')}. Data flags present: ${esc(fl.join(', ') || 'none')}. ${esc(SRC.relDuty)}</div>
    <h3 style="margin-top:10px">Where India pays more than rivals (by India exports)</h3><div id="c-worst"></div>`;
    table(body.querySelector('#c-worst'), [
      { k: 'hs6', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}?m=${m}">${esc(v)}</a>` }, { k: 'desc', l: 'Product', cls: 'clip' },
      { k: 'india_2024_usd', l: 'India 2024', num: true, f: (v) => usd(v) }, { k: 'ind_ave_now', l: 'India', num: true, f: (v) => (isNum(v) ? num(v, 1) + '%' : NA) },
      { k: 'rivals_tw_ave_now', l: 'Rivals', num: true, f: (v) => (isNum(v) ? num(v, 1) + '%' : NA) }, { k: 'gap_now_pp', l: 'Gap', num: true, f: gapv }, { k: 'rival1', l: 'Top rival', f: (v) => esc(cname(v)) },
    ], worst, { short: true, csv: `india_disadvantaged_${m}` });
  } else body.querySelector('#c-rel').innerHTML = NA_LONG;

  table(body.querySelector('#c-ag'), [
    { k: 'name', l: 'Agreement', f: (v, r) => `<a href="#/agreements/${esc(r.agreement_id)}">${esc(v)}</a>`, cls: 'wrap' },
    { k: 'status', l: 'Status', f: status }, { k: 'eif', l: 'In force', f: (v) => esc(v || '') || NA },
    { k: 'p12', l: 'P(EIF) 12m', num: true, f: (v) => (v == null ? NA : pct(v, 0) + est('analyst judgement')) },
    { k: 'ld', l: 'Latest', cls: 'wrap', f: (v, r) => (v ? `<span class="faint">${esc(r.ldd || '')}</span> ${esc(v)}` : NA) },
  ], ags, { filter: false, short: true, empty: `No India agreement lists ${esc(m)} as a partner.` });
  table(body.querySelector('#c-pm'), [
    { k: 'name', l: 'Measure', cls: 'wrap' }, { k: 'target_country', l: 'Target', cls: 'clip' }, { k: 'status', l: 'Status', f: status }, { k: 'eff', l: 'Effective', f: (v) => esc(v || '') || NA },
    { k: 'for_india', l: 'For India', f: (v) => (v ? `<span class="chip ${v === 'headwind' ? 'st-fail' : v === 'tailwind' ? 'st-pass' : ''}">${esc(v)}</span>` : NA) }, { k: 'rate', l: 'Rate', cls: 'clip' },
  ], pms, { filter: false, short: true, empty: 'No measures recorded for this importer.' });

  if (D.has('opp_market_subsector')) {
    await D.ensure('opp_market_subsector');
    const rows = await D.q(`select sector, subsector, tam_2024_usd, india_2024_usd, sam_usd, dx_fy27, dx_fy29, dx_fy31, dx_fy31_low, dx_fy31_high from opp_market_subsector where importer = ${D.lit(m)} and scenario = 'S1_PW' order by dx_fy31 desc nulls last`);
    body.querySelector('#c-opp').innerHTML = `<div id="c-ot"></div><div class="card-note">${esc(OPP_NOTE)} Scenario ${esc(SCENARIO_LABELS.S1_PW)}.</div>`;
    table(body.querySelector('#c-ot'), [
      { k: 'sector', l: 'Sector', cls: 'clip' }, { k: 'subsector', l: 'Subsector', cls: 'clip' }, { k: 'tam_2024_usd', l: 'Imports 2024', num: true, f: (v) => usd(v) },
      { k: 'india_2024_usd', l: 'India 2024', num: true, f: (v) => usd(v) }, { k: 'sam_usd', l: 'SAM', num: true, f: (v) => usd(v) },
      { k: 'dx_fy27', l: 'FY27', num: true, f: (v) => usd(v) }, { k: 'dx_fy29', l: 'FY29', num: true, f: (v) => usd(v) }, { k: 'dx_fy31', l: 'FY31', num: true, f: (v) => usd(v) },
      { k: 'dx_fy31_low', l: 'low', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_high', l: 'high', num: true, f: (v) => usd(v) },
    ], rows, { short: true, csv: `opp_subsector_${m}`, sortBy: 'dx_fy31' });
  } else body.querySelector('#c-opp').innerHTML = progress('Opportunity by sector', 'Opportunity engine output not present in this build.');
}
