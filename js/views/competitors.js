// I. Global competitor companies: renders intl_competitors when populated; otherwise research-in-progress plus
// the country-level competitor data that exist today.
import * as D from '../data.js';
import { esc, table, usd, pctRaw, grade, link, date, progress, int, txt } from '../ui.js';
import { loadNames, cname } from './common.js';

export async function render(host) {
  await loadNames();
  host.innerHTML = `<div class="page-head"><h1>Global competitor companies</h1><span class="sub">international manufacturers linked to products, markets, Indian competitors and customers</span></div><div id="i-body"></div>`;
  const body = host.querySelector('#i-body');
  if (!D.has('intl_competitors')) {
    body.innerHTML = `${progress('Competitor company database', `intl_competitors has ${int(D.rowsOf('intl_competitors'))} rows; competitor_costs ${int(D.rowsOf('competitor_costs'))}. Profiles (capacity, costs, tariff advantages, financials, customers) are collected in the company-research phase.`)}
      <section class="card" style="margin-top:12px"><h2>Available now: competitor countries</h2><p class="small">Country-level competition by product and market (shares, unit values, relative duties) is live in <a href="#/rivals">India vs rival countries</a> and in the supplier tables of <a href="#/product">Products</a>.</p></section>`;
    return;
  }
  const rows = await D.q(`select * from intl_competitors order by revenue_usd desc nulls last`);
  body.innerHTML = '<div id="i-t"></div>';
  table(body.querySelector('#i-t'), [
    { k: 'name', l: 'Company', cls: 'wrap' }, { k: 'country', l: 'Country', f: (v) => esc(cname(v)) }, { k: 'listed_where', l: 'Listed', f: txt },
    { k: 'products', l: 'Products', cls: 'clip' }, { k: 'hs6_list', l: 'HS6', cls: 'clip small' }, { k: 'revenue_usd', l: 'Revenue', num: true, f: (v) => usd(v) },
    { k: 'ebitda_margin_pct', l: 'EBITDA margin', num: true, f: (v) => pctRaw(v) }, { k: 'capacity', l: 'Capacity', cls: 'clip' }, { k: 'customers', l: 'Customers', cls: 'clip' },
    { k: 'grade', l: 'Grade', f: grade }, { k: 'source_url', l: 'Source', f: (v) => link(v) }, { k: 'as_of', l: 'As of', f: date },
  ], rows, { csv: 'intl_competitors' });
}
