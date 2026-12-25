// Shared pieces of the simple top layer (home, deals, companies, company card): plain-language formatters,
// deal status wording, confidence badges and the company row list with its "Model this" checkbox.
// Technical labels (scenario ids, model versions) live only in tooltips here.
import * as D from '../data.js';
import { esc, isNum, link } from '../ui.js';
import { shortlist } from '../store.js';

export const MODEL_NOTE = 'Model estimate, first pass (exposure model exp-fp-v0.1 on opportunity engine opp-v1.0). Most likely scenario (S1_PW) = the interim US deal at 17% (owner decision, 15 Dec 2026). Not yet a full 5-year model.';
// Interim India–US deal (agreements.json in_us_bta, concluded 14 Dec 2026): 17% on eligible goods; final 301 rates early 2027.
export const US_DEAL_RATE_NOTE = '17% is higher than today’s 10%, but well below the 25% threatened without a deal.';
export const DEAL_SHORT = { in_eu_fta: 'EU', in_uk_ceta: 'UK', in_can_cepa: 'Canada', in_efta_tepa: 'EFTA', in_omn_cepa: 'Oman', in_nz_fta: 'NZ', in_aus_ecta: 'Australia', in_uae_cepa: 'UAE', us_scenarios: 'US tariffs', in_us_bta: 'US tariffs' };
export const DEAL_ORDER = ['in_eu_fta', 'in_uk_ceta', 'in_can_cepa', 'in_efta_tepa', 'in_omn_cepa', 'in_nz_fta', 'in_aus_ecta', 'in_uae_cepa', 'us_scenarios'];
/** agreement id -> deal page id (the US agreement maps to the US tariff page) */
export const dealOfAgreement = (ag) => (ag === 'in_us_bta' ? 'us_scenarios' : DEAL_ORDER.includes(ag) ? ag : null);

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-07-15' -> '15 Jul 2026'; '2027-04' -> 'Apr 2027' */
export function dLong(s) {
  if (!s) return '';
  const m = String(s).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (!m) return esc(s);
  return m[3] ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : `${MON[+m[2] - 1]} ${m[1]}`;
}
export const today = () => new Date().toISOString().slice(0, 10);

const inr = (d) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const en = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const MINUS = '−';
/** sign: true = always signed (+/−); false = magnitude only (the sentence carries the direction) */
const sgn = (v, sign) => (!sign ? '' : v < 0 ? MINUS : v > 0 ? '+' : '');
export const NONE = '<span class="none" title="Not available: no data (not zero)">–</span>';

/** ₹ crore: 1 decimal below 100, none above. */
export function rs(v, { sign = true } = {}) {
  if (!isNum(v)) return NONE;
  const a = Math.abs(v);
  const r = a < 100 ? +a.toFixed(1) : Math.round(a);
  if (r === 0) return '₹0 cr';
  return `${sgn(v, sign)}₹${inr(a < 100 ? 1 : 0).format(r)} cr`;
}
/** value already in percent units */
export function pc(v, { sign = true } = {}) {
  if (!isNum(v)) return NONE;
  const a = Math.abs(v);
  if (a > 0 && a < 0.05) return `${sgn(v, sign)}&lt;0.1%`;
  return `${sgn(+v.toFixed(1), sign)}${en(1).format(a)}%`;
}
/** USD: $1.05 bn / $139m / $8.6m */
export function usdS(v, { sign = true } = {}) {
  if (!isNum(v)) return NONE;
  const a = Math.abs(v), s = sgn(v, sign);
  if (a >= 1e9) return `${s}$${en(a >= 1e10 ? 1 : 2).format(a / 1e9)} bn`;
  if (a >= 1e6) return `${s}$${en(a >= 1e8 ? 0 : 1).format(a / 1e6)}m`;
  if (a >= 1e3) return `${s}$${en(0).format(a / 1e3)}k`;
  return `${s}$${en(0).format(a)}`;
}
export const est = (why = MODEL_NOTE) => `<abbr class="est-tag" title="${esc(why)}">est.</abbr>`;
export const tone = (v) => (!isNum(v) || Math.abs(v) < 1e-9 ? '' : v > 0 ? 'gain' : 'loss');

// ---------------------------------------------------------------- deal status in plain words
/** stage on the rail: 1 talks, 2 concluded, 3 signed, 4 in force */
export function dealStage(d) {
  if (d.in_force || d.status === 'operational') return 4;
  if (d.signed) return 3;
  if (/concluded/.test(d.status || '')) return 2;   // negotiations_concluded, interim_agreement_concluded
  return 1;
}
export function dealStatusText(d, signingDate) {
  const st = dealStage(d);
  if (st === 4) return `In force since ${dLong(d.in_force)}`;
  if (st === 3) return `Signed ${dLong(d.signed)}, not yet in force`;
  if (st === 2) {
    if (d.deal_id === 'us_scenarios') return `Interim deal concluded ${dLong(d.concluded)}: 17% on most Indian goods; not yet signed; final rates early 2027`;
    if (signingDate) return `Concluded; signing ${dLong(signingDate)}`;
    return `Concluded, not signed${d.working_eif ? `: expected ${String(d.working_eif).slice(0, 4)}` : ''}`;
  }
  return d.deal_id === 'us_scenarios' ? 'Talks under way; no deal yet' : 'Under negotiation';
}
export function dealOddsText(d) {
  if (dealStage(d) === 4) return 'Tariff cuts already applying';
  if (d.deal_id === 'us_scenarios' && d.p24 >= 0.999) return 'Model treats the deal as certain (owner decision, 15 Dec 2026)';
  if (!isNum(d.p24)) return 'Odds not assessed';
  const p = Math.round(d.p24 * 100 / 5) * 5;
  return d.deal_id === 'us_scenarios' ? `~${p}% chance of a US deal within 2 years` : `~${p}% likely in force within 2 years`;
}
export function dealHeadline(d) {
  if (d.deal_id === 'us_scenarios') return { value: usdS(d.headline_usd), cls: tone(d.headline_usd), label: 'exports lost to cheaper rivals by FY31, with the deal' };
  return { value: usdS(d.headline_usd), cls: tone(d.headline_usd), label: dealStage(d) === 4 ? 'more exports still to come by FY31' : 'extra exports by FY31' };
}
const RAIL = ['Talks', 'Concluded', 'Signed', 'In force'];
export function rail(d) {
  const st = dealStage(d);
  return `<ol class="rail" aria-label="Stage: ${RAIL[st - 1]}">${RAIL.map((x, i) => `<li class="${i < st ? 'done' : ''}${i === st - 1 ? ' now' : ''}"><span>${x}</span></li>`).join('')}</ol>`;
}
/** next exact-dated signing milestone per agreement (for "Signing 16 Dec 2026") */
export async function signingDates() {
  if (!D.has('agreement_milestones')) return {};
  const rows = await D.q(`select agreement_id, min(date)::VARCHAR d from agreement_milestones
    where kind = 'upcoming' and date is not null and date >= ${D.lit(today())} and (event ilike '%signature%' or event ilike '%signing%') group by 1`);
  return Object.fromEntries(rows.map((r) => [r.agreement_id, r.d]));
}
export async function loadDeals() {
  if (!D.has('deal_summary')) return [];
  const rows = await D.q('select * from deal_summary');
  return DEAL_ORDER.map((id) => rows.find((r) => r.deal_id === id)).filter(Boolean);
}
export function dealCard(d, signing, { big = false } = {}) {
  const h = dealHeadline(d);
  const name = d.deal_id === 'us_scenarios' ? 'US tariffs' : d.short;
  return `<a class="deal-card${big ? ' big' : ''}${d.deal_id === 'us_scenarios' ? ' us' : ''}" href="#/deal/${esc(d.deal_id)}">
    <span class="dc-name">${esc(name)}</span>
    <span class="dc-status">${esc(dealStatusText(d, signing[d.agreement_id]))}</span>
    ${rail(d)}
    <span class="dc-odds">${esc(dealOddsText(d))}</span>
    <span class="dc-head ${h.cls}" title="${esc(d.deal_id === 'us_scenarios' ? `India's exports lost to rival suppliers with the interim deal (17%). If the deal falls through (25%): ${usdS(d.us_nodeal_rel_usd).replace(/<[^>]+>/g, '')}. Total change in India's US exports including the drop in US demand: ${usdS(d.us_total_usd).replace(/<[^>]+>/g, '')}.` : dealStage(d) === 4 ? 'Effect still to come beyond what 2024 trade already shows.' : 'If the deal enters into force; not weighted by the odds.')}">${h.value}${est()}</span>
    <span class="dc-headl">${esc(h.label)}</span>
    ${d.deal_id === 'us_scenarios' ? `<span class="dc-note">${esc(US_DEAL_RATE_NOTE)}</span>` : ''}
    <span class="dc-verdict">${esc(d.verdict || '')}</span>
  </a>`;
}

/** One-glance deal card for Home: name, stage, status and headline only. */
export function dealMini(d, signing) {
  const h = dealHeadline(d);
  const us = d.deal_id === 'us_scenarios';
  return `<a class="deal-card mini${us ? ' us' : ''}" href="#/deal/${esc(d.deal_id)}">
    <span class="dc-name">${us ? 'US tariffs' : esc(d.short)}</span>${rail(d)}
    <span class="dc-status">${esc(dealStatusText(d, signing[d.agreement_id]))}</span>
    <span class="dc-headl"><b class="${h.cls}">${h.value}</b>${est()} ${esc(h.label)}</span>
  </a>`;
}

// ---------------------------------------------------------------- evidence from filings
/** group in the data -> [filter name, also the badge when the data has no status_label; one-sentence meaning; style] */
export const EVIDENCE = {
  proven: ['Showing in results', 'Its results show a gain, and it names a trade deal as a cause.', 'good'],
  expected: ['Expected, with specifics', 'It expects a gain from a trade deal and gives specifics.', 'soft'],
  interest: ['Only enquiries so far', 'It mentions interest or hopes linked to a trade deal, but no orders or numbers.', 'note'],
  other_growth: ['Growing for other reasons', 'It shows good signs, but none firmly linked to a trade deal.', 'plain'],
  mixed: ['Mixed picture', 'It shows good and bad signs, with no clear direction.', 'warn'],
  no_evidence: ['No useful evidence', 'We read its filings and found nothing useful about trade deals.', 'plain'],
  weakening: ['Getting worse', 'Its recent filings show more bad signs than good ones.', 'bad'],
};
export const UNREAD = 'Filings not read yet';
const tag = (t, cls, title = '') => `<span class="ev-tag ev-${cls}"${title ? ` title="${esc(title)}"` : ''}>${esc(t)}</span>`;
const CHANNEL = { import_side: 'Gains from cheaper imports', supplier_to_exporter: 'Supplies exporters' };
/** Channel in words. The import label is a gain, so it is shown only when the evidence points to one
    (a company hurt by cheap imports carries the same channel code). */
export const channelText = (r) => (r?.channel === 'import_side' && !['proven', 'expected', 'interest'].includes(r.grp) ? '' : CHANNEL[r?.channel] || '');
/** r = row with grp, status_label, mixed, channel. The badge text comes from the data (status_label). */
export function evBadge(r) {
  const { grp, mixed, status_label: label } = r || {};
  const e = EVIDENCE[grp];
  if (!e) return tag(UNREAD, 'none');
  const ch = channelText(r);
  return tag(label || e[0], e[2], e[1]) + (mixed && grp !== 'mixed' ? ` ${tag('Mixed picture', 'warn', 'It also shows signs pointing the other way.')}` : '') + (ch ? ` ${tag(ch, 'plain')}` : '');
}
/** Price test label -> words. It compares the price move with the small modelled gain; it cannot show why the price moved. */
export const PRICED = { mostly: 'Price already up a lot', partly: 'Price already up a lot', 'not priced': 'Price hasn’t moved up', unclear: 'Price gives no clear answer' };
/** '2026-11-16', '2026-11', 'FY26 AR', 'Q2FY27 call', '2027-02 to 2027-03' -> plain words (escaped) */
export function dEvid(s) {
  if (!s) return 'date not given';
  const r = String(s).match(/^(\d{4}-\d{2}(?:-\d{2})?) to (\d{4}-\d{2}(?:-\d{2})?)$/);
  if (r) return `${dLong(r[1]).replace(r[1].slice(0, 4) === r[2].slice(0, 4) ? / \d{4}$/ : /$^/, '')} to ${dLong(r[2])}`;
  return dLong(String(s).replace(/ AR$/, ' annual report').replace(/^(Q\d)(FY)/, '$1 $2'));
}
export const evSource = (r) => `<span class="ev-src">${dEvid(r.headline_date)}${r.headline_url ? `, ${link(r.headline_url, 'source')}` : ''}</span>`;
/** SQL: every company with an export estimate or a filing read, with both sets of columns */
export function companyBase() {
  if (!D.has('company_evidence')) return "(select *, null::varchar grp, null::varchar status_label, null::varchar channel, null::int rank, false mixed, null::varchar headline, null::varchar headline_date, null::varchar headline_url from company_summary)";
  if (!D.has('company_summary')) return '(select *, null::varchar sector, null::varchar confidence, null::double combined_pct_mcap, null::double us_deal_pct_mcap from company_evidence)';
  return `(select s.* replace (coalesce(s.isin, e.isin) as isin, coalesce(s.company, e.company) as company, coalesce(s.nse_symbol, e.nse_symbol) as nse_symbol,
      coalesce(s.liquidity_band, e.liquidity_band) as liquidity_band, coalesce(s.liquid, e.liquid) as liquid, coalesce(s.subsector, e.subsector) as subsector),
      e.grp, e.status_label, e.channel, e.rank, e.net, e.mixed, e.headline, e.headline_date, e.headline_url
    from company_summary s full join company_evidence e on s.isin = e.isin)`;
}

// ---------------------------------------------------------------- confidence
const CONF_DOTS = { High: 3, Medium: 2, Low: 1 };
export function conf(level, reason) {
  const n = CONF_DOTS[level] || 0;
  return `<span class="conf conf-${(level || 'none').toLowerCase()}" title="${esc(reason || '')}"><i aria-hidden="true">${'●'.repeat(n)}${'○'.repeat(3 - n)}</i>${esc(level || 'n/a')}</span>`;
}
export const CONF_HELP = 'High = deep research pass done, or an audited export figure checked against filings, with at least part of the country split disclosed. Medium = checked against the latest annual report. Low = first-pass estimate, older research or weak evidence.';

// ---------------------------------------------------------------- "Model this"
export function slItem(r, from, { why, effect, pctE, pctM } = {}) {
  const f1 = (v) => (isNum(v) ? (Math.abs(v) < 100 ? v.toFixed(1) : Math.round(v).toString()) : null);
  const p1 = (v) => (isNum(v) ? `${v.toFixed(1)}%` : null);
  return {
    isin: r.isin, name: r.company, nse: r.nse_symbol || '', why: why ?? (r.drivers_gain || r.drivers_risk || r.subsector || ''),
    effect_cr: f1(effect ?? r.combined_cr), pct_ebitda: p1(pctE ?? r.combined_pct_ebitda), pct_mcap: p1(pctM ?? r.combined_pct_mcap),
    us_deal_cr: f1(r.us_deal_cr), us_nodeal_cr: f1(r.us_nodeal_cr), confidence: r.confidence || null, from,
  };
}
export function modelBox(item) {
  return `<label class="model-box"><input type="checkbox" class="model-this" data-isin="${esc(item.isin)}" data-item="${esc(JSON.stringify(item))}"${shortlist.has(item.isin) ? ' checked' : ''}><span>Model this</span></label>`;
}
export function modelButton(item) {
  const on = shortlist.has(item.isin);
  return `<button type="button" class="model-btn" data-isin="${esc(item.isin)}" data-item="${esc(JSON.stringify(item))}" aria-pressed="${on}">${on ? 'On shortlist ✓' : 'Model this'}</button>`;
}

// ---------------------------------------------------------------- company rows (4 columns + optional Model this)
/**
 * rows: [{isin, company, nse_symbol, driver, eff_cr, eff_pct_mcap, eff_pct_ebitda, small (html), confidence, confidence_reason, item}]
 * The effect is a model output and always carries "est.".
 */
export function companyRows(rows, { model = false, empty = 'No companies match.', effectLabel = 'Effect by FY31', driverLabel = 'What drives it' } = {}) {
  if (!rows.length) return `<p class="empty">${esc(empty)}</p>`;
  return `<div class="co-list${model ? ' with-model' : ''}" role="table" aria-label="Companies">
    <div class="co-row co-headrow" role="row"><span role="columnheader">Company</span><span role="columnheader">${esc(driverLabel)}</span><span role="columnheader" class="r">${esc(effectLabel)}</span><span role="columnheader" title="${esc(CONF_HELP)}">Confidence</span>${model ? '<span role="columnheader" class="sr">Shortlist</span>' : ''}</div>
    ${rows.map((r) => `<div class="co-row" role="row">
      <span class="co-name" role="cell"><a href="#/company/${esc(r.isin)}">${esc(r.company)}</a><small>${esc(r.nse_symbol || '')}${r.illiquid ? ' · <span title="Hard to trade ₹2 cr within 60 days">thinly traded</span>' : ''}</small></span>
      <span class="co-driver" role="cell">${r.driverHtml || esc(r.driver || '–')}</span>
      <span class="co-eff" role="cell">${!isNum(r.eff_cr) ? '<span class="none">not estimated</span>' : `<b class="${tone(r.eff_cr)}">${rs(r.eff_cr)} <small>EBITDA</small></b><span class="${tone(r.eff_pct_mcap)}">${pc(r.eff_pct_mcap)} of mcap${est()}</span>`}${r.small ? `<small class="co-small">${r.small}</small>` : ''}</span>
      <span class="co-conf" role="cell">${r.confidence ? conf(r.confidence, r.confidence_reason) : '<span class="none">–</span>'}</span>
      ${model ? `<span class="co-model" role="cell">${modelBox(r.item)}</span>` : ''}
    </div>`).join('')}
  </div>`;
}
export const isIlliquid = (band) => !['easy<=5d', 'ok<=20d', 'hard<=60d'].includes(band);
