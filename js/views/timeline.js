// M. Research timeline & alerts: chronological feed built from dated records that exist (agreement milestones,
// policy measures, company signals, timeline table when populated). Future items are flagged as upcoming.
import * as D from '../data.js';
import { esc, table, grade, link, status, int, progress, qs, setQS } from '../ui.js';

export async function render(host) {
  const rows = await D.q(`
    select coalesce(m.date::VARCHAR, m.date_text) AS "d", (m.date is not null) AS "exact", 'agreement' AS "kind", a.name AS "subj", m.agreement_id AS "subj_id",
        m.event AS "text", m.kind AS "sub", m.grade AS "grade", m.source_url AS "source_url"
      from agreement_milestones m join agreements a using (agreement_id)
    union all
    select coalesce(effective::VARCHAR, effective_text), effective is not null, 'policy', imposing_country || ' → ' || coalesce(target_country, ''), measure_id, name || coalesce(': ' || rate, ''), status, grade, source_url from policy_measures
    union all
    select s.date::VARCHAR, s.date is not null, 'company signal', coalesce(c.company_name, s.symbol), s.isin, s.text, s.kind || coalesce(' · ' || s.markets, ''), s.grade, s.source_url
      from company_signals s left join companies c using (isin)
    union all
    select t.date::VARCHAR, true, t.kind, t.scope, t.scope_id, t.text, null, t.grade, t.source_url from timeline t`);
  const today = new Date().toISOString().slice(0, 10);
  for (const r of rows) { r.future = !!r.d && String(r.d) > today; }
  const kinds = [...new Set(rows.map((r) => r.kind))];
  const sel = new Set((qs().get('k') || kinds.join(',')).split(','));
  host.innerHTML = `<div class="page-head"><h1>Research timeline & alerts</h1><span class="sub">${int(rows.length)} dated events · ${int(rows.filter((r) => r.future).length)} upcoming</span></div>
    <div class="controls"><div class="pills" id="m-k">${kinds.map((k) => `<button type="button" class="pill" data-k="${esc(k)}" aria-pressed="${sel.has(k)}">${esc(k)} (${rows.filter((r) => r.kind === k).length})</button>`).join('')}</div></div>
    <div id="m-t"></div>
    <div class="grid" style="margin-top:12px">${['Export growth and new orders', 'Capacity additions', 'Thesis changes', 'Earnings estimate revisions', 'Ranking changes'].map((x) => `<div class="span-4">${progress(x, 'Event type appears once company monitoring and models run (timeline table: ' + int(D.rowsOf('timeline')) + ' rows).')}</div>`).join('')}</div>`;
  const cols = [
    { k: 'd', l: 'Date', f: (v, r) => `<span class="mono${r.future ? '' : ''}" style="${r.future ? 'color:var(--accent);font-weight:600' : ''}">${esc(v || 'n/a')}</span>${r.future ? ' <span class="chip st-scheduled">upcoming</span>' : ''}${r.exact ? '' : ' <span class="faint small" title="month/period only">~</span>'}`, cls: 'nowrap' },
    { k: 'kind', l: 'Type' },
    { k: 'subj', l: 'Subject', f: (v, r) => (r.kind === 'agreement' ? `<a href="#/agreements/${esc(r.subj_id)}">${esc(v)}</a>` : r.kind === 'company signal' && r.subj_id ? `<a href="#/company/${esc(r.subj_id)}">${esc(v)}</a>` : esc(v || '')), cls: 'clip' },
    { k: 'text', l: 'Event', cls: 'wrap' }, { k: 'sub', l: 'Detail', f: (v) => (v ? status(v) : '') },
    { k: 'grade', l: 'Grade', f: grade }, { k: 'source_url', l: 'Source', f: (v) => link(v) },
  ];
  const view = () => rows.filter((r) => sel.has(r.kind));
  const t = table(host.querySelector('#m-t'), cols, view(), { csv: 'timeline', sortBy: 'd' });
  host.querySelector('#m-k').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const k = b.dataset.k; if (sel.has(k)) sel.delete(k); else sel.add(k);
    b.setAttribute('aria-pressed', String(sel.has(k))); setQS({ k: [...sel].join(',') }); t.setRows(view());
  });
}
