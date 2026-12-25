// Deals (top layer). #/deal = all deals as cards; #/deal/<deal_id> = one deal in plain words: status, a summary
// sentence built from the data, the sectors that gain most (bar chart), the companies that gain most, and the full
// Deal explorer tables behind "Show full detail".
import * as D from '../data.js';
import { esc, isNum, qs, setQS, spinner, link } from '../ui.js';
import { prefs } from '../store.js';
import { loadNames, cname } from './common.js';
import { loadDeals, signingDates, dealCard, dealStage, dealStatusText, dealOddsText, rail, companyRows, slItem, isIlliquid,
  usdS, rs, dLong, est, tone, DEAL_SHORT, NONE, US_DEAL_RATE_NOTE } from './simple.js';

const MKT_PHRASE = { EUN: 'the EU', GBR: 'the UK', CAN: 'Canada', OMN: 'Oman', NZL: 'New Zealand', AUS: 'Australia', ARE: 'the UAE', USA: 'the US' };
const mktPhrase = (ms) => (ms.length === 2 && ms.includes('CHE') ? 'Switzerland and Norway' : ms.map((m) => MKT_PHRASE[m] || cname(m)).join(' and '));
const plainSub = (s) => String(s || '').split(' (')[0];
const listWords = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

export async function render(host, parts) {
  await loadNames();
  const [deals, signing] = await Promise.all([loadDeals(), signingDates()]);
  if (!deals.length) { host.innerHTML = '<div class="page"><h1 class="title">Deals</h1><p class="empty">Deal model output is not in this build.</p></div>'; return; }
  const d = deals.find((x) => x.deal_id === parts[0]);
  if (!d) {
    host.innerHTML = `<div class="page">
      <h1 class="title">Deals</h1>
      <p class="lede">India’s trade deals and US tariffs, one card each. Open one to see which sectors and listed companies it moves.</p>
      <div class="deal-grid">${deals.map((x) => dealCard(x, signing, { big: true })).join('')}</div>
      <p class="hint">Want every table, band and HS line? Use the <a href="#/deals/${esc(deals[0].deal_id)}">Deal explorer</a> in the Research desk.</p>
    </div>`;
    return;
  }
  const isUS = d.deal_id === 'us_scenarios';
  const markets = String(d.markets || '').split(',').filter(Boolean);
  const fx = D.manifest.deals?.fx_usd_inr;
  const toCr = (v) => (isNum(v) && fx ? (v * fx) / 1e7 : null);
  const name = isUS ? 'US tariffs' : d.short;
  const stage = dealStage(d);
  let liquidOnly = prefs.get('liquidOnly', true);

  host.innerHTML = `<div class="page">
    <nav class="crumb" aria-label="Breadcrumb"><a href="#/deal">Deals</a><span aria-hidden="true">/</span><span>${esc(name)}</span></nav>
    <header class="deal-head">
      <h1 class="title">${esc(isUS ? 'US tariffs and the interim US trade deal' : d.label)}</h1>
      <p class="status-line"><b>${esc(dealStatusText(d, signing[d.agreement_id]))}</b><span>${esc(dealOddsText(d))}</span>${stage < 4 && d.working_eif && !isUS ? `<span title="Working assumption of the model, not a legal date">Model assumes it applies from ${esc(dLong(d.working_eif))}</span>` : ''}</p>
      ${rail(d)}
      <div class="summary" id="dp-sum">${spinner()}</div>
    </header>
    <div class="tiles" id="dp-tiles"></div>
    ${d.deal_id === 'in_uk_ceta' ? await ukTakeup() : ''}
    <section class="block" aria-labelledby="dp-h-sec">
      <div class="block-head"><h2 id="dp-h-sec">${isUS ? 'Sectors that lose most' : 'Sectors that gain most'}</h2></div>
      <p class="block-sub">${isUS ? 'Exports lost to cheaper rivals by FY31 under the interim deal (17%).' : 'Extra exports by FY31 if the deal applies as modelled.'} Top 6 sectors, in US$ and ₹ crore a year.</p>
      <div id="dp-bars">${spinner()}</div>
    </section>
    <section class="block" aria-labelledby="dp-h-co">
      <div class="block-head"><h2 id="dp-h-co">${isUS ? 'Companies that lose most' : 'Companies that gain most'}</h2>
        <label class="switch"><input type="checkbox" id="dp-liq"${liquidOnly ? ' checked' : ''}><span>Liquid only</span></label></div>
      <p class="block-sub">${isUS ? 'Top 10 by the FY31 effect of US tariffs under the interim deal (17%), as a share of market cap; the effect if the deal falls through (25%) is in small text.' : `Top 10 by the FY31 effect of this deal alone, as a share of market cap.`}</p>
      <div id="dp-co">${spinner()}</div>
    </section>
    <section class="block detail-block">
      <button type="button" class="btn-quiet" id="dp-full" aria-expanded="false" aria-controls="dp-full-body">Show full detail</button>
      <span class="hint">HS lines, ranges, long-run gains, India-minus-rival duty gaps and all filters.</span>
      <div id="dp-full-body" class="full-body" hidden></div>
    </section>
  </div>`;

  // ---------------------------------------------------------------- sectors (bars)
  await D.ensure('deal_subsector');
  const valCol = isUS ? 'dx_fy31_relative_only' : 'dx_fy31';
  const secs = await D.q(`select subsector, sum(${valCol}) v,
      sum(gap_pre * tam_2024_usd) filter (where gap_pre is not null) / nullif(sum(tam_2024_usd) filter (where gap_pre is not null), 0) gp,
      sum(gap_end * tam_2024_usd) filter (where gap_end is not null) / nullif(sum(tam_2024_usd) filter (where gap_end is not null), 0) ge,
      string_agg(top_rivals, '; ') rv
    from deal_subsector where importer in (${D.litList(markets)}) and scenario = 'S1_PW' group by 1
    having sum(${valCol}) ${isUS ? '< 0' : '> 0'} order by v ${isUS ? 'asc' : 'desc'} limit 6`);
  const max = Math.max(...secs.map((s) => Math.abs(s.v || 0)), 1);
  // first named rival among those displaced (skip aggregates such as OTH = other origins)
  const rivalOf = (rv) => { for (const m of String(rv || '').matchAll(/\b([A-Z]{3})\b/g)) if (!['OTH', 'ROW', 'WLD', 'S19'].includes(m[1])) return cname(m[1]); return null; };
  host.querySelector('#dp-bars').innerHTML = secs.length ? `<ul class="hbars">${secs.map((s) => {
    const dg = isNum(s.ge) && isNum(s.gp) ? s.ge - s.gp : null;
    const rival = rivalOf(s.rv);
    let note;
    if (!isNum(dg)) note = 'Duty comparison with rivals not available';
    else if (dg < -0.05) note = `India becomes ${Math.abs(dg).toFixed(1)} pts cheaper than rivals${rival ? ` such as ${rival}` : ''}`;
    else if (dg > 0.05) note = `India becomes ${dg.toFixed(1)} pts dearer than rivals${rival && !isUS ? ` such as ${rival}` : ''}`;
    else note = 'Little change in the duty gap with rivals';
    return `<li><span class="hb-name">${esc(s.subsector)}</span>
      <span class="hb-track"><span class="hb-fill ${tone(s.v)}" style="width:${(100 * Math.abs(s.v) / max).toFixed(1)}%"></span></span>
      <span class="hb-val ${tone(s.v)}">${usdS(s.v)} <small>${rs(toCr(s.v))}</small>${est()}</span>
      <span class="hb-note" title="Import-weighted duty India pays minus the average of its top-5 rival suppliers, before vs after${isUS ? ' (most likely US outcome)' : ' the deal'}.">${esc(note)}</span></li>`;
  }).join('')}</ul>` : '<p class="empty">No sector shows a modelled change for this deal.</p>';

  // ---------------------------------------------------------------- companies
  async function companies() {
    const liq = liquidOnly ? 'and s.liquid' : '';
    let rows;
    if (isUS) {
      rows = (await D.q(`select s.* from company_summary s where s.us_deal_cr < 0 and s.us_deal_pct_mcap is not null ${liq} order by s.us_deal_pct_mcap asc limit 10`))
        .map((r) => ({ ...r, driver: r.drivers_risk || `US ${plainSub(r.subsector)}`, eff_cr: r.us_deal_cr, eff_pct_mcap: r.us_deal_pct_mcap, small: `if the deal falls through (25%): ${rs(r.us_nodeal_cr)}`,
          illiquid: isIlliquid(r.liquidity_band), item: slItem(r, 'Deal page: US tariffs', { why: r.drivers_risk, effect: r.us_deal_cr, pctE: r.us_deal_pct_ebitda, pctM: r.us_deal_pct_mcap }) }));
    } else {
      rows = (await D.q(`select c.isin, c.top_sub, c.dexp31_cr, c.ebitda31_cr, c.pct_ebitda, c.pct_mcap, s.* exclude (isin)
          from company_deal c join company_summary s using (isin)
          where c.deal_id = ${D.lit(d.deal_id)} and c.ebitda31_cr > 0 and c.pct_mcap is not null ${liq} order by c.pct_mcap desc limit 10`))
        .map((r) => { const why = `${DEAL_SHORT[d.deal_id]} ${plainSub(r.top_sub)}`; return { ...r, driver: why, eff_cr: r.ebitda31_cr, eff_pct_mcap: r.pct_mcap,
          small: `extra exports ${rs(r.dexp31_cr)} a year`, illiquid: isIlliquid(r.liquidity_band),
          item: slItem(r, `Deal page: ${d.short}`, { why, effect: r.ebitda31_cr, pctE: r.pct_ebitda, pctM: r.pct_mcap }) }; });
    }
    host.querySelector('#dp-co').innerHTML = companyRows(rows, { model: true, effectLabel: isUS ? 'With the US deal' : 'Effect by FY31', empty: liquidOnly ? 'No liquid listed company shows a gain from this deal. Untick “Liquid only” to include thinly traded names.' : 'No listed company shows a gain from this deal.' });
    return rows;
  }
  host.querySelector('#dp-liq').addEventListener('change', (e) => { liquidOnly = e.target.checked; prefs.set('liquidOnly', liquidOnly); companies().catch(console.error); });
  const shown = await companies();

  // ---------------------------------------------------------------- summary sentence + tiles (generated from the data)
  const top = shown[0];
  const lead = listWords(secs.slice(0, 3).map((s) => plainSub(s.subsector)).filter((v, i, a) => a.indexOf(v) === i));
  const where = mktPhrase(markets);
  let sum;
  if (isUS) {
    sum = `An interim US trade deal was concluded on ${esc(dLong(d.concluded))}: 17% on most Indian goods, not yet signed, with final rates due in early 2027. ${esc(US_DEAL_RATE_NOTE)} With the deal, India loses about ${usdS(d.headline_usd, { sign: false })} (${rs(d.headline_cr, { sign: false })}) of US exports a year to cheaper rivals by FY31${lead ? `, mostly in ${esc(lead)}` : ''}${isNum(d.us_nodeal_rel_usd) ? ` (${usdS(d.us_nodeal_rel_usd, { sign: false })} if the deal falls through)` : ''}; counting the drop in US demand that hits every supplier, India’s US exports fall by ${usdS(d.us_total_usd, { sign: false })}. ${esc(d.verdict || '')}${top ? `; the hardest hit is ${esc(top.company)} (${rs(top.us_deal_cr)} EBITDA with the deal, ${esc(pcPlain(top.us_deal_pct_mcap))} of market cap)` : ''}.`;
  } else {
    const st = stage === 4 ? `The ${esc(name)} deal has been in force since ${esc(dLong(d.in_force))}, so the figures are the effect still to come beyond 2024 trade.`
      : stage === 2 && signing[d.agreement_id] ? `The ${esc(name)} deal is concluded and due to be signed on ${esc(dLong(signing[d.agreement_id]))}; the model assumes it applies from ${esc(dLong(d.working_eif))}.`
      : `The ${esc(name)} deal is ${stage === 3 ? 'signed' : 'concluded but not signed'}; the model assumes it applies from ${esc(dLong(d.working_eif))} (${esc(dealOddsText(d).replace(/^~/, 'about ').replace(/^(\w)/, (c) => c.toLowerCase()))}).`;
    sum = `${st} By FY31 India could export about ${usdS(d.headline_usd, { sign: false })} (${rs(d.headline_cr, { sign: false })}) more a year to ${esc(where)}${isNum(d.headline_low_usd) ? ` (range ${usdS(d.headline_low_usd, { sign: false })} to ${usdS(d.headline_high_usd, { sign: false })})` : ''}${lead ? `, led by ${esc(lead)}` : ''}. For listed companies: ${esc(lowerFirst(d.verdict || ''))}${top ? `; the largest gain is ${esc(top.company)} (about ${rs(top.ebitda31_cr)} EBITDA, ${esc(pcPlain(top.pct_mcap))} of market cap)` : ''}.`;
  }
  host.querySelector('#dp-sum').innerHTML = `${sum} ${est()}`
    + (isUS ? '<p class="note-line">Exempt in the model: goods on the published US exemption list, plus cut diamonds, gemstones, lab-grown stones and toys. Not modelled, because no list is published: about $8 bn of other newly exempt goods, lower rates on some labour-intensive goods, and the auto-parts quota. All other goods pay 17%.</p>' : '');
  host.querySelector('#dp-tiles').innerHTML = (isUS ? [
    ['Exports lost to rivals by FY31, with the deal', usdS(d.headline_usd), `${rs(d.headline_cr)} a year; if the deal falls through ${usdS(d.us_nodeal_rel_usd)}`, tone(d.headline_usd)],
    ['Total change in US exports', usdS(d.us_total_usd), 'with the deal; includes weaker US demand for everyone', tone(d.us_total_usd)],
    ['Listed companies hit hard', `${d.n_material ?? NONE}`, `lose &gt;5% of EBITDA with the deal; ${d.n_material_liquid ?? 0} liquid`, ''],
  ] : [
    [stage === 4 ? 'More exports still to come by FY31' : 'Extra exports by FY31', usdS(d.headline_usd), `${rs(d.headline_cr)} a year`, tone(d.headline_usd)],
    ['Range', `${usdS(d.headline_low_usd, { sign: false })} – ${usdS(d.headline_high_usd, { sign: false })}`, 'low and high cases', ''],
    ['Listed companies materially helped', `${d.n_material ?? NONE}`, `gain &gt;1% of EBITDA · ${d.n_material_liquid ?? 0} liquid`, ''],
  ]).map(([l, v, s, c]) => `<div class="tile"><span class="tile-l">${esc(l)}</span><span class="tile-v ${c}">${v}${c ? est() : ''}</span><span class="tile-s">${s}</span></div>`).join('');

  // ---------------------------------------------------------------- full detail (the Deal explorer, embedded)
  const btn = host.querySelector('#dp-full'), body = host.querySelector('#dp-full-body');
  let loaded = false;
  async function showFull(open) {
    btn.setAttribute('aria-expanded', String(open)); btn.textContent = open ? 'Hide full detail' : 'Show full detail';
    body.hidden = !open; setQS({ full: open ? '1' : '' });
    if (open && !loaded) { loaded = true; body.innerHTML = spinner(); const mod = await import('./deals.js'); await mod.render(body, [d.deal_id], { embedded: true }); }
  }
  btn.addEventListener('click', () => showFull(body.hidden).catch((e) => { console.error(e); body.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }));
  if (qs().get('full') === '1') await showFull(true);
}
/** Actual use of the UK deal, by month, on lines where the deal is the only way to a lower duty. */
async function ukTakeup() {
  if (!D.has('uk_takeup')) return '';
  const rows = (await D.q('select * from uk_takeup order by period')).filter((r) => isNum(r.pur_e3_fta_only_lines));
  if (!rows.length) return '';
  const m = (v) => `£${Math.round(v / 1e6).toLocaleString('en-GB')}m`;
  const f = rows[0], l = rows.at(-1), pct = (r) => `${(100 * r.pur_e3_fta_only_lines).toFixed(0)}%`;
  return `<section class="block" id="uk-takeup" aria-labelledby="dp-h-use">
    <div class="block-head"><h2 id="dp-h-use">How much the deal is being used</h2></div>
    <p class="block-sub">${rows.length > 1 ? `Use went from ${pct(f)} in ${dLong(f.period)} to ${pct(l)} in ${dLong(l.period)}.` : `Use was ${pct(l)} in ${dLong(l.period)}.`}</p>
    <ul class="hbars">${rows.map((r) => `<li><span class="hb-name">${dLong(r.period)}</span>
      <span class="hb-track"><span class="hb-fill" style="width:${(100 * r.pur_e3_fta_only_lines).toFixed(1)}%"></span></span>
      <span class="hb-val">${(100 * r.pur_e3_fta_only_lines).toFixed(1)}% <small>${m(r.e3_used_gbp)} of ${m(r.e3_dutiable_gbp)}</small></span></li>`).join('')}</ul>
    <p class="hint">Share, by value, of UK imports from India that claimed the deal’s lower duty. It counts only products that pay duty otherwise and have no other lower-duty scheme. The deal began on 15 Jul 2026; July is left out because the customs file does not record the deal that month. Later corrections can raise recent months. ${link('https://www.uktradeinfo.com/', 'Source: UK customs (HMRC)')}</p>
  </section>`;
}
const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const pcPlain = (v) => (isNum(v) ? `${Math.abs(v) < 0.05 ? '<0.1' : Math.abs(v).toFixed(1)}%` : 'n/a');
