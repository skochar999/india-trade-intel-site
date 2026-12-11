// O. Sources & methodology: source registry, rendered METHODOLOGY.md (+ engine READMEs), assumptions, dataset lineage.
import * as D from '../data.js';
import { esc, table, link, grade, status, int, date, tabs, qs, setQS, txt, NA } from '../ui.js';
import { renderMarkdown } from './common.js';

export async function render(host) {
  host.innerHTML = `<div class="page-head"><h1>Sources & methodology</h1><span class="sub">every number traceable to source, period, table, method, assumptions, model version and confidence</span></div><div id="o-tabs"></div><div id="o-body"></div>`;
  const body = host.querySelector('#o-body');
  const docTab = (name, title) => async () => {
    body.innerHTML = `<div class="grid"><nav class="card span-3" style="align-self:start;position:sticky;top:60px;max-height:80vh;overflow:auto"><h3>${esc(title)}</h3><div class="toc" id="o-toc" style="columns:1"></div></nav><article class="card span-8 prose" id="o-md"></article></div>`;
    if (!D.docs[name]) { body.querySelector('#o-md').innerHTML = '<p class="na">unavailable in this build</p>'; return; }
    await renderMarkdown(body.querySelector('#o-md'), D.docs[name], { toc: body.querySelector('#o-toc') });
  };
  const T = {
    registry: async () => {
      const rows = await D.q(`select source_id, name, url, publisher, category, coverage, granularity, history, update_frequency, access_method, cost, licence, reachable, reliability, last_success, known_limitations, recommended_use, verification from sources order by category, name`);
      body.innerHTML = '<div id="o-reg"></div>';
      table(body.querySelector('#o-reg'), [
        { k: 'name', l: 'Source', f: (v, r) => `${esc(v)}<div class="faint small mono">${esc(r.source_id)}</div>`, cls: 'wrap' }, { k: 'url', l: 'Link', f: (v) => link(v) },
        { k: 'category', l: 'Category' }, { k: 'coverage', l: 'Coverage', cls: 'clip' }, { k: 'update_frequency', l: 'Frequency' }, { k: 'access_method', l: 'Access', cls: 'clip' },
        { k: 'cost', l: 'Cost', cls: 'clip' }, { k: 'reachable', l: 'Reachable' }, { k: 'reliability', l: 'Reliability' }, { k: 'last_success', l: 'Last pull', f: date },
        { k: 'known_limitations', l: 'Limitations', cls: 'clip' }, { k: 'recommended_use', l: 'Use', cls: 'clip' },
      ], rows, { csv: 'source_registry' });
    },
    method: docTab('METHODOLOGY.md', 'Methodology'),
    opp: docTab('OPPORTUNITY_README.md', 'Opportunity engine'),
    tariff: docTab('TARIFFS_WAVE2_README.md', 'Tariff engine'),
    assumptions: async () => {
      const rows = await D.q(`select assumption_id, scope, name, value, unit, low, high, status, grade, rationale, calibration_source, version, as_of from assumptions order by scope, assumption_id`);
      body.innerHTML = '<div id="o-as"></div><p class="card-note">Layer 4 (assumptions). status "prior" = METHODOLOGY default, uncalibrated; "owner_decision" = set by the owner. Opportunity-engine parameters (sigma, lags, pass-through, utilisation, freight) are in the Opportunity engine tab.</p>';
      table(body.querySelector('#o-as'), [
        { k: 'assumption_id', l: 'ID', cls: 'mono small' }, { k: 'scope', l: 'Scope' }, { k: 'name', l: 'Name', cls: 'wrap' }, { k: 'value', l: 'Value', cls: 'clip' }, { k: 'unit', l: 'Unit' },
        { k: 'low', l: 'Low' }, { k: 'high', l: 'High' }, { k: 'status', l: 'Status', f: (v) => `<span class="chip ${v === 'prior' ? 'st-warn' : 'st-pass'}">${esc(v || '')}</span>` }, { k: 'grade', l: 'Grade', f: grade },
        { k: 'rationale', l: 'Rationale', cls: 'clip' }, { k: 'calibration_source', l: 'Calibration source', cls: 'clip' }, { k: 'version', l: 'Version' }, { k: 'as_of', l: 'As of', f: date },
      ], rows, { csv: 'assumptions' });
    },
    lineage: async () => {
      const m = D.manifest;
      body.innerHTML = `<section class="card"><h2>Data sources and dates in this build</h2><div id="o-src"></div></section><section class="card" style="margin-top:12px"><h2>Datasets (lineage)</h2><div id="o-ds"></div>
        <p class="card-note">Build ${esc(m.build_id)} · exported ${esc(m.generated_at)} · intel model ${esc(m.model_version || 'n/a')} · opportunity model ${esc(m.opp_model_version || 'n/a')}. Every bundle is AES-256-GCM encrypted; sha256 of ciphertext verified on download.</p></section>`;
      table(body.querySelector('#o-src'), [{ k: 'name', l: 'Source', cls: 'wrap' }, { k: 'as_of', l: 'Refreshed', f: date }, { k: 'period_end', l: 'Data to', f: date }, { k: 'kind', l: 'Kind' }, { k: 'note', l: 'Note', cls: 'wrap' }], m.sources, { filter: false });
      table(body.querySelector('#o-ds'), [{ k: 'name', l: 'Dataset', cls: 'mono' }, { k: 'rows', l: 'Rows', num: true, f: int }, { k: 'source', l: 'Source table' }, { k: 'as_of', l: 'As of' }, { k: 'description', l: 'Description', cls: 'wrap' }, { k: 'part', l: 'Partitioned by' }],
        Object.values(m.datasets).map((d) => ({ ...d, part: d.partition ? `${d.partition.key} (${Object.keys(d.partition.map).length})` : '' })), { csv: 'datasets' });
    },
    grades: async () => {
      body.innerHTML = `<section class="card prose"><h2>Grades, basis and conventions</h2>
        <p><b>Grade</b>: ${['A legal / customs / audited / statutory', 'B management / concall / rating report', 'C industry research / commercial DB / reputable news', 'D inference / indirect estimate', 'E speculation / unverified'].map((g) => `${grade(g[0])} ${esc(g.slice(2))}`).join('<br>')}</p>
        <p><b>Basis</b>: reported · verified · derived · estimated · unverified · unavailable. Missing values are shown as “–” or “unavailable”, never as 0; absence of disclosure ≠ no exposure.</p>
        <p><b>Units</b>: Indian company figures in INR crore (₹ cr); global trade in USD (m / bn) with original currencies preserved in the data. Indian fiscal years are written FY27 (Apr 2026–Mar 2027); calendar years as 2024 / CY2024. Percentage changes (%) are distinct from percentage-point changes (pp).</p>
        <p><b>Status</b>: announced / concluded / signed ≠ implemented. A tariff is “in force” only with a customs/legal notification; “scheduled” = loaded in an official schedule with a future date or in a pre-ratification treaty text; “proposed” = not adopted.</p>
        <p><b>Estimates</b> are marked <span class="est">est.</span> with a tooltip naming the model and its grade.</p></section>`;
    },
  };
  const sel = qs().get('tab') || 'registry';
  tabs(host.querySelector('#o-tabs'), [
    { id: 'registry', label: `Source registry (${int(D.rowsOf('sources'))})` }, { id: 'method', label: 'Methodology' }, { id: 'opp', label: 'Opportunity engine' }, { id: 'tariff', label: 'Tariff engine' },
    { id: 'assumptions', label: `Assumptions (${int(D.rowsOf('assumptions'))})` }, { id: 'lineage', label: 'Data lineage' }, { id: 'grades', label: 'Grades & conventions' },
  ], (id) => { setQS({ tab: id }); T[id](); }, sel);
  await (T[sel] || T.registry)();
}
