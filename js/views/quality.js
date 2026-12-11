// L. Research & data quality: DQ checks, screening funnel, geography verification, tiers, datasets, freshness, issues.
import * as D from '../data.js';
import { esc, table, int, pct, status, kpi, NA, tabs, qs, setQS, txt, progress, date, link } from '../ui.js';
import { staleSources } from '../app.js';
import { renderMarkdown } from './common.js';

export async function render(host) {
  const c = await D.q1(`select count(*) n,
      count(*) filter (where screen_status = 'pending_stage_b') pend, count(*) filter (where screen_status = 'rejected_stage_a') rej,
      count(*) filter (where research_tier is not null) tiered from companies`);
  const geo = await D.q1(`with g as (select isin, bool_or(basis in ('reported','verified')) ok, bool_or(basis in ('estimated','derived')) est, bool_or(basis = 'unverified') unv, count(*) n from v_company_geo_current group by isin)
      select count(*) any_geo, count(*) filter (where ok) verified, count(*) filter (where not ok and est) est_only, count(*) filter (where not ok and not est and unv) unv_only, sum(n) n_rows from g`);
  const audit = await D.q(`select verdict, count(*) n from company_audit group by 1 order by 2 desc`);
  const ver = D.has('company_verification') ? await D.q1(`select count(distinct isin) n, count(*) filter (where exposure_ok = false) corr, count(*) filter (where confidence = 'high') hi from company_verification`) : null;
  const dq = await D.q(`select check_id, run_at, table_name, check_name, status, detail from data_quality_checks order by case status when 'fail' then 0 when 'warn' then 1 when 'info' then 2 else 3 end, check_id`);
  const dqs = Object.fromEntries((await D.q(`select status, count(*) n from data_quality_checks group by 1`)).map((r) => [r.status, r.n]));
  const conflicts = (await D.q(`select agreement_id, name, summary_json from agreements`)).filter((a) => { try { return (JSON.parse(a.summary_json).conflicts || []).length > 0; } catch { return false; } });
  const auditConf = await D.q1(`select count(*) n from company_audit where flags like '%conflict%'`);
  const stale = staleSources();
  const ds = Object.values(D.manifest.datasets);

  host.innerHTML = `<div class="page-head"><h1>Research & data quality</h1><span class="sub">coverage, verification, freshness and open issues · build ${esc(D.manifest.build_id)}</span></div>
    <div class="kpis" style="margin-bottom:12px">
      ${kpi('Listed universe', int(c.n), 'ISIN entities (NSE + BSE + SME)')}
      ${kpi('Screened (stage A)', int(c.n), `${int(c.pend)} pending stage B · ${int(c.rej)} rejected`)}
      ${kpi('Companies mapped to products', '…', `company_products: ${int(D.rowsOf('company_products'))} rows`)}
      ${kpi('With any geography rows', int(geo.any_geo), `${int(geo.n_rows)} current rows (legacy + audit)`)}
      ${kpi('Verified / reported geography', int(geo.verified), `${pct(geo.verified / c.n, 1)} of universe`)}
      ${kpi('Phase-4 verified (filings)', ver ? int(ver.n) : '<span class="na">not started</span>', ver ? `${int(ver.corr)} first-pass exposures corrected · ${int(ver.hi)} high confidence` : 'company_verification')}
      ${kpi('Relying on estimates only', int(geo.est_only), `${int(geo.unv_only)} more with unverified legacy rows only`)}
      ${kpi('Research tiers assigned', int(c.tiered), `${int(c.n - c.tiered)} unassigned (tiers arrive with stage B)`)}
      ${kpi('DQ checks', `${int(dqs.pass || 0)} pass`, `${int(dqs.warn || 0)} warn · ${int(dqs.fail || 0)} fail · ${int(dqs.info || 0)} info`)}
      ${kpi('Stale sources', int(stale.filter((s) => s.stale).length), `of ${stale.length} tracked`)}
      ${kpi('Conflicting sources', int(conflicts.length + (auditConf?.n || 0)), `${conflicts.length} agreements · ${int(auditConf?.n)} audited companies`)}
    </div>
    <div id="l-tabs"></div><div id="l-body"></div>`;
  // fix the products KPI (no fake zero: show count of distinct ISINs only if the table has rows)
  const prodK = host.querySelectorAll('.kpi')[2];
  if (D.rowsOf('company_products')) { const r = await D.q1('select count(distinct isin) n from company_products'); prodK.querySelector('.v').innerHTML = int(r.n); }
  else prodK.querySelector('.v').innerHTML = '<span class="na">not started</span>';

  const body = host.querySelector('#l-body');
  const T = {
    funnel: async () => {
      const rows = await D.q(`select relevance_class, screen_status, count(*) n, count(*) filter (where liquidity_flag like 'illiquid%') illiquid, sum(mcap_cr) mcap from companies group by all order by n desc`);
      const hs = await D.q1(`select count(distinct hs6) n from product_taxonomy, unnest(string_split(hs6_list, ',')) t(hs6)`);
      body.innerHTML = `<div class="grid"><section class="card span-7"><h2>Screening funnel by stage-A relevance class</h2><div id="l-f"></div>
        <div class="card-note">Classes from pipelines/universe/industry_relevance.py (G goods exporter, C commodity, S services, L logistics, T trading, M import-competing, N not trade-relevant). Stage B (company-level screen) not started.</div></section>
        <section class="card span-5"><h2>Coverage</h2><dl class="kv">
          <dt>HS6 codes in taxonomy</dt><dd>${int(hs.n)} (HS2012) in ${int(D.rowsOf('product_taxonomy'))} product groups</dd>
          <dt>Destination markets</dt><dd>${int((D.manifest.target_importers || []).length)} tariff-engine markets; ${D.has('importer_suppliers') ? 'BACI for all importers' : ''}</dd>
          <dt>Re-verified companies</dt><dd>${audit.map((a) => `${esc(a.verdict)}: ${int(a.n)}`).join(' · ') || NA}</dd>
          <dt>Research completeness by sector</dt><dd>${progress('Sector completeness', 'Needs stage-B screening and company_products mapping.')}</dd>
        </dl></section></div>`;
      table(body.querySelector('#l-f'), [{ k: 'relevance_class', l: 'Class' }, { k: 'screen_status', l: 'Status', f: status }, { k: 'n', l: 'Companies', num: true, f: int }, { k: 'illiquid', l: 'Illiquid', num: true, f: int }, { k: 'mcap', l: 'Mcap ₹ cr', num: true, f: int }], rows, { filter: false, short: true, csv: 'screen_funnel' });
    },
    dq: async () => {
      body.innerHTML = '<div id="l-dq"></div>';
      table(body.querySelector('#l-dq'), [{ k: 'check_id', l: 'ID' }, { k: 'status', l: 'Status', f: status }, { k: 'table_name', l: 'Table' }, { k: 'check_name', l: 'Check', cls: 'clip' }, { k: 'detail', l: 'Detail', cls: 'wrap' }, { k: 'run_at', l: 'Run', f: date }], dq, { csv: 'dq_checks' });
    },
    fresh: async () => {
      const srcNull = await D.q1(`select count(*) n, count(*) filter (where last_success is null) never from sources`);
      body.innerHTML = `<div id="l-fr"></div><p class="card-note">Stale = not refreshed within the threshold for its kind, or its latest period is older than the expected publication lag. Source registry: ${int(srcNull.never)} of ${int(srcNull.n)} registered sources have no recorded successful pull (last_success empty).</p>`;
      table(body.querySelector('#l-fr'), [{ k: 'stale', l: 'Status', f: (v) => (v ? '<span class="chip st-fail">stale</span>' : '<span class="chip st-pass">fresh</span>') }, { k: 'name', l: 'Source', cls: 'wrap' }, { k: 'as_of', l: 'Refreshed', f: date }, { k: 'period_end', l: 'Data to', f: date }, { k: 'kind', l: 'Kind' }, { k: 'reasons', l: 'Why', f: (v) => esc((v || []).join('; ')) }, { k: 'note', l: 'Note', cls: 'wrap' }], stale, { filter: false, csv: 'freshness' });
    },
    datasets: async () => {
      body.innerHTML = '<div id="l-ds"></div><p class="card-note">Empty datasets are research tables not yet populated ("missing datasets"); views show research-in-progress states for them.</p>';
      table(body.querySelector('#l-ds'), [{ k: 'name', l: 'Dataset' }, { k: 'rows', l: 'Rows', num: true, f: (v) => (v ? int(v) : '<span class="chip st-fail">empty</span>'), sort: (r) => r.rows }, { k: 'description', l: 'Description', cls: 'wrap' }, { k: 'source', l: 'Source' }, { k: 'as_of', l: 'As of' }, { k: 'nb', l: 'Bundles', num: true, f: int }],
        ds.map((d) => ({ ...d, nb: d.bundles.length })), { csv: 'datasets', sortBy: 'rows', desc: false });
    },
    conflicts: async () => {
      const ac = await D.q(`select nse_symbol, verdict, verdict_note, flags, confidence, isin from company_audit order by verdict`);
      body.innerHTML = `<section class="card"><h2>Agreements with conflicting sources</h2><ul>${conflicts.map((a) => `<li><a href="#/agreements/${esc(a.agreement_id)}">${esc(a.name)}</a></li>`).join('') || '<li class="muted">none</li>'}</ul></section>
        <section class="card" style="margin-top:12px"><h2>Company re-verification (audit 11 Dec 2026)</h2><div id="l-au"></div></section>`;
      table(body.querySelector('#l-au'), [{ k: 'nse_symbol', l: 'Company', f: (v, r) => `<a href="#/company/${esc(r.isin)}">${esc(v || r.isin)}</a>` }, { k: 'verdict', l: 'Verdict', f: (v) => `<span class="chip ${/material/.test(v) ? 'st-fail' : /correct/.test(v) ? 'st-pass' : 'st-warn'}">${esc(v)}</span>` }, { k: 'confidence', l: 'Confidence' }, { k: 'flags', l: 'Flags', cls: 'clip small' }, { k: 'verdict_note', l: 'Note', cls: 'wrap' }], ac, { csv: 'company_audit' });
    },
    issues: async () => {
      body.innerHTML = `<div class="grid"><section class="card span-6"><h2>Known issues</h2><div class="prose" id="l-ki"></div></section><section class="card span-6"><h2>Unresolved questions & priority research backlog</h2><div class="prose" id="l-bl"></div></section></div>`;
      await renderMarkdown(body.querySelector('#l-ki'), D.docs['KNOWN_ISSUES.md'] || '_unavailable_');
      await renderMarkdown(body.querySelector('#l-bl'), D.docs['RESEARCH_BACKLOG.md'] || '_unavailable_');
    },
  };
  const sel = qs().get('tab') || 'funnel';
  tabs(host.querySelector('#l-tabs'), [
    { id: 'funnel', label: 'Coverage & funnel' }, { id: 'dq', label: `DQ checks (${dq.length})` }, { id: 'fresh', label: 'Freshness' },
    { id: 'datasets', label: 'Datasets' }, { id: 'conflicts', label: 'Conflicts & audit' }, { id: 'issues', label: 'Issues & backlog' },
  ], (id) => { setQS({ tab: id }); T[id](); }, sel);
  await (T[sel] || T.funnel)();
}
