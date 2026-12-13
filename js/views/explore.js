// Products & markets (top layer): two plain choices that lead into the detailed Country and Product views.
import * as D from '../data.js';
import { esc } from '../ui.js';
import { IMPORTER_NAMES } from '../config.js';

const PARTNERS = ['EUN', 'GBR', 'CAN', 'CHE', 'NOR', 'OMN', 'NZL', 'AUS', 'ARE'];
const EXAMPLES = ['cotton t-shirts', 'bed linen', 'shrimps', 'footwear', 'tyres', 'basmati'];

export async function render(host) {
  const imps = D.manifest.target_importers || Object.keys(IMPORTER_NAMES);
  const other = imps.filter((m) => !PARTNERS.includes(m));
  const chip = (m) => `<a class="mchip" href="#/country/${esc(m)}">${esc(m === 'EUN' ? 'EU' : IMPORTER_NAMES[m] || m)}</a>`;
  host.innerHTML = `<div class="page">
    <h1 class="title">Products &amp; markets</h1>
    <p class="lede">Look at trade itself rather than companies: what a country buys and from whom, or how one product sells across 18 markets.</p>
    <div class="choices">
      <section class="choice" aria-labelledby="ex-m">
        <h2 id="ex-m">By market (country)</h2>
        <p>What a country imports, who supplies it, where India is gaining share, and the tariffs India pays against its rivals.</p>
        <h3>India’s trade-deal partners</h3>
        <div class="mchips">${PARTNERS.filter((m) => imps.includes(m)).map(chip).join('')}</div>
        <h3>Other large markets</h3>
        <div class="mchips">${other.map(chip).join('')}</div>
      </section>
      <section class="choice" aria-labelledby="ex-p">
        <h2 id="ex-p">By product</h2>
        <p>One product across 18 markets: India’s share over time, the main rival suppliers and the duty each of them pays.</p>
        <form id="ex-form" class="ex-form" role="search">
          <label for="ex-q" class="sr">Product name or HS code</label>
          <input id="ex-q" type="search" placeholder="Product name or HS code, e.g. 620342" autocomplete="off">
          <button type="submit" class="btn-primary">Find product</button>
        </form>
        <h3>Try</h3>
        <div class="mchips">${EXAMPLES.map((x) => `<a class="mchip" href="#/product/${encodeURIComponent(x)}">${esc(x)}</a>`).join('')}<a class="mchip" href="#/product">India’s top 100 exports</a></div>
      </section>
    </div>
  </div>`;
  host.querySelector('#ex-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = host.querySelector('#ex-q').value.trim();
    location.hash = v ? `#/product/${encodeURIComponent(v)}` : '#/product';
  });
}
