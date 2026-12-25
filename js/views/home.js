// Home: "What matters now". Readable in 30 seconds: deals strip, biggest opportunities, biggest risks, what is
// coming up, and how to use the dashboard. Cards only; all detail is one click away.
import * as D from '../data.js';
import { esc } from '../ui.js';
import { prefs } from '../store.js';
import { loadDeals, signingDates, dealCard, companyRows, slItem, isIlliquid, dLong, today, dealOfAgreement, DEAL_SHORT, rs, CONF_HELP } from './simple.js';

export const PURPOSE = 'Which Indian listed companies gain or lose from India’s trade deals and US tariffs, by how much, and how sure we are, so you can pick names for a full 5-year model.';

export async function render(host) {
  const m = D.manifest;
  const [deals, signing] = await Promise.all([loadDeals(), signingDates()]);
  let liquidOnly = prefs.get('liquidOnly', true);
  host.innerHTML = `<div class="page">
    <header class="hero">
      <p class="purpose">${esc(PURPOSE)}</p>
      <p class="hero-meta">Data as of ${esc(dLong(m.as_of))}. Every company figure is a first-pass model estimate (marked <abbr class="est-tag" title="model estimate">est.</abbr>) until a full 5-year model exists.</p>
    </header>
    <section class="block" aria-labelledby="h-deals">
      <div class="block-head"><h2 id="h-deals">The deals</h2><a class="more" href="#/deal">All deals</a></div>
      ${deals.length ? `<div class="deal-strip">${deals.map((d) => dealCard(d, signing)).join('')}</div>` : '<p class="empty">Deal model output is not in this build.</p>'}
    </section>
    <div class="liq-bar"><label class="switch"><input type="checkbox" id="h-liq"${liquidOnly ? ' checked' : ''}><span>Liquid companies only</span></label><span class="hint">Liquid = a ₹2 cr position trades within about 60 days.</span></div>
    <section class="block" aria-labelledby="h-opp">
      <div class="block-head"><h2 id="h-opp">Biggest opportunities</h2><a class="more" href="#/companies">All companies</a></div>
      <p class="block-sub">Top 10 by the combined FY31 effect of all trade deals plus India’s price position against rivals in the US, as a share of market cap.</p>
      <div id="h-opp-list"></div>
    </section>
    <section class="block" aria-labelledby="h-risk">
      <div class="block-head"><h2 id="h-risk">Biggest risks</h2><a class="more" href="#/deal/us_scenarios">US tariffs</a></div>
      <p class="block-sub">Top 10 losers from US tariffs under the interim US deal (17%), as a share of market cap. The effect if the deal falls through (25%) is in small text.</p>
      <p class="note-line"><b>Checked 25 Dec 2026.</b> Cut diamonds, gemstones, lab-grown stones and toys now count as exempt under the US deal. The US has not named about $8 bn of other newly exempt goods; companies that make them would lose less than shown.</p>
      <div id="h-risk-list"></div>
    </section>
    <div class="two">
      <section class="block" aria-labelledby="h-next">
        <div class="block-head"><h2 id="h-next">Coming up</h2><a class="more" href="#/timeline">Full timeline</a></div>
        <ol class="events" id="h-next-list"></ol>
      </section>
      <section class="block how" aria-labelledby="h-how">
        <h2 id="h-how">How to use this</h2>
        <ol class="steps">
          <li><b>Open a deal.</b> See its status, the odds, which sectors gain and which listed companies gain most.</li>
          <li><b>Pick companies.</b> Open a company for a one-paragraph summary; expand sections only when you need the detail.</li>
          <li><b>Tick “Model this”, then press “Copy shortlist”.</b> The shortlist sits in the header on every page; paste the copied text to Claude to request full 5-year models.</li>
        </ol>
        <p class="hint">${esc(CONF_HELP)}</p>
      </section>
    </div>
  </div>`;

  async function lists() {
    if (!D.has('company_summary')) {
      for (const id of ['#h-opp-list', '#h-risk-list']) host.querySelector(id).innerHTML = '<p class="empty">Company estimates are not in this build.</p>';
      return;
    }
    const liq = liquidOnly ? 'and liquid' : '';
    const [opp, risk] = await Promise.all([
      D.q(`select * from company_summary where combined_cr > 0 and combined_pct_mcap is not null ${liq} order by combined_pct_mcap desc limit 10`),
      D.q(`select * from company_summary where us_deal_cr < 0 and us_deal_pct_mcap is not null ${liq} order by us_deal_pct_mcap asc limit 10`),
    ]);
    host.querySelector('#h-opp-list').innerHTML = companyRows(opp.map((r) => ({
      ...r, driver: r.drivers_gain || r.subsector, eff_cr: r.combined_cr, eff_pct_mcap: r.combined_pct_mcap, illiquid: isIlliquid(r.liquidity_band),
      item: slItem(r, 'Home: biggest opportunities'),
    })), { model: true, empty: 'No company shows a net gain with these filters.' });
    host.querySelector('#h-risk-list').innerHTML = companyRows(risk.map((r) => ({
      ...r, driver: r.drivers_risk || `US ${r.subsector || ''}`, eff_cr: r.us_deal_cr, eff_pct_mcap: r.us_deal_pct_mcap, illiquid: isIlliquid(r.liquidity_band),
      small: `if the deal falls through (25%): ${rs(r.us_nodeal_cr)}`,
      item: slItem(r, 'Home: biggest US-tariff risks', { why: r.drivers_risk, effect: r.us_deal_cr, pctE: r.us_deal_pct_ebitda, pctM: r.us_deal_pct_mcap }),
    })), { model: true, effectLabel: 'With the US deal' });
  }
  host.querySelector('#h-liq').addEventListener('change', (e) => { liquidOnly = e.target.checked; prefs.set('liquidOnly', liquidOnly); lists().catch(console.error); });

  async function events() {
    const t = D.lit(today());
    const parts = [];
    if (D.has('agreement_milestones')) parts.push(`select m.date::VARCHAR d, m.agreement_id ag, a.name subj, m.event txt from agreement_milestones m join agreements a using (agreement_id) where m.date is not null and m.date >= ${t}`);
    if (D.has('policy_measures')) parts.push(`select effective::VARCHAR d, null ag, imposing_country subj, name txt from policy_measures where effective is not null and effective >= ${t}`);
    const box = host.querySelector('#h-next-list');
    if (!parts.length) { box.innerHTML = '<li class="empty">No dated events in this build.</li>'; return; }
    const rows = await D.q(`${parts.join(' union all ')} order by d limit 5`);
    box.innerHTML = rows.map((r) => {
      const deal = dealOfAgreement(r.ag);
      const who = deal ? DEAL_SHORT[deal] : r.ag ? String(r.subj || '').split(' (')[0] : (r.subj === 'EUN' ? 'EU' : r.subj || '');
      const href = deal ? `#/deal/${deal}` : r.ag ? `#/agreements/${encodeURIComponent(r.ag)}` : '#/timeline';
      return `<li><time datetime="${esc(r.d)}">${esc(dLong(r.d))}</time><a href="${href}">${who ? `<b>${esc(who)}</b> ` : ''}${esc(r.txt)}</a></li>`;
    }).join('') || '<li class="empty">No dated events ahead.</li>';
  }
  await Promise.all([lists(), events()]);
}
