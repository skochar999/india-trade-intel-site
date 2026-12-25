// Home, simple on top: purpose, counts, three lists of companies ranked by what their filings show, sectors where India is
// gaining share, the deals, and what is coming up. Tariff-only model estimates sit in one collapsed section at the end.
import * as D from '../data.js';
import { esc, isNum, link } from '../ui.js';
import { prefs } from '../store.js';
import { loadDeals, signingDates, dealMini, dealStage, companyRows, slItem, isIlliquid, dLong, dEvid, today, dealOfAgreement, DEAL_SHORT, rs, CONF_HELP,
  evBadge, evSource, modelBox, est } from './simple.js';

export const PURPOSE = 'Find the Indian listed companies gaining most from India’s trade deals, judged by what they report.';
const MAX = 8;

// ---------------------------------------------------------------- 1. counts, in words
const co = (n) => `${n} ${n === 1 ? 'company' : 'companies'}`;
function countsLine(rows) {
  if (!rows.length) return 'We have not read any company filings in this build.';
  const n = (g) => rows.filter((r) => r.grp === g).length;
  const say = (k, one, many) => `${k || 'none'} ${k === 1 ? one : many}`;
  const t = [say(n('proven'), 'shows', 'show'), say(n('expected'), 'expects', 'expect'), say(n('interest'), 'reports', 'report')];
  const line = `${t[0]} a deal helping results, ${t[1]} a gain with specifics, ${t[2]} only enquiries.`;
  return `We have read filings for ${co(rows.length)}. ${line.charAt(0).toUpperCase()}${line.slice(1)}`;
}

// ---------------------------------------------------------------- 2. three lists
function evList(rows, badge, from) {
  return `<ul class="ev-list">${rows.slice(0, MAX).map((r) => `<li>
    <div class="ev-top"><a class="ev-co" href="#/company/${esc(r.isin)}">${esc(r.company)}</a>${badge(r)}</div>
    <p class="ev-text" title="${esc(r.headline || '')}">${esc(r.headline || 'No single evidence line recorded.')}</p>
    <div class="ev-foot">${evSource(r)}${isIlliquid(r.liquidity_band) ? '<span class="ev-src">thinly traded</span>' : ''}${modelBox(slItem(r, from, { why: r.headline || '' }))}</div></li>`).join('')}</ul>`;
}
function threeLists(rows) {
  const by = (...g) => g.flatMap((x) => rows.filter((r) => r.grp === x));           // rows arrive in rank order
  const gain = by('proven', 'expected', 'interest');
  const pool = by('proven', 'expected', 'interest', 'other_growth');
  const tested = pool.filter((r) => r.priced_label);
  const priced = pool.filter((r) => ['mostly', 'partly'].includes(r.priced_label));      // pool order: deal evidence first
  const worse = by('weakening').sort((a, b) => (a.net ?? 0) - (b.net ?? 0) || b.rank - a.rank);
  const of = (a, href) => (a.length <= MAX ? '' : href ? ` <a class="ev-src" href="${href}">${MAX} of ${a.length}, see all</a>` : ` <span class="ev-src">${MAX} of ${a.length}</span>`);
  const none = (t) => `<p class="empty">${t}</p>`;
  const col = (id, cls, title, sub, body) => `<section class="ev-col ${cls}" id="${id}" aria-labelledby="${id}-h"><h2 id="${id}-h">${title}</h2><p class="ev-sub">${sub}</p>${body}</section>`;
  return `<div class="ev-cols${priced.length ? '' : ' thin'}">
    ${col('ev-gain', 'c-gain', `Gains showing or expected${of(gain, '#/companies')}`, 'Strongest evidence first.',
      gain.length ? evList(gain, (r) => evBadge(r), 'Home: gains showing or expected') : none('No company shows or expects a gain yet.'))}
    ${col('ev-priced', 'c-priced', `Price already up a lot${of(priced)}`, 'The rise may have nothing to do with the deals.',
      !tested.length ? none('Price test not finished yet.')
        : priced.length ? evList(priced, (r) => evBadge(r), 'Home: price already up a lot') : none(`None of the ${co(tested.length)} tested.`))}
    ${col('ev-worse', 'c-worse', `Getting worse${of(worse, '#/companies?ev=weakening')}`, 'Worst first. The cause is not always a tariff or a deal.',
      worse.length ? evList(worse, (r) => evBadge(r), 'Home: getting worse') : none('No company is getting worse.'))}
  </div>
  <p class="ev-more"><a href="#/companies?ev=other_growth">Growing for other reasons</a> <span class="hint">${co(by('other_growth').length)} with good signs that no trade deal explains</span></p>`;
}

// ---------------------------------------------------------------- 3. sectors gaining share
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-08..2026-10' -> 'Aug to Oct 2026' */
function months(s) { const m = String(s || '').match(/^(\d{4})-(\d{2})\.\.(\d{4})-(\d{2})$/); return m ? `${MON[+m[2] - 1]}${m[1] === m[3] ? '' : ` ${m[1]}`} to ${MON[+m[4] - 1]} ${m[3]}` : esc(s); }
const gr = (v) => (isNum(v) ? `<span class="${v > 0 ? 'gain' : v < 0 ? 'loss' : ''}">${v < 0 ? '−' : '+'}${Math.abs(100 * v).toFixed(0)}%</span>` : '<span class="none">–</span>');
const sh = (v) => (isNum(v) ? `${(100 * v).toFixed(1)}%` : '–');
async function sectors(euLive) {
  const rows = D.has('sector_momentum') ? await D.q('select * from sector_momentum where india_share_change_pp > 0 order by india_share_change_pp desc') : [];
  if (!rows.length) return '<p class="empty">No clear sector gains in this build.</p>';
  const tab = (imp, name) => {
    const a = rows.filter((r) => r.importer === imp);
    return `<div class="mom-box"><h3>${name}</h3>${a.length ? `<table class="mom"><thead><tr><th scope="col">Sector</th><th scope="col">India</th><th scope="col">Rivals</th><th scope="col">India’s share</th></tr></thead><tbody>${a.map((r) => `<tr>
      <th scope="row">${esc(r.subsector)}<small>${r.currency === 'EUR' ? '€' : '£'}${Math.round(r.india_value_local / 1e6)}m from India</small></th><td>${gr(r.india_value_growth)}</td><td>${gr(r.rivals_combined_growth)}</td><td>${sh(r.india_share_prior)} to <b>${sh(r.india_share)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="empty">No clear gains.</p>'}</div>`;
  };
  return `<p class="block-sub">Growth in import value, ${months(rows[0].months_used)} against ${months(rows[0].months_prior)}.${euLive ? '' : ' The EU deal is not in force yet, so EU gains are not from the deal.'}</p>
    <div class="mom-two">${tab('EUN', 'EU')}${tab('GBR', 'UK')}</div>
    <p class="hint">Rivals are China, Vietnam, Bangladesh, Turkey, Pakistan, Indonesia, Thailand, Sri Lanka and Cambodia together. Sectors where one month or one product drives the change are left out. The UK deal began on 15 Jul 2026, but these figures do not prove it caused the UK gains.</p>`;
}

// ---------------------------------------------------------------- 5. coming up
const WHO = { 'UK CETA': 'UK deal', 'India-EU FTA': 'EU deal', 'EU GSP': 'EU duties', 'EU CBAM': 'EU carbon charge', 'UK CBAM': 'UK carbon charge', 'US s301 excess capacity': 'US tariffs', 'US s301 forced labour': 'US tariffs' };
const plain = (t) => [[/ under Reg\. \d+\/\d+/g, ''], [/EU GSP scheme/g, 'EU scheme of lower duties for developing countries'], [/India loses EU GSP on/g, 'India loses lower EU duties on'],
  [/^UK CETA second annual/g, 'Second annual'], [/CBIC notification/g, 'Indian customs notice'], [/First CBAM/g, 'First carbon border charge'], [/CBAM certificate/g, 'carbon border certificate'],
  [/s301 excess-capacity decision/g, 'US tariff decision'], [/USTR hearings/g, 'US trade office hearings'], [/\bFTA\b/g, 'trade deal']].reduce((s, [a, b]) => s.replace(a, b), String(t || '')).replace(/^./, (c) => c.toUpperCase());
/** bold subject, left out when the event already opens with it ('EU steel ...') */
const label = (r) => { const w = WHO[r.deal] || r.deal || ''; return !w || plain(r.event).slice(0, 3) === w.slice(0, 3) ? '' : `<b>${esc(w)}</b> `; };
async function calendar() {
  const now = today();
  return (await D.q('select * from policy_calendar order by date')).filter((r) => { const end = String(r.date).split(' to ').at(-1); return end >= now.slice(0, end.length); }).slice(0, 5)
    .map((r) => `<li><time>${dEvid(r.date)}</time><span>${label(r)}${esc(plain(r.event))}${/^(certain|high)$/.test(r.certainty || '') ? '' : ` <span class="ev-src">${/pending/.test(r.certainty || '') ? 'notice pending' : 'date may move'}</span>`} ${r.source_url ? link(r.source_url, 'source') : ''}</span></li>`).join('');
}

async function changes() {
  if (!D.has('weekly_changes')) return '';
  const r = await D.q('select * from weekly_changes order by kind_order, company');
  if (!r.length) return '';
  const n = new Set(r.map((x) => x.isin)).size;
  return `<details class="sect" id="h-changes"><summary><span class="sect-t">What changed</span><span class="sect-h">${co(n)} since ${dEvid(r[0].since)}</span></summary>
    <div class="sect-body"><ul class="ev-list">${r.map((x) => `<li><div class="ev-top"><a class="ev-co" href="#/company/${esc(x.isin)}">${esc(x.company)}</a><span class="ev-src">${esc(x.kind)}</span></div>
    <p class="ev-text">${esc(x.change)} ${x.source_url ? link(x.source_url, 'source') : ''}</p></li>`).join('')}</ul></div></details>`;
}

export async function render(host) {
  const evid = D.has('company_evidence')
    ? await D.q(D.has('company_summary') ? `select s.* exclude (isin, company, nse_symbol, subsector, liquidity_band, liquid), e.* from company_evidence e left join company_summary s on s.isin = e.isin order by e.rank`
      : 'select * from company_evidence order by rank') : [];
  const [deals, signing] = await Promise.all([loadDeals(), signingDates()]);
  const eu = deals.find((d) => d.deal_id === 'in_eu_fta');
  let liquidOnly = prefs.get('liquidOnly', true);
  host.innerHTML = `<div class="page">
    <header class="hero">
      <h1 class="purpose">${esc(PURPOSE)}</h1>
      <p class="counts" id="h-counts">${esc(countsLine(evid))}</p>
      ${D.has('paper_portfolio') ? '<p class="pf-link"><a href="#/portfolio">Paper portfolio (price momentum, not deal evidence)</a></p>' : ''}
    </header>
    ${await changes()}
    ${evid.length ? threeLists(evid) : ''}
    <section class="block" id="h-sectors" aria-labelledby="h-sec">
      <div class="block-head"><h2 id="h-sec">Sectors gaining share</h2></div>
      ${await sectors(eu && dealStage(eu) === 4)}
    </section>
    <section class="block" aria-labelledby="h-deals">
      <div class="block-head"><h2 id="h-deals">The deals</h2><a class="more" href="#/deal">All deals</a></div>
      ${deals.length ? `<div class="deal-strip">${deals.map((d) => dealMini(d, signing)).join('')}</div>` : '<p class="empty">Deal model output is not in this build.</p>'}
    </section>
    <section class="block" aria-labelledby="h-next">
      <div class="block-head"><h2 id="h-next">Coming up</h2><a class="more" href="#/timeline">Full timeline</a></div>
      <ol class="events" id="h-next-list"></ol>
    </section>
    <details class="sect" id="h-tariff"><summary><span class="sect-t">Tariff-only estimates</span><span class="sect-h">These count tariff savings only; they miss orders, new customers and margins.</span></summary><div class="tariff-body">
      <div class="liq-bar"><label class="switch"><input type="checkbox" id="h-liq"${liquidOnly ? ' checked' : ''}><span>Liquid companies only</span></label><span class="hint">Liquid = a ₹2 cr position trades within about 60 days. Figures marked ${est()} are first-pass estimates.</span></div>
      <section class="block" aria-labelledby="h-opp">
        <div class="block-head"><h2 id="h-opp">Biggest opportunities</h2><a class="more" href="#/companies?view=gain">All companies</a></div>
        <p class="block-sub">Top 10 by the combined FY31 effect of all trade deals plus India’s price position against rivals in the US, as a share of market cap.</p>
        <div id="h-opp-list"></div>
      </section>
      <section class="block" aria-labelledby="h-risk">
        <div class="block-head"><h2 id="h-risk">Biggest risks</h2><a class="more" href="#/deal/us_scenarios">US tariffs</a></div>
        <p class="block-sub">Top 10 losers from US tariffs under the interim US deal (17%), as a share of market cap. The effect if the deal falls through (25%) is in small text.</p>
        <p class="note-line"><b>Checked 25 Dec 2026.</b> Cut diamonds, gemstones, lab-grown stones and toys now count as exempt under the US deal. The US has not named about $8 bn of other newly exempt goods; companies that make them would lose less than shown.</p>
        <div id="h-risk-list"></div>
      </section>
      <p class="hint">${esc(CONF_HELP)}</p>
    </div></details>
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
    if (D.has('policy_calendar')) { host.querySelector('#h-next-list').innerHTML = await calendar() || '<li class="empty">No dated events ahead.</li>'; return; }
    // fallback when the policy calendar is not in the build: agreement milestones and policy measures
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
