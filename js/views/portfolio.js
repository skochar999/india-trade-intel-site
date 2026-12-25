// Paper portfolio. Reachable only when the paper_portfolio dataset is in the build (see VIEWS in app.js).
import * as D from '../data.js';
import { esc, isNum } from '../ui.js';
import { rs, pc, dEvid, dLong, NONE } from './simple.js';

const p1 = (v) => pc(v, { sign: false });
const p0 = (v) => (isNum(v) ? `${Math.abs(v).toFixed(0)}%` : NONE);
function howTested(t) {
  const row = (l, a, b) => `<tr><th scope="row">${l}</th><td>${a}</td><td>${b}</td></tr>`;
  return `<details class="sect" id="pf-test"><summary><span class="sect-t">How it tested</span><span class="sect-h">Past results, and why to doubt them</span></summary><div class="sect-body pf-test">
    <p>${dLong(t.test_from.slice(0, 7))} to ${dLong(t.test_to.slice(0, 7))}, after costs and tax.</p>
    <table><thead><tr><th scope="col"><span class="sr">What was held</span></th><th scope="col">Gain a year</th><th scope="col">Worst fall</th></tr></thead><tbody>
      ${row('This method', `<b>${p1(t.net_pct)}</b>`, p0(t.fall_pct))}${row('All 150 companies, held equally', p1(t.equal_pct), p0(t.equal_fall_pct))}${row('Nifty 500', p1(t.nifty_pct), 'not given')}</tbody></table>
    <ul>
      <li>It passed only narrowly: p-value ${isNum(t.p_all) ? t.p_all : NONE} against a limit of 0.05 (lower means less likely to be luck).</li>
      <li>Tested only from May 2024 it fails: p-value ${isNum(t.p_since_2024) ? t.p_since_2024 : NONE}.</li>
      <li>The 150 companies were chosen in Dec 2026, which flatters the results by an unknown amount.</li>
      <li>Customs data and exposure to the trade deals did not predict returns, so neither is used.</li>
      ${isNum(t.liquid_net_pct) ? `<li>The test also held some hard-to-trade companies that this list leaves out. Without them it made ${p1(t.liquid_net_pct)} a year, against ${p1(t.liquid_equal_pct)} for holding all equally.</li>` : ''}
    </ul></div></details>`;
}

export async function render(host) {
  const rows = await D.q('select * from paper_portfolio order by weight_pct desc nulls last');
  const t = D.has('portfolio_test') ? await D.q1('select * from portfolio_test') : null;
  const same = (k) => (rows.every((r) => r[k] === rows[0][k]) ? rows[0][k] : null);   // say once what is the same for all
  const exit = same('exit_rule'), since = same('since');
  host.innerHTML = `<div class="page">
    <nav class="crumb" aria-label="Breadcrumb"><a href="#/home">Home</a><span aria-hidden="true">/</span><span>Paper portfolio</span></nav>
    <h1 class="title">Paper portfolio</h1>
    <p class="lede">This list follows share-price momentum, not trade-deal evidence. Paper only: no real money is in it.</p>
    ${t ? howTested(t) : ''}
    <p class="block-sub pf-intro">${rows.length} ${rows.length === 1 ? 'company' : 'companies'}${since ? `, since ${dEvid(since)}` : ''}.${exit ? ` Each one ${esc(exit.charAt(0).toLowerCase() + exit.slice(1))}.` : ''}</p>
    <ul class="pf-list">${rows.map((r) => `<li>
      <span class="pf-name"><a href="#/company/${esc(r.isin)}">${esc(r.company)}</a>${since || !r.since ? '' : `<small>since ${dEvid(r.since)}</small>`}</span>
      <span class="pf-size"><b>${p1(r.weight_pct)}</b><small>${rs(r.amount_cr, { sign: false })}</small></span>
      <span class="pf-why">${r.entry_reason ? esc(r.entry_reason) : 'No reason recorded.'}${exit || !r.exit_rule ? '' : ` ${esc(r.exit_rule)}.`}</span></li>`).join('')}</ul>
  </div>`;
}
