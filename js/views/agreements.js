// B. Trade agreement tracker: status chips, milestones, EIF probabilities (judgement), sources with grades.
import * as D from '../data.js';
import { esc, table, status, date, pct, grade, basis, link, linkify, card, progress, NA, NA_LONG, txt, est, int } from '../ui.js';
import { IMPORTER_NAMES } from '../config.js';

const PROB_NOTE = 'Entry-into-force probability: analyst judgement (agreements workstream), not a model output; reasoning shown on the agreement page.';

export async function render(host, parts) {
  if (parts[0]) return detail(host, parts[0]);
  const rows = await D.q(`select a.agreement_id, a.name, a.partners, a.status, a.entry_into_force::VARCHAR eif, a.signed::VARCHAR signed, a.concluded::VARCHAR concluded,
      a.eif_probability_12m p12, a.eif_probability_24m p24, a.latest_development_date ldd, a.latest_development ld, a.as_of::VARCHAR as_of,
      a.sources_json,
      (select count(*) from agreement_milestones m where m.agreement_id = a.agreement_id and m.kind = 'upcoming') n_up
    from agreements a order by case a.status when 'signed' then 0 when 'interim_agreement_concluded' then 0 when 'negotiations_concluded' then 0 when 'under_negotiation' then 1 when 'under_discussion' then 2 else 3 end, a.eif_probability_12m desc nulls last, a.name`);
  for (const r of rows) { try { r.n_src = JSON.parse(r.sources_json || '[]').length; } catch { r.n_src = null; } delete r.sources_json; }
  const statuses = [...new Set(rows.map((r) => r.status))];
  host.innerHTML = `<div class="page-head"><h1>Trade agreement tracker</h1><span class="sub">${int(rows.length)} India agreements · as of ${esc(rows[0]?.as_of || '')} · announced/concluded/signed ≠ implemented: "in force" requires a customs/legal notification</span></div>
    <div class="controls"><span class="small muted">Status:</span><div class="pills" id="ag-st">${statuses.map((s) => `<button type="button" class="pill" aria-pressed="true" data-s="${esc(s)}">${esc(s.replace(/_/g, ' '))} (${rows.filter((r) => r.status === s).length})</button>`).join('')}</div></div>
    <div id="ag-t"></div>
    <p class="card-note">Probabilities are ${esc(PROB_NOTE)} Dates are NULL where sources give only month/year (verbatim text on the agreement page).</p>`;
  const on = new Set(statuses);
  const cols = [
    { k: 'name', l: 'Agreement', f: (v, r) => `<a href="#/agreements/${esc(r.agreement_id)}">${esc(v)}</a>`, cls: 'wrap' },
    { k: 'partners', l: 'Partners', f: (v) => esc((v || '').split(',').join(', ')), cls: 'clip' },
    { k: 'status', l: 'Status', f: status },
    { k: 'eif', l: 'In force since', f: date, cls: 'nowrap' },
    { k: 'p12', l: 'P(EIF) 12m', num: true, f: (v) => (v == null ? NA : pct(v, 0) + est(PROB_NOTE)) },
    { k: 'p24', l: 'P(EIF) 24m', num: true, f: (v) => (v == null ? NA : pct(v, 0) + est(PROB_NOTE)) },
    { k: 'ldd', l: 'Latest', f: date, cls: 'nowrap' },
    { k: 'ld', l: 'Latest development', cls: 'wrap' },
    { k: 'n_up', l: 'Upcoming', num: true, f: int, title: 'upcoming milestones' },
    { k: 'n_src', l: 'Sources', num: true, f: int },
  ];
  const t = table(host.querySelector('#ag-t'), cols, rows, { csv: 'agreements', onRow: (r) => { location.hash = `#/agreements/${r.agreement_id}`; } });
  host.querySelector('#ag-st').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-s]'); if (!b) return;
    const s = b.dataset.s; if (on.has(s)) on.delete(s); else on.add(s);
    b.setAttribute('aria-pressed', String(on.has(s)));
    t.setRows(rows.filter((r) => on.has(r.status)));
  });
}

function renderJSON(v, depth = 0) {
  if (v == null) return NA;
  if (Array.isArray(v)) {
    if (!v.length) return '<span class="muted">none</span>';
    if (v.every((x) => x && typeof x === 'object' && !Array.isArray(x))) {
      const keys = [...new Set(v.flatMap((x) => Object.keys(x)))];
      return `<div class="tbl-scroll short" style="border:1px solid var(--border);border-radius:4px"><table class="t"><thead><tr>${keys.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${v.map((x) => `<tr>${keys.map((k) => `<td class="wrap">${cell(k, x[k], depth)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    return v.map((x) => (typeof x === 'object' ? renderJSON(x, depth + 1) : linkify(x))).join('; ');
  }
  if (typeof v === 'object') return `<dl class="kv">${Object.entries(v).map(([k, x]) => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${cell(k, x, depth)}</dd>`).join('')}</dl>`;
  return linkify(String(v));
}
function cell(k, x, depth) {
  if (x == null) return NA;
  if (k === 'grade') return grade(x);
  if (k === 'basis') return basis(x);
  if (k === 'url' || k === 'source_url') return link(x);
  if (typeof x === 'object') return depth > 3 ? esc(JSON.stringify(x)) : renderJSON(x, depth + 1);
  return linkify(String(x));
}

async function detail(host, id) {
  const a = await D.q1(`select *, entry_into_force::VARCHAR eif_s, concluded::VARCHAR conc_s, signed::VARCHAR signed_s, negotiation_start::VARCHAR ns_s, as_of::VARCHAR as_of_s from agreements where agreement_id = ${D.lit(id)}`);
  if (!a) { host.innerHTML = `<p>Unknown agreement <code>${esc(id)}</code>. <a href="#/agreements">Back</a></p>`; return; }
  const ms = await D.q(`select date::VARCHAR d, date_text, event, certainty, kind, source_url, grade from agreement_milestones where agreement_id = ${D.lit(id)} order by case kind when 'actual' then 0 when 'latest' then 1 else 2 end, coalesce(date::VARCHAR, date_text, '9999')`);
  let summary = {}, sources = [];
  try { summary = JSON.parse(a.summary_json || '{}'); } catch { summary = { raw: a.summary_json }; }
  try { sources = JSON.parse(a.sources_json || '[]'); } catch { sources = []; }
  const partners = (a.partners || '').split(',');
  const markets = partners.filter((p) => IMPORTER_NAMES[p]);
  const skip = new Set(['agreement_id', 'name', 'status', 'dates', 'eif_probability_12m', 'eif_probability_24m', 'latest_development', 'sources', 'probability_reasoning', 'partners', 'conflicts']);
  const today = new Date().toISOString().slice(0, 10);
  host.innerHTML = `<div class="page-head"><h1>${esc(a.name)}</h1>${status(a.status)}<span class="sub">${esc(partners.join(', '))} · <code>${esc(a.agreement_id)}</code> · as of ${esc(a.as_of_s)}</span></div>
  <p><a href="#/agreements">← All agreements</a></p>
  <div class="grid">
    ${card('Status and dates', `<dl class="kv">
      <dt>Status</dt><dd>${status(a.status)}</dd>
      <dt>Negotiation start</dt><dd>${a.ns_s ? esc(a.ns_s) : NA_LONG}</dd>
      <dt>Concluded</dt><dd>${a.conc_s ? esc(a.conc_s) : NA_LONG}</dd>
      <dt>Signed</dt><dd>${a.signed_s ? esc(a.signed_s) : NA_LONG}</dd>
      <dt>Entry into force</dt><dd>${a.eif_s ? esc(a.eif_s) : NA_LONG}</dd>
      <dt>Dates (verbatim)</dt><dd class="mono small">${esc(a.dates_raw || '')}</dd>
      <dt>P(EIF) 12m / 24m</dt><dd>${a.eif_probability_12m == null ? NA_LONG : pct(a.eif_probability_12m, 0)} / ${a.eif_probability_24m == null ? NA_LONG : pct(a.eif_probability_24m, 0)} ${a.eif_probability_12m != null ? est(PROB_NOTE) : ''}</dd>
      <dt>Probability reasoning</dt><dd>${a.probability_reasoning ? linkify(a.probability_reasoning) : NA_LONG}</dd>
      <dt>Latest development</dt><dd>${a.latest_development ? `<b>${esc(a.latest_development_date || '')}</b> ${linkify(a.latest_development)}` : NA_LONG}</dd>
    </dl>`, { cls: 'span-6', asOf: `as of ${a.as_of_s}` })}
    ${card('Implementation milestones', `<ul class="timeline">${ms.map((m) => {
      const d = m.d || m.date_text || '';
      return `<li class="${m.kind === 'upcoming' || (m.d && m.d > today) ? 'future' : ''}"><span class="d">${esc(d) || '<span class="na">date n/a</span>'}</span><span>${esc(m.event)} <span class="chip">${esc(m.kind)}</span>${m.certainty ? ` <span class="faint small">certainty: ${esc(m.certainty)}</span>` : ''}${m.grade ? ' ' + grade(m.grade) : ''}${m.source_url ? ' ' + link(m.source_url) : ''}</span></li>`;
    }).join('') || '<li class="muted">No milestones recorded.</li>'}</ul>`, { cls: 'span-6' })}
    ${summary.conflicts?.length ? card('Conflicting sources', renderJSON(summary.conflicts), { cls: 'span-12', note: 'Credible sources disagree; both values kept (CLAUDE.md rule).' }) : ''}
    ${card('Tariff concessions, outstanding issues and terms', renderJSON(Object.fromEntries(Object.entries(summary).filter(([k]) => !skip.has(k)))), { cls: 'span-12', note: 'Structured summary from research/facts/agreements.json (summary_json).' })}
    ${card(`Sources (${sources.length})`, '<div id="ag-src"></div>', { cls: 'span-12' })}
    ${card('Affected markets and tariff data', markets.length ? `<p>Market pages: ${markets.map((m) => `<a href="#/country/${m}">${esc(IMPORTER_NAMES[m])}</a>`).join(', ')}.${a.agreement_id === 'in_eu_fta' ? ' Line-level EU and India schedules (scheduled, not in force) are on each product page (D) under "EU–India FTA staging", and India-side cuts in <a href="#/negative">Import competition risk</a>.' : ''}</p>` : '<p class="muted">None of the partners is among the 18 tariff-engine markets.</p>', { cls: 'span-6' })}
    ${card('Affected sectors and listed companies', progress('Agreement → sector → company mapping', `Company exposure cells (company_cells: ${int(D.rowsOf('company_cells'))} rows) are not built yet; concall signals naming this partner are in <a href="#/timeline">Timeline</a>.`), { cls: 'span-6' })}
  </div>`;
  table(host.querySelector('#ag-src'), [
    { k: 'source_name', l: 'Source', cls: 'wrap' }, { k: 'claim', l: 'Claim', cls: 'wrap' },
    { k: 'grade', l: 'Grade', f: grade }, { k: 'basis', l: 'Basis', f: basis },
    { k: 'published', l: 'Published', f: date }, { k: 'retrieved', l: 'Retrieved', f: date }, { k: 'url', l: 'Link', f: (v) => link(v) },
  ], sources, { filter: sources.length > 8, short: true, csv: `sources_${a.agreement_id}` });
}
