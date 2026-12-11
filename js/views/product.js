// D. Product / HS explorer: search by HS6 code or description -> trade flows, India share history, suppliers,
// tariff schedules by market and origin (incl. EU-India FTA staging and US layers), relative duty now/scheduled/scenarios.
import * as D from '../data.js';
import { esc, table, usd, pct, pp, num, int, NA, NA_LONG, card, kpi, lineChart, barList, progress, est, grade, link, txt, qs, setQS, isNum, chg, errorBox, spinner } from '../ui.js';
import { loadNames, cname, cnameHtml, SRC, importerOptions } from './common.js';
import { IMPORTER_NAMES, SCENARIO_LABELS } from '../config.js';
import { OPP_NOTE } from './exec.js';

const pctv = (v, d = 1) => (isNum(v) ? `${v.toFixed(d)}%` : NA); // values already in % (AVE)
const gapv = (v) => (isNum(v) ? `<span style="color:${v < -0.05 ? 'var(--good)' : v > 0.05 ? 'var(--bad)' : 'inherit'}">${pp(v)}</span>` : NA);

export async function render(host, parts) {
  await loadNames();
  const code = (parts[0] || '').replace(/\D/g, '');
  if (code.length !== 6) return landing(host, parts[0]);
  const h = await D.q1(`select hs_code, description from hs_codes where hs_code = ${D.lit(code)}`);
  if (!h) { host.innerHTML = `<p>HS6 <code>${esc(code)}</code> is not in the HS2012 code list. <a href="#/product">Search</a></p>`; return; }
  const tax = await D.q(`select sector, subsector, product, product_id from product_taxonomy where list_contains(string_split(hs6_list, ','), ${D.lit(code)})`);
  const par = await D.q1(`select product_class, quality_sensitivity, labour_intensity, tag_source, grade from product_params where hs6 = ${D.lit(code)}`);
  host.innerHTML = `<div class="page-head"><h1>HS ${esc(code)}</h1><span class="sub">${esc(h.description)}</span></div>
    <div class="controls">${tax.map((t) => `<a class="chip" href="#/sectors?s=${encodeURIComponent(t.sector)}">${esc(t.sector)}</a><span class="chip">${esc(t.subsector)}</span><span class="chip">${esc(t.product)}</span>`).join('')}
      ${par ? `<span class="chip" title="product_params (${esc(par.tag_source)}, grade ${esc(par.grade)})">class: ${esc(par.product_class || 'n/a')} · quality sensitivity ${esc(par.quality_sensitivity || 'n/a')} ${grade(par.grade)}</span>` : ''}
      <a class="btn" href="#/product">New search</a></div>
    <div class="grid">
      <section class="card span-12" id="p-india"><h2>India's exports of this product<span class="asof">CY 2012–2024 · BACI</span></h2>${spinner('Decrypting India export data…')}</section>
      <section class="card span-12" id="p-mk"><h2>18 target markets: India share and relative duty<span class="asof">imports CY2024 (BACI); duties as of tariff build</span></h2>${spinner('Decrypting market and tariff data…')}</section>
      <div class="span-12" id="p-detail"></div>
      <section class="card span-12" id="p-opp"><h2>Future scenarios${est(OPP_NOTE)}</h2>${spinner()}</section>
      <section class="card span-12"><h2>Indian listed manufacturers</h2>${progress('Company → product mapping', `company_products has ${int(D.rowsOf('company_products'))} rows; product-level company mapping arrives with company research (stage B).`)}</section>
    </div>`;
  const results = await Promise.allSettled([indiaPanel(host, code), marketsPanel(host, code), oppPanel(host, code)]);
  for (const r of results) if (r.status === 'rejected') console.error(r.reason);
}

// ---------------------------------------------------------------- landing / search
async function landing(host, q0) {
  host.innerHTML = `<div class="page-head"><h1>Product & HS code explorer</h1><span class="sub">Search by HS6 code (e.g. 6109, 620342) or product words (e.g. shrimp, cotton t-shirt)</span></div>
    <div class="controls"><input id="p-q" type="search" placeholder="HS code or description" value="${esc(q0 || '')}" style="width:320px" aria-label="Search HS code or description"></div>
    <div id="p-res"></div>
    <section class="card" style="margin-top:12px"><h2>India's largest exports, CY2024<span class="asof">BACI HS12</span></h2><div id="p-top">${spinner('Decrypting India export data…')}</div></section>`;
  const inp = host.querySelector('#p-q'), res = host.querySelector('#p-res');
  let t;
  const run = async () => {
    const s = inp.value.trim();
    if (s.length < 2) { res.innerHTML = ''; return; }
    const isCode = /^\d+$/.test(s.replace(/[.\s]/g, ''));
    const words = s.split(/\s+/).filter(Boolean);
    const where = isCode ? `hs_code like ${D.lit(s.replace(/\D/g, '') + '%')}` : words.map((w) => `description ilike ${D.lit('%' + w + '%')}`).join(' and ');
    const rows = await D.q(`select hs_code, description from hs_codes where level = 6 and ${where} order by hs_code limit 300`);
    table(res, [{ k: 'hs_code', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}">${esc(v)}</a>` }, { k: 'description', l: 'Description (HS2012)', cls: 'wrap' }], rows,
      { short: true, onRow: (r) => { location.hash = `#/product/${r.hs_code}`; }, empty: 'No matching HS6 codes.' });
  };
  inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 150); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const first = res.querySelector('tbody tr[data-i] a'); if (first) location.hash = first.getAttribute('href'); } });
  inp.focus(); if (q0) run();
  if (await D.ensure('india_exports')) {
    const top = await D.q(`select e.hs6, h.description, e.export_value_usd, e.world_share, e.rca, e.export_cagr_5y from india_exports e left join hs_codes h on h.hs_code = e.hs6 where e.year = 2024 order by e.export_value_usd desc limit 100`);
    table(host.querySelector('#p-top'), [
      { k: 'hs6', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}">${esc(v)}</a>` }, { k: 'description', l: 'Description', cls: 'clip' },
      { k: 'export_value_usd', l: 'Exports 2024', num: true, f: (v) => usd(v) }, { k: 'world_share', l: 'World share', num: true, f: (v) => pct(v) },
      { k: 'rca', l: 'RCA', num: true, f: (v) => num(v, 2) }, { k: 'export_cagr_5y', l: 'CAGR 2019–24', num: true, f: (v) => chg(v) },
    ], top, { short: true, csv: 'india_top_exports_2024', sortBy: 'export_value_usd', onRow: (r) => { location.hash = `#/product/${r.hs6}`; } });
  } else host.querySelector('#p-top').innerHTML = NA_LONG;
}

// ---------------------------------------------------------------- India exports
async function indiaPanel(host, code) {
  const el = host.querySelector('#p-india');
  if (!(await D.ensure('india_exports'))) { el.innerHTML = '<h2>India exports</h2>' + NA_LONG; return; }
  const rows = await D.q(`select year, export_value_usd, world_value_usd, world_share, rca, export_cagr_5y, world_cagr_5y, top5_destinations from india_exports where hs6 = ${D.lit(code)} order by year`);
  const r24 = rows.find((r) => r.year === 2024), r19 = rows.find((r) => r.year === 2019);
  const dests = r24?.top5_destinations || [];
  el.innerHTML = `<h2>India's exports of this product<span class="asof">CY 2012–2024 · BACI HS12</span></h2>
    ${!rows.length ? '<p class="muted">India recorded no exports of this HS6 in 2012–2024 (BACI).</p>' : `
    <div class="kpis">${kpi('India exports 2024', usd(r24?.export_value_usd), 'all destinations, USD')}
      ${kpi('Share of world exports 2024', pct(r24?.world_share, 2), r19 && r24 ? `${pp((r24.world_share - r19.world_share) * 100, 2)} vs 2019` : '')}
      ${kpi('RCA 2024', num(r24?.rca, 2), 'Balassa; ≥1 = revealed advantage')}
      ${kpi('India CAGR 2019–24', chg(r24?.export_cagr_5y), `world ${chg(r24?.world_cagr_5y)}`)}
      ${kpi('World trade 2024', usd(r24?.world_value_usd), 'incl. intra-EU')}</div>
    <div class="grid" style="margin-top:10px"><div class="span-7">${lineChart([{ name: 'India share of world exports', color: 'var(--india)', points: rows.map((r) => ({ x: r.year, y: r.world_share, note: usd(r.export_value_usd).replace(/<[^>]+>/g, '') + ' exports' })) }],
      { yFmt: (v) => pct(v, 1), caption: `India exports ÷ world exports of HS ${code}, CY. ${SRC.baci} 2012 base unreliable (−19% vs WB totals).`, label: 'India share of world exports' })}</div>
      <div class="span-5"><h3>Top destinations 2024</h3>${barList(dests.map((d) => ({ label: cname(d.importer), value: d.share, href: IMPORTER_NAMES[d.importer] ? `#/product/${code}?m=${d.importer}` : null, title: `${cname(d.importer)}: ${usd(d.value_usd).replace(/<[^>]+>/g, '')}` })), { fmt: (v) => pct(v, 0), max: 1, caption: 'Share of India\'s exports of this HS6, CY2024 (EU members shown individually).' })}</div></div>`}`;
}

// ---------------------------------------------------------------- markets + detail
async function marketsPanel(host, code) {
  const el = host.querySelector('#p-mk');
  const grp = D.hsGroup('market_hs6', code);
  const okM = grp ? await D.ensure('market_hs6', grp) : false;
  const okT = await D.ensure('relative_duty');
  await D.ensure('tariff_rates');
  if (!okM) { el.innerHTML = '<h2>Markets</h2>' + NA_LONG; return; }
  const rows = await D.q(`
    with m as (select * from market_hs6 where hs6 = ${D.lit(code)}),
    p as (select importer,
        max(total_value_usd) filter (where year = 2024) imp24, max(total_value_usd) filter (where year = 2019) imp19,
        max(india_share) filter (where year = 2014) s14, max(india_share) filter (where year = 2019) s19, max(india_share) filter (where year = 2024) s24,
        max(india_value_usd) filter (where year = 2024) ind24, max(india_rank) filter (where year = 2024) rank24,
        max(n_suppliers) filter (where year = 2024) nsup, max(india_uv_rel) filter (where year = 2024) uvrel
      from m group by importer),
    t as (select importer, struct_extract(top10[1], 'exporter') top_ex, struct_extract(top10[1], 'share') top_sh from m where year = 2024)
    select p.*, t.top_ex, t.top_sh, ${okT ? `r.ind_ave_now, r.rivals_tw_ave_now, r.gap_now_pp, r.gap_pre_agreement_pp, r.gap_eufta_y5_pp, r.gap_us_xcap_with_deal_pp, r.gap_us_xcap_no_deal_pp, r.flags, r.tariff_source` : 'null ind_ave_now'}
    from p left join t using (importer) ${okT ? `left join relative_duty r on r.importer = p.importer and r.hs6 = ${D.lit(code)}` : ''}
    order by p.imp24 desc nulls last`);
  const ranked = [...rows].sort((a, b) => (b.ind24 || 0) - (a.ind24 || 0));
  let sel = qs().get('m');
  if (!rows.some((r) => r.importer === sel)) sel = ranked[0]?.importer || rows[0]?.importer;
  el.innerHTML = `<h2>18 target markets: India share and relative duty<span class="asof">imports CY2024 (BACI) · duties: tariff build ${esc(D.manifest.sources.find((s) => s.key === 'tariff_lines')?.as_of || '')}</span></h2><div id="p-mt"></div>
    <div class="card-note">Click a market for detail. Gap = India's applicable AVE minus rivals' trade-weighted AVE (pp; negative = India pays less). Scheduled/scenario gaps: EU-India FTA year 5 (EIF assumed 2027-04-01, not in force); US excess-capacity 301 proposal with/without deal (proposed). ${esc(SRC.relDuty)}</div>`;
  const t = table(el.querySelector('#p-mt'), [
    { k: 'importer', l: 'Market', f: (v) => cnameHtml(v) },
    { k: 'imp24', l: 'Imports 2024', num: true, f: (v) => usd(v) },
    { k: 's14', l: 'India 2014', num: true, f: (v) => pct(v) }, { k: 's19', l: '2019', num: true, f: (v) => pct(v) }, { k: 's24', l: '2024', num: true, f: (v) => pct(v) },
    { k: 'd5', l: 'Δ 2019–24', num: true, f: (v, r) => (isNum(r.s24) && isNum(r.s19) ? pp((r.s24 - r.s19) * 100) : NA), sort: (r) => (isNum(r.s24) && isNum(r.s19) ? r.s24 - r.s19 : null) },
    { k: 'rank24', l: 'Rank', num: true, f: int, title: 'India\'s rank among suppliers, 2024' },
    { k: 'top_ex', l: 'Top supplier', f: (v, r) => (v ? `${esc(cname(v))} ${pct(r.top_sh, 0)}` : NA) },
    { k: 'ind_ave_now', l: 'India AVE', num: true, f: (v) => pctv(v) }, { k: 'rivals_tw_ave_now', l: 'Rivals AVE', num: true, f: (v) => pctv(v) },
    { k: 'gap_now_pp', l: 'Gap now', num: true, f: gapv },
    { k: 'gap_pre_agreement_pp', l: 'Gap pre-agr.', num: true, f: gapv, title: 'India rate before its latest agreement (counterfactual)' },
    { k: 'sched', l: 'Gap scheduled / scen.', num: true, f: (v, r) => (r.importer === 'EUN' ? `${gapv(r.gap_eufta_y5_pp)} <span class="faint">FTA y5</span>` : r.importer === 'USA' ? `${gapv(r.gap_us_xcap_with_deal_pp)} / ${gapv(r.gap_us_xcap_no_deal_pp)} <span class="faint">deal/no deal</span>` : NA), sort: (r) => r.gap_eufta_y5_pp ?? r.gap_us_xcap_with_deal_pp },
    { k: 'flags', l: 'Flags', cls: 'clip', f: (v) => (v ? `<span class="small" title="${esc(v)}">${esc(v.replace(/;/g, '; '))}</span>` : '') },
  ], rows, { filter: false, csv: `markets_${code}`, onRow: (r) => { sel = r.importer; setQS({ m: sel }); t.rerender(); detail(host, code, sel); }, rowClass: (r) => (r.importer === sel ? 'sel' : '') });
  if (sel) await detail(host, code, sel);
}

async function detail(host, code, m) {
  const el = host.querySelector('#p-detail');
  el.innerHTML = `<section class="card">${spinner(`Loading ${cname(m)}…`)}</section>`;
  try {
    const hist = await D.q(`select year, total_value_usd, india_value_usd, india_share, india_rank, top10, world_uv, india_uv from market_hs6 where hs6 = ${D.lit(code)} and importer = ${D.lit(m)} order by year`);
    const y24 = hist.find((r) => r.year === 2024);
    const top = (y24?.top10 || []);
    const rival = top.find((s) => s.exporter !== 'IND')?.exporter;
    const rivalPts = hist.map((r) => ({ x: r.year, y: (r.top10 || []).find((s) => s.exporter === rival)?.share ?? null, note: rival ? '' : '' }));
    const rel = D.has('relative_duty') ? await D.q1(`select * from relative_duty where importer = ${D.lit(m)} and hs6 = ${D.lit(code)}`) : null;
    const tcodes = D.has('tariff_rates') ? (await D.q(`select distinct tariff_hs6, rev from tariff_rates where importer = ${D.lit(m)} and hs12 = ${D.lit(code)}`)) : [];
    const t22 = tcodes.filter((x) => x.rev === 'HS2022').map((x) => x.tariff_hs6);
    el.innerHTML = `<section class="card"><h2>${esc(cname(m))}: HS ${esc(code)}<span class="asof">market detail</span></h2>
      <div class="grid">
        <div class="span-6"><h3>India share of ${esc(cname(m))} imports</h3>${lineChart([
          { name: 'India', color: 'var(--india)', points: hist.map((r) => ({ x: r.year, y: r.india_share, note: `${usd(r.india_value_usd).replace(/<[^>]+>/g, '')} of ${usd(r.total_value_usd).replace(/<[^>]+>/g, '')}` })) },
          ...(rival ? [{ name: cname(rival), color: 'var(--rival)', points: rivalPts }] : []),
        ], { yFmt: (v) => pct(v, 0), caption: `Shares of ${cname(m)}'s imports of HS ${code}, CY 2014, 2019, 2022–24 (other years not exported). ${rival ? `${cname(rival)} = largest non-India supplier in 2024; missing where outside that year's top 10.` : ''} ${SRC.baci}` })}</div>
        <div class="span-6"><h3>Top suppliers 2024</h3><div id="p-sup"></div></div>
        <div class="span-12" id="p-mon"></div>
        <div class="span-6"><h3>Relative duty: now, scheduled, scenarios</h3><div id="p-rel"></div></div>
        <div class="span-6"><h3>Tariff schedule by origin<span class="faint small"> (${esc(t22.join(', ') || tcodes.map((x) => x.tariff_hs6 + ' ' + x.rev).join(', ') || 'no tariff mapping')})</span></h3><div id="p-tar"></div></div>
        <div class="span-12" id="p-extra"></div>
        <div class="span-12" id="p-mopp"></div>
      </div></section>`;
    table(el.querySelector('#p-sup'), [
      { k: 'exporter', l: 'Supplier', f: (v) => (v === 'IND' ? `<b>${esc(cname(v))}</b>` : esc(cname(v))) },
      { k: 'value_usd', l: 'Value', num: true, f: (v) => usd(v) }, { k: 'share', l: 'Share', num: true, f: (v) => pct(v) },
      { k: 'uv', l: 'Unit value', num: true, f: (v) => (isNum(v) ? `$${num(v, 2)}/kg` : NA) },
      { k: 'uvr', l: 'vs market avg', num: true, f: (v, r) => (isNum(r.uv) && isNum(y24?.world_uv) && y24.world_uv > 0 ? `${num(r.uv / y24.world_uv, 2)}×` : NA), sort: (r) => (isNum(r.uv) && y24?.world_uv ? r.uv / y24.world_uv : null) },
    ], top, { filter: false, short: true, rowClass: (r) => (r.exporter === 'IND' ? 'sel' : ''), foot: `Import-weighted average unit value ${isNum(y24?.world_uv) ? '$' + num(y24.world_uv, 2) + '/kg' : 'unavailable'}; unit values only where quantities are reported.` });
    relPanel(el.querySelector('#p-rel'), rel, m);
    await tariffPanel(el.querySelector('#p-tar'), code, m, rel);
    await monthlyPanel(el.querySelector('#p-mon'), t22.length ? t22 : [code], m, rival);
    await extraPanel(el.querySelector('#p-extra'), code, m, t22);
    await marketOpp(el.querySelector('#p-mopp'), code, m);
  } catch (e) { console.error(e); el.innerHTML = errorBox(e); }
}

function relPanel(el, r, m) {
  if (!r) { el.innerHTML = '<p class="muted">No relative-duty row for this market × HS6 (no 2024 imports, or no tariff mapping).</p>'; return; }
  const rv = [1, 2, 3, 4, 5].map((i) => ({ c: r[`rival${i}`], v: r[`rival${i}_v2024`], a: r[`rival${i}_ave`] })).filter((x) => x.c);
  const rows = [
    ['India now', pctv(r.ind_ave_now), 'Rivals (trade-weighted) now', pctv(r.rivals_tw_ave_now), gapv(r.gap_now_pp)],
    ['India pre-agreement', pctv(r.ind_ave_pre_agreement), r.ind_pre_agreement_basis || '', '', gapv(r.gap_pre_agreement_pp)],
    ['Best rival now', pctv(r.rivals_min_ave_now), '', '', gapv(r.gap_vs_best_rival_now_pp)],
  ];
  if (m === 'EUN') {
    rows.push(['India 1 Jan 2027 (TARIC loaded)', pctv(r.ind_ave_2027_01_01), 'Rivals 2027', pctv(r.rivals_tw_ave_2027), '']);
    for (const y of [1, 3, 5, 7]) rows.push([`India EU-FTA year ${y} <span class="chip st-scheduled">scheduled</span>`, pctv(r[`ind_eufta_y${y}`]), 'Rivals 2027', pctv(r.rivals_tw_ave_2027), gapv(r[`gap_eufta_y${y}_pp`])]);
  }
  if (m === 'USA') {
    rows.push(['India from 1 Jan 2027 <span class="chip st-scheduled">scheduled</span>', pctv(r.ind_us_from_2027_01_01), '', '', gapv(r.gap_us_2027_pp)]);
    rows.push(['India xcap 301, with deal <span class="chip st-proposed">proposed</span>', pctv(r.ind_us_xcap_with_deal), 'Rivals xcap', pctv(r.rivals_tw_ave_us_xcap), gapv(r.gap_us_xcap_with_deal_pp)]);
    rows.push(['India xcap 301, no deal <span class="chip st-proposed">proposed</span>', pctv(r.ind_us_xcap_no_deal), 'Rivals xcap', pctv(r.rivals_tw_ave_us_xcap), gapv(r.gap_us_xcap_no_deal_pp)]);
  }
  let chart = '';
  if (m === 'EUN' && isNum(r.ind_ave_now)) {
    const xs = ['now', '2027', 'y1', 'y3', 'y5', 'y7'];
    const ind = [r.ind_ave_now, r.ind_ave_2027_01_01, r.ind_eufta_y1, r.ind_eufta_y3, r.ind_eufta_y5, r.ind_eufta_y7];
    const riv = [r.rivals_tw_ave_now, r.rivals_tw_ave_2027, r.rivals_tw_ave_2027, r.rivals_tw_ave_2027, r.rivals_tw_ave_2027, r.rivals_tw_ave_2027];
    chart = lineChart([{ name: 'India', color: 'var(--india)', points: ind.map((y, i) => ({ x: i, y })) }, { name: 'Rivals (TW)', color: 'var(--rival)', points: riv.map((y, i) => ({ x: i, y })), dash: true }],
      { xFmt: (i) => xs[i], yFmt: (v) => `${num(v, 1)}%`, height: 170, caption: 'EU tariff path for India: today → TARIC 1 Jan 2027 → EU-India FTA agreement years 1/3/5/7 (scheduled; EIF assumed 2027-04-01; not in force). Rivals held at their 2027 TARIC rates.' });
  }
  el.innerHTML = `${chart}<table class="t"><tbody>${rows.map((x) => `<tr><td>${x[0]}</td><td class="num">${x[1]}</td><td class="faint small">${x[2]}</td><td class="num">${x[3]}</td><td class="num">${x[4]}</td></tr>`).join('')}</tbody></table>
    <h4 style="margin-top:8px">Top-5 rivals (2024 value, excl. India)</h4>
    <table class="t"><thead><tr><th>Rival</th><th class="num">Imports 2024</th><th class="num">AVE now</th><th class="num">India − rival</th></tr></thead><tbody>${rv.map((x) => `<tr><td>${esc(cname(x.c))}</td><td class="num">${usd(x.v)}</td><td class="num">${pctv(x.a)}</td><td class="num">${isNum(x.a) && isNum(r.ind_ave_now) ? gapv(r.ind_ave_now - x.a) : NA}</td></tr>`).join('')}</tbody></table>
    <div class="card-note">Source: ${esc(r.tariff_source || '')} (tariff HS6 ${esc(r.tariff_hs6_codes || '')}); retrieved ${esc(r.retrieved || '')}. Flags: ${esc(r.flags || 'none')}.${r.ind_us_adcvd_cases ? ` US AD/CVD on India: ${esc(r.ind_us_adcvd_cases)} (not included in rates).` : ''} AVEs of specific duties are estimates (grade D). ${esc(SRC.relDuty)}</div>`;
}

async function tariffPanel(el, code, m, rel) {
  if (!D.has('tariff_rates')) { el.innerHTML = NA_LONG; return; }
  const rows = await D.q(`select country, scenario, avg(ave_pct) ave, bool_or(any_missing) miss, bool_or(ave_used) aveu, bool_or(trq) trq, bool_or(adcvd) adcvd, string_agg(distinct source, '; ') src
     from tariff_rates where importer = ${D.lit(m)} and hs12 = ${D.lit(code)} group by all`);
  const scen = [...new Set(rows.map((r) => r.scenario))].sort((a, b) => (a === 'current' ? -1 : b === 'current' ? 1 : a.localeCompare(b)));
  const byC = new Map();
  for (const r of rows) { const o = byC.get(r.country) || { country: r.country, flags: new Set(), src: new Set() }; o[r.scenario] = r.ave; if (r.aveu) o.flags.add('AVE'); if (r.trq) o.flags.add('TRQ'); if (r.adcvd) o.flags.add('AD/CVD'); if (r.miss) o.flags.add('partial'); (r.src || '').split('; ').forEach((s) => s && o.src.add(s)); byC.set(r.country, o); }
  const rivals = new Set(['IND', 'MFN', ...[1, 2, 3, 4, 5].map((i) => rel?.[`rival${i}`]).filter(Boolean)]);
  const list = [...byC.values()].map((o) => ({ ...o, flags: [...o.flags].join(' '), src: [...o.src].join('; '), focus: rivals.has(o.country) ? 0 : 1 }));
  list.sort((a, b) => a.focus - b.focus || (a.country === 'IND' ? -1 : b.country === 'IND' ? 1 : a.country.localeCompare(b.country)));
  table(el, [
    { k: 'country', l: 'Origin', f: (v) => (v === 'IND' ? `<b>${esc(cname(v))}</b>` : esc(cname(v))) },
    ...scen.map((s) => ({ k: s, l: s.replace(/_/g, ' '), num: true, f: (v) => pctv(v, 2) })),
    { k: 'flags', l: 'Flags', cls: 'small' }, { k: 'src', l: 'Source', cls: 'clip small' },
  ], list, { short: true, csv: `tariffs_${m}_${code}`, rowClass: (r) => (r.country === 'IND' ? 'sel' : ''), foot: `Applicable (lowest claimable) rate, simple average over national lines, AVE where specific. India, MFN and top-5 rivals first. ${SRC.hsrev}` });
}

async function monthlyPanel(el, codes, m, rival) {
  if (!['EUN', 'GBR'].includes(m) || !D.has('monthly_shares')) { el.innerHTML = ''; return; }
  const groups = [...new Set(codes.map((c) => D.hsGroup('monthly_shares', c)).filter(Boolean))];
  if (!groups.length) { el.innerHTML = ''; return; }
  await D.ensure('monthly_shares', groups);
  const origins = ['IND', rival].filter(Boolean);
  const rows = await D.q(`
    with base as (select month, origin, sum(value_usd) v from monthly_shares where importer = ${D.lit(m)} and hs6 in (${D.litList(codes)}) group by all),
    tot as (select month, sum(tot) tot from (select month, hs6, max(importer_total_usd) tot from monthly_shares where importer = ${D.lit(m)} and hs6 in (${D.litList(codes)}) group by all) group by month),
    o as (select unnest([${D.litList(origins)}]) origin),
    grid as (select t.month, o.origin, t.tot, coalesce(b.v, 0) v from tot t cross join o left join base b on b.month = t.month and b.origin = o.origin)
    select month, origin, v, tot,
      sum(v) over w / nullif(sum(tot) over w, 0) r12, count(*) over w n
    from grid window w as (partition by origin order by month rows between 11 preceding and current row) order by origin, month`);
  const toX = (mo) => { const [y, mm] = mo.split('-').map(Number); return y + (mm - 1) / 12; };
  const series = origins.map((o, i) => ({ name: o === 'IND' ? 'India' : cname(o), color: i ? 'var(--rival)' : 'var(--india)', points: rows.filter((r) => r.origin === o && r.n >= 12).map((r) => ({ x: toX(r.month), y: r.r12, note: r.month })) }));
  const last = rows.filter((r) => r.origin === 'IND').at(-1)?.month;
  el.innerHTML = `<h3>Recent months: trailing-12-month share of ${esc(cname(m))} imports<span class="faint small"> (HS2022 ${esc(codes.join(', '))}; latest ${esc(last || 'n/a')})</span></h3>
    ${series[0].points.length ? lineChart(series, { yFmt: (v) => pct(v, 1), xFmt: (x) => `${Math.floor(x + 1e-6)}-${String(Math.round((x - Math.floor(x + 1e-6)) * 12) + 1).padStart(2, '0')}`, height: 180, xLabelWidth: 56, caption: `Rolling 12-month value shares (absent month = no trade recorded = 0 by construction of the source). ${SRC.monthly}${m === 'GBR' ? ' UK EU-origin rows are by country of consignment.' : ''} UK CETA in force 15 Jul 2026.` }) : '<p class="muted small">Fewer than 12 months of data.</p>'}`;
}

async function extraPanel(el, code, m, t22) {
  let html = '';
  if (m === 'EUN' && D.has('eu_fta_rates') && t22.length) {
    await D.ensure('eu_fta_rates');
    const eif = D.has('fta_eif_assumptions') ? await D.q1(`select value, note from fta_eif_assumptions where parameter = 'assumed_entry_into_force'`) : null;
    const rows = await D.q(`select tariff_line, any_value(description) description, any_value(staging_category) cat, any_value(base_rate) base,
        max(ad_valorem_pct) filter (where year_offset = 1) y1, max(ad_valorem_pct) filter (where year_offset = 3) y3, max(ad_valorem_pct) filter (where year_offset = 5) y5,
        max(ad_valorem_pct) filter (where year_offset = 7) y7, max(ad_valorem_pct) filter (where year_offset = 11) y11,
        string_agg(distinct specific_text, '; ') spec, string_agg(distinct trq_text, '; ') trq, any_value(pdf_page) page, any_value(source_url) url
      from eu_fta_rates where side = 'EU_imports_from_IND' and hs6 in (${D.litList(t22)}) group by tariff_line order by tariff_line`);
    html += `<h3>EU–India FTA staging: EU tariff on Indian goods <span class="chip st-scheduled">scheduled, not in force</span></h3><div id="p-eufta"></div>
      <div class="card-note">Year 1 = EIF to 31 Dec; later cuts on 1 Jan. EIF assumption: ${esc(eif?.value || 'n/a')} (${esc(eif?.note || '')}). Text published by DG Trade after conclusion (27 Jan 2026), pre-ratification; grade A for the schedule text. Ad valorem part shown; specific/TRQ terms in the last columns.</div>`;
    el.innerHTML = html;
    table(el.querySelector('#p-eufta'), [
      { k: 'tariff_line', l: 'CN8', cls: 'mono' }, { k: 'description', l: 'Description', cls: 'clip' }, { k: 'cat', l: 'Category' }, { k: 'base', l: 'Base rate' },
      ...['y1', 'y3', 'y5', 'y7', 'y11'].map((y) => ({ k: y, l: y, num: true, f: (v) => pctv(v, 1) })),
      { k: 'spec', l: 'Specific', cls: 'clip small' }, { k: 'trq', l: 'TRQ', cls: 'clip small' }, { k: 'url', l: 'Source', f: (v, r) => link(v, `p.${r.page || '?'}`) },
    ], rows, { short: true, filter: rows.length > 10, csv: `eu_fta_${code}` });
    return;
  }
  if (m === 'USA' && D.has('us_duty') && t22.length) {
    await D.ensure('us_duty');
    const rows = await D.q(`select origin, scenario, sum(eff_avg * n_lines) / sum(n_lines) eff, max(eff_max) mx, min(eff_min) mn, any_value(status) st, string_agg(distinct s232_layers, '; ') s232, string_agg(distinct confidence, '/') conf, bool_or(any_non_av) nonav
      from us_duty where hs6 in (${D.litList(t22)}) and origin in ('IND','MFN','CHN','VNM','BGD','MEX','THA','IDN','MYS','KHM','PAK','LKA','TUR','JPN','KOR','EUN','GBR','CAN') group by all`);
    const scen = ['current', 'from_2027_01_01', 'xcap_with_deal', 'xcap_no_deal'];
    const by = new Map();
    for (const r of rows) { const o = by.get(r.origin) || { origin: r.origin }; o[r.scenario] = r.eff; o.s232 = o.s232 || r.s232; o.conf = r.conf; o.range = `${num(r.mn, 1)}–${num(r.mx, 1)}%`; by.set(r.origin, o); }
    el.innerHTML = `<h3>US effective duty by origin (MFN/FTA + Chapter 99 layers)</h3><div id="p-us"></div><div class="card-note">current = in force; from_2027_01_01 = scheduled; xcap_* = proposed excess-capacity Section 301 (FR Doc 2026-24550), low confidence on exemptions (Annex A image-only). AD/CVD never added (shown on the relative-duty panel). HTS10 simple average.</div>`;
    table(el.querySelector('#p-us'), [{ k: 'origin', l: 'Origin', f: (v) => (v === 'IND' ? `<b>${esc(cname(v))}</b>` : esc(cname(v))) },
      ...scen.map((s) => ({ k: s, l: s.replace(/_/g, ' '), num: true, f: (v) => pctv(v, 1) })), { k: 'range', l: 'Line range (current)' }, { k: 's232', l: '232 layers', cls: 'clip small' }, { k: 'conf', l: 'Confidence' }],
    [...by.values()].sort((a, b) => (a.origin === 'IND' ? -1 : b.origin === 'IND' ? 1 : (b.current ?? -1) - (a.current ?? -1))), { short: true, filter: false, csv: `us_duty_${code}`, rowClass: (r) => (r.origin === 'IND' ? 'sel' : '') });
    return;
  }
  if (m === 'GBR' && D.has('hs6_duty_summary') && t22.length) {
    await D.ensure('hs6_duty_summary');
    const rows = await D.q(`select scenario, origin, n_national_lines, simple_avg_pct, trade_weighted_avg_pct, min_line_pct, max_line_pct, dominant_regime, trq_available, max_additional_av_pct from hs6_duty_summary where importer = 'GBR' and hs6 in (${D.litList(t22)}) order by origin = 'IND' desc, scenario, origin`);
    el.innerHTML = `<h3>UK line-level duty summary (incl. pre-CETA counterfactual)</h3><div id="p-uk"></div>`;
    table(el.querySelector('#p-uk'), [{ k: 'scenario', l: 'Scenario' }, { k: 'origin', l: 'Origin', f: (v) => esc(cname(v)) }, { k: 'n_national_lines', l: 'Lines', num: true, f: int },
      { k: 'simple_avg_pct', l: 'Simple avg', num: true, f: (v) => pctv(v, 2) }, { k: 'trade_weighted_avg_pct', l: 'Trade-wtd', num: true, f: (v) => pctv(v, 2) },
      { k: 'min_line_pct', l: 'Min', num: true, f: (v) => pctv(v, 1) }, { k: 'max_line_pct', l: 'Max', num: true, f: (v) => pctv(v, 1) }, { k: 'dominant_regime', l: 'Regime' }, { k: 'trq_available', l: 'TRQ', f: (v) => (v ? 'yes' : '') }],
    rows, { short: true, filter: false, csv: `uk_duty_${code}` });
    return;
  }
  el.innerHTML = '';
}

async function marketOpp(el, code, m) {
  if (!D.has('opp_market_product')) { el.innerHTML = ''; return; }
  await D.ensure('opp_market_product', m);
  const rows = await D.q(`select scenario, tam_2024_usd, sam_usd, india_2024_usd, gap_pre_pp, gap_end_pp, dx_fy27, dx_fy29, dx_fy31, dx_fy31_low, dx_fy31_high, lr_gain_usd, top_rivals_displaced, sized, excluded, flags from opp_market_product where importer = ${D.lit(m)} and hs6 = ${D.lit(code)} order by scenario`);
  if (!rows.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h3>Modelled obtainable export change in ${esc(cname(m))}${est(OPP_NOTE)}</h3><div id="p-mo"></div><div class="card-note">${esc(OPP_NOTE)} Not sized where India's 2024 share &lt; 0.5% or excluded (bullion, HS27, 7113).</div>`;
  table(el.querySelector('#p-mo'), [
    { k: 'scenario', l: 'Scenario', f: (v) => `<span title="${esc(SCENARIO_LABELS[v] || v)}">${esc(v)}</span>` },
    { k: 'gap_pre_pp', l: 'Gap 2024', num: true, f: gapv }, { k: 'gap_end_pp', l: 'Gap end', num: true, f: gapv },
    { k: 'sam_usd', l: 'SAM', num: true, f: (v) => usd(v) }, { k: 'dx_fy27', l: 'FY27', num: true, f: (v) => usd(v) }, { k: 'dx_fy29', l: 'FY29', num: true, f: (v) => usd(v) },
    { k: 'dx_fy31', l: 'FY31', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_low', l: 'FY31 low', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_high', l: 'FY31 high', num: true, f: (v) => usd(v) },
    { k: 'top_rivals_displaced', l: 'Rivals displaced', cls: 'clip' }, { k: 'flags', l: 'Flags', cls: 'clip small' },
  ], rows, { short: true, filter: false, csv: `opp_${m}_${code}` });
}

async function oppPanel(host, code) {
  const el = host.querySelector('#p-opp');
  if (!D.has('opp_product_rollup')) { el.innerHTML = `<h2>Future scenarios</h2>${progress('Scenario projections', 'Opportunity engine output not present in this build.')}`; return; }
  await D.ensure('opp_product_rollup');
  const rows = await D.q(`select scenario, tam_2024_usd, sam_usd, india_to_18_markets_2024_usd, lr_gain_usd, dx_fy27, dx_fy29, dx_fy31, dx_fy31_low, dx_fy31_high, headroom_ratio_fy31, top_markets_fy31, top_rivals_displaced_fy31 from opp_product_rollup where level = 'hs6' and key = ${D.lit(code)} order by scenario`);
  el.innerHTML = `<h2>Future scenarios: all 18 markets${est(OPP_NOTE)}<span class="asof">opp-v1.0 · FY = Indian fiscal year</span></h2><div id="p-ot"></div><div class="card-note">${esc(OPP_NOTE)} ${Object.entries(SCENARIO_LABELS).map(([k, v]) => `${k}: ${v}`).join(' · ')}</div>`;
  table(el.querySelector('#p-ot'), [
    { k: 'scenario', l: 'Scenario', f: (v) => `<span title="${esc(SCENARIO_LABELS[v] || v)}">${esc(v)}</span>` },
    { k: 'india_to_18_markets_2024_usd', l: 'India→18 mkts 2024', num: true, f: (v) => usd(v) }, { k: 'sam_usd', l: 'SAM', num: true, f: (v) => usd(v) },
    { k: 'dx_fy27', l: 'FY27', num: true, f: (v) => usd(v) }, { k: 'dx_fy29', l: 'FY29', num: true, f: (v) => usd(v) }, { k: 'dx_fy31', l: 'FY31', num: true, f: (v) => usd(v) },
    { k: 'dx_fy31_low', l: 'low', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_high', l: 'high', num: true, f: (v) => usd(v) }, { k: 'lr_gain_usd', l: 'Long run', num: true, f: (v) => usd(v) },
    { k: 'top_markets_fy31', l: 'Top markets FY31', cls: 'clip' }, { k: 'top_rivals_displaced_fy31', l: 'Rivals displaced', cls: 'clip' },
  ], rows, { short: true, filter: false, empty: 'Not sized for this HS6 (no cells above the sizing threshold, or excluded).' });
}
