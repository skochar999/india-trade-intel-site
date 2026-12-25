// Companies (top layer): one searchable list. Default order = evidence from filings; two more orders rank the tariff-only
// estimates (gains, or US-tariff risk). Filters: evidence, sector, confidence, liquid only. Same four columns as Home, plus Model this.
import * as D from '../data.js';
import { esc, qs, setQS } from '../ui.js';
import { prefs } from '../store.js';
import { companyRows, slItem, isIlliquid, rs, CONF_HELP, EVIDENCE, UNREAD, evBadge, evSource, companyBase } from './simple.js';

const PAGE = 50;

export async function render(host) {
  const hasEv = D.has('company_evidence');
  if (!D.has('company_summary') && !hasEv) { host.innerHTML = '<div class="page"><h1 class="title">Companies</h1><p class="empty">Company estimates are not in this build.</p></div>'; return; }
  const p = qs();
  const st = { q: p.get('q') || '', sector: p.get('sector') || '', conf: p.get('conf') || '', ev: p.get('ev') || '', view: ['risk', 'gain'].includes(p.get('view')) ? p.get('view') : hasEv ? 'evidence' : 'gain', liquid: prefs.get('liquidOnly', true), shown: PAGE };
  const base = companyBase();
  const sectors = !D.has('company_summary') ? [] : (await D.q('select sector, count(*) n from company_summary where sector is not null group by 1 order by 1')).map((r) => r.sector);
  host.innerHTML = `<div class="page">
    <h1 class="title">Companies</h1>
    <p class="lede">Listed Indian companies, with what their filings show and what tariffs alone could add or cost. Open one for the full evidence.</p>
    <div class="seg" role="radiogroup" aria-label="What to rank by">
      ${[['evidence', 'Evidence'], ['gain', 'Tariff gains'], ['risk', 'US tariff risk']].filter(([v]) => hasEv || v !== 'evidence').map(([v, l]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${st.view === v}">${l}</button>`).join('')}
    </div>
    <div class="filters">
      <label class="f-search"><span class="sr">Search companies</span><input type="search" id="cl-q" placeholder="Search name or NSE symbol" value="${esc(st.q)}"></label>
      ${hasEv ? `<label><span>Evidence</span><select id="cl-ev"><option value="">Any</option>${[...Object.entries(EVIDENCE).map(([k, v]) => [k, v[0]]), ['unread', UNREAD]].map(([k, l]) => `<option value="${k}"${k === st.ev ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}
      <label><span>Sector</span><select id="cl-sector"><option value="">All sectors</option>${sectors.map((s) => `<option${s === st.sector ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
      <label><span>Confidence</span><select id="cl-conf" title="${esc(CONF_HELP)}"><option value="">Any</option>${['High', 'Medium', 'Low'].map((c) => `<option${c === st.conf ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="switch"><input type="checkbox" id="cl-liq"${st.liquid ? ' checked' : ''}><span>Liquid only</span></label>
    </div>
    <p class="block-sub" id="cl-note"></p>
    <div id="cl-list"></div>
    <div class="more-row"><button type="button" class="btn-quiet" id="cl-more" hidden>Show 50 more</button></div>
  </div>`;

  let total = 0;
  async function run() {
    const w = [];
    if (st.q) w.push(`(company ilike ${D.lit(`%${st.q}%`)} or nse_symbol ilike ${D.lit(`%${st.q}%`)})`);
    if (st.sector) w.push(`sector = ${D.lit(st.sector)}`);
    if (st.conf) w.push(`confidence = ${D.lit(st.conf)}`);
    if (st.ev === 'unread') w.push('grp is null'); else if (EVIDENCE[st.ev]) w.push(`grp = ${D.lit(st.ev)}`);
    const gain = st.view === 'gain', evid = st.view === 'evidence';
    if (!evid) w.push(gain ? 'combined_pct_mcap is not null' : 'us_deal_pct_mcap is not null');
    const all = `where ${w.join(' and ') || 'true'}`;
    const where = st.liquid ? `${all} and liquid` : all;
    const order = evid ? 'rank asc nulls last, combined_pct_mcap desc nulls last' : gain ? 'combined_pct_mcap desc' : 'us_deal_pct_mcap asc';
    total = (await D.q1(`select count(*) n from ${base} ${where}`))?.n || 0;
    const hidden = st.liquid ? ((await D.q1(`select count(*) n from ${base} ${all}`))?.n || 0) - total : 0;
    const rows = await D.q(`select * from ${base} ${where} order by ${order}, company limit ${st.shown}`);
    host.querySelector('#cl-note').textContent = (evid
      ? `${total.toLocaleString('en-IN')} companies, strongest evidence of a trade-deal gain first; companies whose filings we have not read come last. The effect column counts tariffs only.`
      : gain ? `${total.toLocaleString('en-IN')} companies, ranked by the combined FY31 effect of all trade deals plus India’s price position against rivals in the US, as a share of market cap. Negative means the US effect outweighs the deals.`
      : `${total.toLocaleString('en-IN')} companies, ranked by the FY31 effect of US tariffs under the interim US deal (17%), as a share of market cap. Small text: the effect if the deal falls through (25%).`)
      + (hidden > 0 ? ` ${hidden.toLocaleString('en-IN')} thinly traded companies are hidden.` : '');
    host.querySelector('#cl-list').innerHTML = companyRows(rows.map((r) => ({ ...r, ev: hasEv && r.grp ? `<span class="ev-line">${evBadge(r)}</span>` : '' })).map((r) => (evid
      ? { ...r, driverHtml: r.grp ? `${r.ev}${r.headline ? `<span class="ev-text">${esc(r.headline)}</span>${evSource(r)}` : ''}` : evBadge(null),
        eff_cr: r.combined_cr, eff_pct_mcap: r.combined_pct_mcap, illiquid: isIlliquid(r.liquidity_band), item: slItem(r, 'Companies list', r.headline ? { why: r.headline } : {}) }
      : gain
      ? { ...r, driverHtml: `${esc(r.drivers_gain || r.drivers_risk || r.subsector || '–')}${r.ev}`, eff_cr: r.combined_cr, eff_pct_mcap: r.combined_pct_mcap, illiquid: isIlliquid(r.liquidity_band), item: slItem(r, 'Companies list') }
      : { ...r, driverHtml: `${esc(r.drivers_risk || r.subsector || '–')}${r.ev}`, eff_cr: r.us_deal_cr, eff_pct_mcap: r.us_deal_pct_mcap, small: `if the deal falls through (25%): ${rs(r.us_nodeal_cr)}`, illiquid: isIlliquid(r.liquidity_band),
        item: slItem(r, 'Companies list: US risk', { why: r.drivers_risk, effect: r.us_deal_cr, pctE: r.us_deal_pct_ebitda, pctM: r.us_deal_pct_mcap }) })),
    { model: true, driverLabel: evid ? 'What filings show' : 'What drives it', effectLabel: evid ? 'Tariff-only effect by FY31' : gain ? 'Effect by FY31' : 'With the US deal', empty: 'No companies match these filters.' });
    const more = host.querySelector('#cl-more');
    more.hidden = rows.length >= total; more.textContent = `Show ${Math.min(PAGE, total - rows.length)} more`;
  }
  const save = () => setQS({ q: st.q, sector: st.sector, conf: st.conf, ev: st.ev, view: st.view === 'evidence' || !hasEv && st.view === 'gain' ? '' : st.view });
  let t;
  host.querySelector('#cl-q').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim(); st.shown = PAGE; save(); run().catch(console.error); }, 150); });
  host.querySelector('#cl-ev')?.addEventListener('change', (e) => { st.ev = e.target.value; st.shown = PAGE; save(); run().catch(console.error); });
  host.querySelector('#cl-sector').addEventListener('change', (e) => { st.sector = e.target.value; st.shown = PAGE; save(); run().catch(console.error); });
  host.querySelector('#cl-conf').addEventListener('change', (e) => { st.conf = e.target.value; st.shown = PAGE; save(); run().catch(console.error); });
  host.querySelector('#cl-liq').addEventListener('change', (e) => { st.liquid = e.target.checked; prefs.set('liquidOnly', st.liquid); st.shown = PAGE; run().catch(console.error); });
  host.querySelector('#cl-more').addEventListener('click', () => { st.shown += PAGE; run().catch(console.error); });
  host.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    st.view = b.dataset.v; st.shown = PAGE; save();
    for (const x of host.querySelectorAll('.seg button')) x.setAttribute('aria-checked', String(x === b));
    run().catch(console.error);
  });
  await run();
}
