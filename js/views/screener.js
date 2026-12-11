// F. Company screener: filters on the fields that exist today (universe, liquidity, Screener snapshot, exposure rows,
// audit); model-driven filters are listed but disabled until their data arrive (no fake numbers).
import * as D from '../data.js';
import { esc, table, int, num, pctRaw, NA, crN, status, txt, est, qs, setQS } from '../ui.js';
import { starBtn, wireStars, prefs } from '../store.js';

const PENDING = ['Product', 'HS code', 'Export destination', 'Export revenue %', 'Trade agreement', 'Tariff reduction', 'Relative competitiveness', 'Market share opportunity', 'Capacity utilisation', 'Expected revenue growth', 'EBITDA uplift', 'EPS uplift', 'Beneficiary type', 'Data confidence', 'Execution probability', 'Risk'];

export async function render(host) {
  const rows = await D.q(`
    with g as (select isin, count(*) n_geo, bool_or(basis in ('reported','verified')) geo_ok,
        max(pct_of_revenue) filter (where measure like 'exports_pct_of%' or measure like 'india_made_exports_pct%') exp_pct
      from v_company_geo_current group by isin),
    s as (select isin, count(*) n_sig, max(date)::VARCHAR last_sig from company_signals group by isin)
    select c.isin, c.company_name, c.nse_symbol, c.bse_code, c.listing, c.sme, c.industry, c.sector, c.size_band, c.relevance_class, c.import_exposure,
      c.screen_status, c.research_tier, c.mcap_cr, c.mcap_as_of::VARCHAR mcap_as_of, c.adtv_cr, c.liquidity_flag, c.distress_flag, c.entity_type,
      v.pe_ttm, v.roce_pct, v.roe_pct, v.opm_pct, v.ret_1y_pct, v.promoter_pct, v.mcap_to_sales, v.as_of::VARCHAR val_as_of,
      g.n_geo, g.geo_ok, g.exp_pct, s.n_sig, s.last_sig, a.verdict
    from companies c left join valuations v using (isin) left join g using (isin) left join s using (isin) left join company_audit a using (isin)`);
  const industries = [...new Set(rows.map((r) => r.industry).filter(Boolean))].sort();
  const classes = [...new Set(rows.map((r) => r.relevance_class).filter(Boolean))].sort();
  const bands = [...new Set(rows.map((r) => r.size_band).filter(Boolean))].sort();
  const liq = [...new Set(rows.map((r) => r.liquidity_flag).filter(Boolean))].sort();
  const p = qs();
  const f = {
    cls: p.get('cls') ?? prefs.get('scr.cls', 'G,C,M'), ind: p.get('ind') || '', band: p.get('band') || '', liq: p.get('liq') || '',
    mmin: p.get('mmin') || '', mmax: p.get('mmax') || '', exp: p.get('exp') === '1', sig: p.get('sig') === '1', stage: p.get('stage') || 'pending_stage_b',
  };
  host.innerHTML = `<div class="page-head"><h1>Company screener</h1><span class="sub">${int(rows.length)} listed entities · market cap ₹ crore (NSE PR / Screener, as of ${esc(rows.find((r) => r.mcap_as_of)?.mcap_as_of || 'n/a')}) · ratios from Screener snapshot (TTM / latest FY; grade C)</span></div>
    <div class="controls">
      <label>Relevance <select id="f-cls"><option value="">all</option>${['G,C,M', 'G', 'C', 'M', 'S', 'L', 'T', 'N'].filter((x) => x.includes(',') || classes.includes(x)).map((c) => `<option${c === f.cls ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>Screen <select id="f-stage"><option value="">all</option>${['pending_stage_b', 'rejected_stage_a'].map((c) => `<option${c === f.stage ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>Industry <select id="f-ind"><option value="">all</option>${industries.map((c) => `<option${c === f.ind ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label>Size <select id="f-band"><option value="">all</option>${bands.map((c) => `<option${c === f.band ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label>Liquidity <select id="f-liq"><option value="">all</option>${liq.map((c) => `<option${c === f.liq ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label>Mcap ₹ cr ≥ <input id="f-mmin" type="number" min="0" value="${esc(f.mmin)}"></label>
      <label>≤ <input id="f-mmax" type="number" min="0" value="${esc(f.mmax)}"></label>
      <label><input id="f-exp" type="checkbox"${f.exp ? ' checked' : ''}> has exposure rows</label>
      <label><input id="f-sig" type="checkbox"${f.sig ? ' checked' : ''}> has FTA signals</label>
    </div>
    <details style="margin-bottom:10px"><summary>Filters awaiting research (${PENDING.length})</summary><p class="small muted">${PENDING.map((x) => `<span class="chip" title="research in progress: data not yet produced">${esc(x)}</span>`).join(' ')}</p>
      <p class="small muted">These need company product mapping, exposure cells, projections, scores and research tiers (currently: company_products ${int(D.rowsOf('company_products'))}, company_cells ${int(D.rowsOf('company_cells'))}, projections ${int(D.rowsOf('projections'))}, scores ${int(D.rowsOf('scores'))} rows). Valuation and liquidity filters below work today.</p></details>
    <div id="f-t"></div>`;
  wireStars(host);
  const apply = () => {
    const out = rows.filter((r) => (!f.cls || f.cls.split(',').includes(r.relevance_class)) && (!f.stage || r.screen_status === f.stage) && (!f.ind || r.industry === f.ind)
      && (!f.band || r.size_band === f.band) && (!f.liq || r.liquidity_flag === f.liq) && (!f.mmin || (r.mcap_cr ?? -1) >= +f.mmin) && (!f.mmax || (r.mcap_cr != null && r.mcap_cr <= +f.mmax))
      && (!f.exp || r.n_geo > 0) && (!f.sig || r.n_sig > 0));
    t.setRows(out);
  };
  const cols = [
    { k: 'star', l: '★', nosort: true, csv: false, f: (v, r) => starBtn(r.isin, r.company_name) },
    { k: 'company_name', l: 'Company', f: (v, r) => `<a href="#/company/${esc(r.isin)}">${esc(v)}</a>`, cls: 'clip' },
    { k: 'nse_symbol', l: 'Symbol', f: (v, r) => esc(v || (r.bse_code ? 'BSE:' + r.bse_code : '')) },
    { k: 'industry', l: 'Industry', cls: 'clip' }, { k: 'relevance_class', l: 'Rel.', title: 'stage-A relevance class' },
    { k: 'mcap_cr', l: 'Mcap ₹ cr', num: true, f: (v) => crN(v) }, { k: 'adtv_cr', l: 'ADTV ₹ cr', num: true, f: (v) => num(v, 2), title: 'average daily traded value' },
    { k: 'liquidity_flag', l: 'Liquidity', cls: 'small' },
    { k: 'pe_ttm', l: 'P/E', num: true, f: (v) => num(v, 1) }, { k: 'roce_pct', l: 'ROCE', num: true, f: (v) => pctRaw(v) }, { k: 'opm_pct', l: 'OPM', num: true, f: (v) => pctRaw(v) },
    { k: 'ret_1y_pct', l: '1y return', num: true, f: (v) => pctRaw(v) },
    { k: 'exp_pct', l: 'Export % (legacy)', num: true, f: (v, r) => (v == null ? NA : pctRaw(v, 0) + (r.geo_ok ? '' : est('legacy/unverified boundary: see company page'))), title: 'highest exports-%-of-revenue row; boundary often unknown' },
    { k: 'n_geo', l: 'Geo rows', num: true, f: int }, { k: 'n_sig', l: 'Signals', num: true, f: int }, { k: 'verdict', l: 'Audit', f: txt },
    { k: 'screen_status', l: 'Screen', f: status }, { k: 'research_tier', l: 'Tier', f: (v) => (v == null ? '<span class="na" title="research tier not yet assigned">unassigned</span>' : esc(v)) },
  ];
  const t = table(host.querySelector('#f-t'), cols, rows, { csv: 'screener', sortBy: 'mcap_cr', pageSize: 200 });
  const bind = (id, key, ev = 'change', fn = (e) => e.target.value) => host.querySelector(id).addEventListener(ev, (e) => { f[key] = fn(e); setQS({ [key]: typeof f[key] === 'boolean' ? (f[key] ? '1' : '') : f[key] }); if (key === 'cls') prefs.set('scr.cls', f.cls); apply(); });
  bind('#f-cls', 'cls'); bind('#f-stage', 'stage'); bind('#f-ind', 'ind'); bind('#f-band', 'band'); bind('#f-liq', 'liq');
  bind('#f-mmin', 'mmin', 'input'); bind('#f-mmax', 'mmax', 'input');
  bind('#f-exp', 'exp', 'change', (e) => e.target.checked); bind('#f-sig', 'sig', 'change', (e) => e.target.checked);
  apply();
}
