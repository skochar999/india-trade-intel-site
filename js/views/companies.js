// Companies (top layer): one searchable list of every company with an export estimate. Two views: gains from trade
// deals, or risk from US tariffs. Filters: sector, liquid only, confidence. Same four columns as Home, plus Model this.
import * as D from '../data.js';
import { esc, qs, setQS } from '../ui.js';
import { prefs } from '../store.js';
import { companyRows, slItem, isIlliquid, rs, CONF_HELP } from './simple.js';

const PAGE = 50;

export async function render(host) {
  if (!D.has('company_summary')) { host.innerHTML = '<div class="page"><h1 class="title">Companies</h1><p class="empty">Company estimates are not in this build.</p></div>'; return; }
  const p = qs();
  const st = { q: p.get('q') || '', sector: p.get('sector') || '', conf: p.get('conf') || '', view: p.get('view') === 'risk' ? 'risk' : 'gain', liquid: prefs.get('liquidOnly', true), shown: PAGE };
  const sectors = (await D.q('select sector, count(*) n from company_summary where sector is not null group by 1 order by 1')).map((r) => r.sector);
  host.innerHTML = `<div class="page">
    <h1 class="title">Companies</h1>
    <p class="lede">Every listed company with an estimate of its India-made exports. Open one for a plain summary and the evidence behind it.</p>
    <div class="seg" role="radiogroup" aria-label="What to rank by">
      <button type="button" role="radio" data-v="gain" aria-checked="${st.view === 'gain'}">Gains from trade deals</button>
      <button type="button" role="radio" data-v="risk" aria-checked="${st.view === 'risk'}">Risk from US tariffs</button>
    </div>
    <div class="filters">
      <label class="f-search"><span class="sr">Search companies</span><input type="search" id="cl-q" placeholder="Search name or NSE symbol" value="${esc(st.q)}"></label>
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
    if (st.liquid) w.push('liquid');
    const gain = st.view === 'gain';
    w.push(gain ? 'combined_pct_mcap is not null' : 'us_deal_pct_mcap is not null');
    const where = `where ${w.join(' and ')}`;
    total = (await D.q1(`select count(*) n from company_summary ${where}`))?.n || 0;
    const rows = await D.q(`select * from company_summary ${where} order by ${gain ? 'combined_pct_mcap desc' : 'us_deal_pct_mcap asc'}, company limit ${st.shown}`);
    host.querySelector('#cl-note').textContent = gain
      ? `${total.toLocaleString('en-IN')} companies, ranked by the combined FY31 effect of all trade deals plus India’s price position against rivals in the US, as a share of market cap. Negative means the US effect outweighs the deals.`
      : `${total.toLocaleString('en-IN')} companies, ranked by the FY31 effect of US tariffs under the interim US deal (17%), as a share of market cap. Small text: the effect if the deal falls through (25%).`;
    host.querySelector('#cl-list').innerHTML = companyRows(rows.map((r) => (gain
      ? { ...r, driver: r.drivers_gain || r.drivers_risk || r.subsector, eff_cr: r.combined_cr, eff_pct_mcap: r.combined_pct_mcap, illiquid: isIlliquid(r.liquidity_band), item: slItem(r, 'Companies list') }
      : { ...r, driver: r.drivers_risk || r.subsector, eff_cr: r.us_deal_cr, eff_pct_mcap: r.us_deal_pct_mcap, small: `if the deal falls through (25%): ${rs(r.us_nodeal_cr)}`, illiquid: isIlliquid(r.liquidity_band),
        item: slItem(r, 'Companies list: US risk', { why: r.drivers_risk, effect: r.us_deal_cr, pctE: r.us_deal_pct_ebitda, pctM: r.us_deal_pct_mcap }) })),
    { model: true, effectLabel: gain ? 'Effect by FY31' : 'With the US deal', empty: 'No companies match these filters.' });
    const more = host.querySelector('#cl-more');
    more.hidden = rows.length >= total; more.textContent = `Show ${Math.min(PAGE, total - rows.length)} more`;
  }
  const save = () => setQS({ q: st.q, sector: st.sector, conf: st.conf, view: st.view === 'risk' ? 'risk' : '' });
  let t;
  host.querySelector('#cl-q').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim(); st.shown = PAGE; save(); run().catch(console.error); }, 150); });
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
