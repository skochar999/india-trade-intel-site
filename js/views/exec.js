// A. Executive dashboard: real data where it exists (policy, catalysts, modelled opportunity aggregates),
// research-in-progress states for company-level rankings/earnings that do not exist yet.
import * as D from '../data.js';
import { esc, card, kpi, progress, usd, date, status, int, est, table, txt, NA } from '../ui.js';
import { staleSources } from '../app.js';
import { SCENARIO_LABELS } from '../config.js';

export const OPP_NOTE = 'Model estimate (opportunity engine opp-v1.0; priors uncalibrated, grade D, basis estimated). Incremental Indian goods exports vs the 2024 policy state, USD, Indian fiscal years (FY31 = Apr 2030–Mar 2031).';

export async function render(host) {
  const m = D.manifest;
  const [cnt, ag, pm] = await Promise.all([
    D.q1(`select count(*) n, count(*) filter (where screen_status = 'pending_stage_b') pend, count(*) filter (where screen_status = 'rejected_stage_a') rej from companies`),
    D.q1(`select count(*) filter (where status = 'operational') op, count(*) filter (where status in ('under_negotiation','negotiations_concluded','under_discussion','signed','interim_agreement_concluded')) neg from agreements`),
    D.q1(`select count(*) filter (where status = 'in_force') inf, count(*) filter (where status = 'proposed') prop from policy_measures`),
  ]);
  const hasOpp = D.has('opp_market_total');
  let tot = null;
  if (hasOpp) { await D.ensure('opp_market_total'); tot = await D.q1(`select sum(dx_fy31) v, sum(dx_fy31_low) lo, sum(dx_fy31_high) hi, sum(gains_fy31) g, sum(losses_fy31) l from opp_market_total where scenario = 'S1_PW'`); }
  const stale = staleSources().filter((s) => s.stale);

  host.innerHTML = `
  <div class="page-head"><h1>Executive dashboard</h1><span class="sub">Data as of ${esc(m.as_of)} · build ${esc(m.build_id)} · model ${esc(m.model_version || 'n/a')}</span></div>
  ${stale.length ? `<div class="banner warn">⚠ ${stale.length} data source(s) stale or lagging: ${stale.map((s) => esc(s.name)).join('; ')}. <a href="#/quality?tab=fresh">Details</a></div>` : ''}
  <div class="kpis" style="margin-bottom:12px">
    ${kpi('Listed universe', int(cnt.n), `${int(cnt.pend)} awaiting stage-B screen · ${int(cnt.rej)} rejected at stage A`)}
    ${kpi('India agreements', `${int(ag.op)} in force`, `${int(ag.neg)} negotiating / concluded`)}
    ${kpi('Tariff & policy measures', `${int(pm.inf)} in force`, `${int(pm.prop)} proposed`)}
    ${tot ? kpi('Modelled export change FY31 (S1-PW)', `${usd(tot.v)}${est(OPP_NOTE)}`, `band ${usd(tot.lo)} to ${usd(tot.hi)} · gains ${usd(tot.g)}, losses ${usd(tot.l)}`) : kpi('Modelled export change', NA, 'opportunity engine not loaded')}
  </div>
  <div class="grid">
    <section class="card span-7"><h2>Important policy developments<span class="asof">latest development per agreement; as of ${esc(m.as_of)}</span></h2><div id="x-dev"></div></section>
    <section class="card span-5"><h2>Upcoming catalysts<span class="asof">agreement milestones (kind = upcoming)</span></h2><div id="x-cat"></div></section>
    <section class="card span-6"><h2>Top emerging opportunities: products${est(OPP_NOTE)}<span class="asof">FY31, S1-PW, 18 markets</span></h2><div id="x-opp"></div><div class="card-note">${esc(OPP_NOTE)}</div></section>
    <section class="card span-6"><h2>Most attractive sectors${est(OPP_NOTE)}<span class="asof">FY31, S1-PW</span></h2><div id="x-sec"></div><div class="card-note">Sector sums of product cells; positive and negative cells net. Click through to the sector view.</div></section>
    <section class="card span-6"><h2>Emerging negative exposures${est('Indicative import-side screen (opp_negative): EU-India FTA cuts on Indian tariffs, scheduled, not in force')}<span class="asof">EU-India FTA, India side</span></h2><div id="x-neg"></div></section>
    <section class="card span-6"><h2>Company-level views</h2>
      ${progress('Top overall beneficiaries', `Needs company exposure cells and the earnings bridge (rankings: ${int(D.rowsOf('rankings'))} rows, projections: ${int(D.rowsOf('projections'))} rows).`)}
      <div style="height:8px"></div>${progress('Biggest expected earnings changes', `Projections table empty (${int(D.rowsOf('projections'))} rows).`)}
      <div style="height:8px"></div>${progress('Most recent ranking changes', `Scores: ${int(D.rowsOf('scores'))} rows.`)}
      <div style="height:8px"></div>${progress('Companies requiring urgent research', `Research backlog table: ${int(D.rowsOf('research_backlog'))} rows; see <a href="#/quality">Data quality</a> for the screening funnel.`)}
    </section>
    <section class="card span-12"><h2>What changed in this build<span class="asof">${esc(m.generated_at || '')}</span></h2><div id="x-chg"></div></section>
  </div>`;

  const dev = await D.q(`select agreement_id, name, status, latest_development_date d, latest_development t from agreements where latest_development is not null order by latest_development_date desc nulls last limit 10`);
  table(host.querySelector('#x-dev'), [
    { k: 'd', l: 'Date', f: date, cls: 'nowrap' },
    { k: 'name', l: 'Agreement', f: (v, r) => `<a href="#/agreements/${esc(r.agreement_id)}">${esc(v)}</a>`, cls: 'wrap' },
    { k: 'status', l: 'Status', f: status },
    { k: 't', l: 'Development', cls: 'wrap' },
  ], dev, { filter: false, short: true, sortBy: 'd' });

  const cat = await D.q(`select m.agreement_id, a.name, m.date::VARCHAR d, m.date_text, m.event, m.certainty from agreement_milestones m join agreements a using (agreement_id)
    where m.kind = 'upcoming' order by coalesce(m.date::VARCHAR, m.date_text, '9999') limit 40`);
  table(host.querySelector('#x-cat'), [
    { k: 'd', l: 'When', f: (v, r) => esc(v || r.date_text || '') || '<span class="na">date unavailable</span>', cls: 'nowrap', sort: (r) => r.d || r.date_text },
    { k: 'name', l: 'Agreement', f: (v, r) => `<a href="#/agreements/${esc(r.agreement_id)}">${esc(v)}</a>` },
    { k: 'event', l: 'Event', cls: 'wrap' }, { k: 'certainty', l: 'Certainty' },
  ], cat, { filter: false, short: true });

  if (D.has('opp_product_rollup')) {
    await D.ensure('opp_product_rollup');
    const top = await D.q(`select key, label, sector, dx_fy31, dx_fy31_low, dx_fy31_high, top_markets_fy31 from opp_product_rollup where level = 'hs6' and scenario = 'S1_PW' order by dx_fy31 desc nulls last limit 12`);
    table(host.querySelector('#x-opp'), [
      { k: 'key', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}">${esc(v)}</a>` }, { k: 'label', l: 'Product', cls: 'clip' },
      { k: 'dx_fy31', l: 'FY31 base', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_low', l: 'low', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_high', l: 'high', num: true, f: (v) => usd(v) },
      { k: 'top_markets_fy31', l: 'Top markets', cls: 'clip' },
    ], top, { filter: false, short: true, sortBy: 'dx_fy31' });
    const sec = await D.q(`select key, label, dx_fy31, dx_fy31_low, dx_fy31_high, tam_2024_usd, india_to_18_markets_2024_usd from opp_product_rollup where level = 'sector' and scenario = 'S1_PW' order by dx_fy31 desc`);
    table(host.querySelector('#x-sec'), [
      { k: 'label', l: 'Sector', f: (v) => `<a href="#/sectors?s=${encodeURIComponent(v)}">${esc(v)}</a>` },
      { k: 'dx_fy31', l: 'FY31 base', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_low', l: 'low', num: true, f: (v) => usd(v) }, { k: 'dx_fy31_high', l: 'high', num: true, f: (v) => usd(v) },
      { k: 'india_to_18_markets_2024_usd', l: 'India→18 mkts 2024', num: true, f: (v) => usd(v) },
    ], sec, { filter: false, short: true, sortBy: 'dx_fy31' });
  } else {
    host.querySelector('#x-opp').innerHTML = progress('Opportunity ranking', 'Opportunity engine output not present in this build.');
    host.querySelector('#x-sec').innerHTML = progress('Sector ranking', 'Opportunity engine output not present in this build.');
  }
  if (D.has('opp_negative')) {
    await D.ensure('opp_negative');
    const neg = await D.q(`select hs6, description, sector, duty_cut_final_pp, imports_from_eu27_2024_usd, exposure_score_usd from opp_negative where not coalesce(excluded_bullion_crude, false) order by exposure_score_usd desc nulls last limit 10`);
    table(host.querySelector('#x-neg'), [
      { k: 'hs6', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}">${esc(v)}</a>` }, { k: 'description', l: 'Product', cls: 'clip' },
      { k: 'duty_cut_final_pp', l: 'India duty cut', num: true, f: (v) => (v == null ? NA : `${v.toFixed(1)} pp`) },
      { k: 'imports_from_eu27_2024_usd', l: 'Imports from EU 2024', num: true, f: (v) => usd(v) },
      { k: 'exposure_score_usd', l: 'Exposure score', num: true, f: (v) => usd(v), title: 'indicative: import-cost saving pool / EU import gain (opp_negative), not an earnings estimate' },
    ], neg, { filter: false, short: true, sortBy: 'exposure_score_usd', foot: 'Full list in Import competition risk (Research desk).' });
  } else host.querySelector('#x-neg').innerHTML = progress('Negative exposures', 'Import-competition screen not present in this build.');

  const log = await D.q(`select run_at, job, status, rows_changed, detail from update_log order by run_at desc, job`);
  const ds = Object.values(m.datasets).filter((d) => d.rows > 0).length;
  host.querySelector('#x-chg').innerHTML = `<p class="small muted">${int(ds)} non-empty datasets in this build; ${int(Object.values(m.datasets).filter((d) => d.rows === 0).length)} research tables still empty (listed in <a href="#/quality">Data quality</a>). Scenario labels: ${Object.entries(SCENARIO_LABELS).map(([k, v]) => `<b>${esc(k)}</b> ${esc(v.replace(/^S[^:]*:\s*/, ''))}`).join(' · ')}</p><div id="x-log"></div>`;
  table(host.querySelector('#x-log'), [
    { k: 'run_at', l: 'Run', f: txt }, { k: 'job', l: 'Job' }, { k: 'status', l: 'Status', f: status }, { k: 'rows_changed', l: 'Rows', num: true, f: int }, { k: 'detail', l: 'Detail', cls: 'wrap' },
  ], log, { filter: false, short: true });
}
