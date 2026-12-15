// J. Scenario tool: (1) modelled scenarios from the opportunity engine by market (read-only), (2) an interactive
// US-branch weighting of the relative-duty gap (pure arithmetic on relative_duty), (3) the assumption register.
// Company projection recalculation awaits the earnings bridge.
import * as D from '../data.js';
import { esc, table, usd, pp, num, int, NA, progress, est, isNum, card, grade, spinner } from '../ui.js';
import { loadNames, cname, SRC } from './common.js';
import { SCENARIO_LABELS } from '../config.js';
import { OPP_NOTE } from './exec.js';
import { prefs } from '../store.js';

export async function render(host) {
  await loadNames();
  const owner = await D.q1(`select value from assumptions where assumption_id = 'owner.us_scenario_probabilities_12m'`);
  // fallback = owner decision of 15 Dec 2026 (interim US deal concluded 14 Dec: deal = 100%); the build value wins when present
  let base = { deal: 1, nodeal: 0, sq: 0 };
  try { const o = JSON.parse(owner?.value || '{}'); base = { deal: o.deal_301_17pct ?? base.deal, nodeal: o.no_deal_301_25pct ?? base.nodeal, sq: o.status_quo_10pct ?? base.sq }; } catch { /* default */ }
  const saved = prefs.get('scen.us', null);
  const w = saved || { ...base };
  host.innerHTML = `<div class="page-head"><h1>Scenario analysis</h1><span class="sub">policy scenarios, probability weights and assumptions</span></div>
    <div class="grid">
      <section class="card span-12"><h2>Modelled scenarios by market${est(OPP_NOTE)}<span class="asof">FY31 vs 2024 policy state</span></h2><div id="j-opp">${spinner()}</div><div class="card-note">${esc(OPP_NOTE)}<br>${Object.entries(SCENARIO_LABELS).map(([k, v]) => `<b>${esc(k)}</b>: ${esc(v)}`).join('<br>')}</div></section>
      <section class="card span-6"><h2>US branch weights → India's relative duty in the US</h2>
        <div class="controls">
          <label>Deal (17%) <input type="number" id="w-deal" step="0.05" min="0" max="1" value="${w.deal}"></label>
          <label>No deal (25%) <input type="number" id="w-nodeal" step="0.05" min="0" max="1" value="${w.nodeal}"></label>
          <label>Status quo (10%) <input type="number" id="w-sq" step="0.05" min="0" max="1" value="${w.sq}"></label>
          <button class="btn" id="w-reset" type="button">Owner defaults (${base.deal}/${base.nodeal}/${base.sq})</button>
        </div><div id="j-us">${spinner('Decrypting tariff data…')}</div>
        <div class="card-note">Arithmetic on tariffs.relative_duty (USA): expected gap = w_deal × gap(xcap with deal) + w_nodeal × gap(xcap no deal) + w_sq × gap(current), weighted by India's 2024 US exports per HS6. Weights are normalised to 1. Illustrative, not a projection; proposal exemptions are low-confidence. ${esc(SRC.relDuty)} Your weights are stored only in this browser.</div></section>
      <section class="card span-6"><h2>Levers awaiting the company model</h2>${progress('Company & sector projection recalculation', `FTA implementation dates, agreement probabilities, currency, pass-through, share capture, incremental margins, FTA utilisation and capacity constraints recalculate company projections once the earnings bridge exists (projections: ${int(D.rowsOf('projections'))} rows, scenarios: ${int(D.rowsOf('scenarios'))}).`)}
        <h3 style="margin-top:10px">EU–India FTA entry-into-force parameter</h3><div id="j-eif"></div></section>
      <section class="card span-12"><h2>Assumption register<span class="asof">layer 4</span></h2><div id="j-as"></div></section>
    </div>`;

  // (1) opportunity scenarios
  if (D.has('opp_market_total')) {
    await D.ensure('opp_market_total');
    const rows = await D.q(`select importer, scenario, tam_2024_usd, india_2024_usd, sam_usd, dx_fy27, dx_fy29, dx_fy31, dx_fy31_low, dx_fy31_high, gains_fy31, losses_fy31 from opp_market_total`);
    const scen = [...new Set(rows.map((r) => r.scenario))];
    const by = new Map();
    for (const r of rows) { const o = by.get(r.importer) || { importer: r.importer, india_2024_usd: r.india_2024_usd }; o[r.scenario] = r.dx_fy31; by.set(r.importer, o); }
    const total = { importer: 'TOTAL', india_2024_usd: rows.filter((r) => r.scenario === scen[0]).reduce((a, r) => a + (r.india_2024_usd || 0), 0) };
    for (const s of scen) total[s] = rows.filter((r) => r.scenario === s).reduce((a, r) => a + (r.dx_fy31 || 0), 0);
    table(host.querySelector('#j-opp'), [{ k: 'importer', l: 'Market', f: (v) => (v === 'TOTAL' ? '<b>All 18</b>' : `<a href="#/country/${esc(v)}">${esc(cname(v))}</a>`) },
      { k: 'india_2024_usd', l: 'India exports 2024', num: true, f: (v) => usd(v) }, ...scen.map((s) => ({ k: s, l: `${s} FY31`, num: true, f: (v) => usd(v), title: SCENARIO_LABELS[s] || s }))],
    [total, ...[...by.values()].sort((a, b) => (b.india_2024_usd || 0) - (a.india_2024_usd || 0))], { filter: false, csv: 'scenarios_by_market', short: true });
  } else host.querySelector('#j-opp').innerHTML = progress('Scenario outputs', 'Opportunity engine output not present in this build.');

  // (2) US weights
  let us = [];
  if (await D.ensure('relative_duty')) us = await D.q(`select hs6, india_2024_usd w, gap_now_pp g0, gap_us_xcap_with_deal_pp g1, gap_us_xcap_no_deal_pp g2, left(hs6, 2) hs2 from relative_duty where importer = 'USA' and india_2024_usd > 0`);
  const calc = () => {
    const get = (id) => Math.max(0, +host.querySelector(id).value || 0);
    let a = get('#w-deal'), b = get('#w-nodeal'), c = get('#w-sq'); const s = a + b + c || 1; a /= s; b /= s; c /= s;
    try { prefs.set('scen.us', { deal: +host.querySelector('#w-deal').value, nodeal: +host.querySelector('#w-nodeal').value, sq: +host.querySelector('#w-sq').value }); } catch { /* ignore */ }
    let W = 0, G = 0, G0 = 0, G1 = 0, G2 = 0; const ch = new Map();
    for (const r of us) {
      if (![r.g0, r.g1, r.g2].every(isNum)) continue;
      const e = a * r.g1 + b * r.g2 + c * r.g0;
      W += r.w; G += r.w * e; G0 += r.w * r.g0; G1 += r.w * r.g1; G2 += r.w * r.g2;
      const o = ch.get(r.hs2) || { hs2: r.hs2, w: 0, g: 0, g0: 0 }; o.w += r.w; o.g += r.w * e; o.g0 += r.w * r.g0; ch.set(r.hs2, o);
    }
    const chs = [...ch.values()].map((o) => ({ hs2: o.hs2, w: o.w, exp: o.g / o.w, now: o.g0 / o.w, delta: (o.g - o.g0) / o.w })).sort((x, y) => y.w - x.w).slice(0, 25);
    const el = host.querySelector('#j-us');
    el.innerHTML = `<table class="t"><tbody><tr><td>Weights used (normalised)</td><td class="num">${num(a, 2)} / ${num(b, 2)} / ${num(c, 2)}</td></tr>
      <tr><td>Gap today (status quo)</td><td class="num">${pp(G0 / W, 2)}</td></tr><tr><td>Gap, xcap with deal</td><td class="num">${pp(G1 / W, 2)}</td></tr><tr><td>Gap, xcap no deal</td><td class="num">${pp(G2 / W, 2)}</td></tr>
      <tr><td><b>Probability-weighted gap</b>${est('arithmetic weighting of proposed-tariff gaps; not a projection')}</td><td class="num"><b>${pp(G / W, 2)}</b></td></tr>
      <tr><td>India 2024 US exports covered</td><td class="num">${usd(W)}</td></tr></tbody></table>
      <h4 style="margin-top:8px">By HS chapter (largest India exports)</h4><div id="j-ch"></div>`;
    table(el.querySelector('#j-ch'), [{ k: 'hs2', l: 'HS2' }, { k: 'w', l: 'India 2024', num: true, f: (v) => usd(v) }, { k: 'now', l: 'Gap now', num: true, f: (v) => pp(v) }, { k: 'exp', l: 'Weighted', num: true, f: (v) => pp(v) }, { k: 'delta', l: 'Change', num: true, f: (v) => pp(v) }], chs, { filter: false, short: true });
  };
  if (us.length) { for (const id of ['#w-deal', '#w-nodeal', '#w-sq']) host.querySelector(id).addEventListener('input', calc); host.querySelector('#w-reset').addEventListener('click', () => { host.querySelector('#w-deal').value = base.deal; host.querySelector('#w-nodeal').value = base.nodeal; host.querySelector('#w-sq').value = base.sq; calc(); }); calc(); }
  else host.querySelector('#j-us').innerHTML = '<span class="na">unavailable</span>';

  // EIF parameter + assumptions
  const eif = D.has('fta_eif_assumptions') ? await D.q(`select agreement_id, parameter, value, note from fta_eif_assumptions`) : [];
  table(host.querySelector('#j-eif'), [{ k: 'agreement_id', l: 'Agreement' }, { k: 'parameter', l: 'Parameter' }, { k: 'value', l: 'Value' }, { k: 'note', l: 'Note', cls: 'wrap' }], eif, { filter: false, short: true });
  const as = await D.q(`select assumption_id, scope, name, value, unit, low, high, status, grade, rationale from assumptions order by scope, assumption_id`);
  table(host.querySelector('#j-as'), [{ k: 'scope', l: 'Scope' }, { k: 'name', l: 'Assumption', cls: 'wrap' }, { k: 'value', l: 'Value', cls: 'clip' }, { k: 'unit', l: 'Unit' }, { k: 'low', l: 'Low' }, { k: 'high', l: 'High' }, { k: 'status', l: 'Status' }, { k: 'grade', l: 'Grade', f: grade }, { k: 'rationale', l: 'Rationale', cls: 'clip' }], as, { csv: 'assumptions', short: true });
}
