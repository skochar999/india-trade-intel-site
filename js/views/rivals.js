// H. Competitor countries: India vs each rival by market. Matrix of duty gap and share change; drill-down per HS6.
import * as D from '../data.js';
import { esc, table, usd, pct, pp, num, int, NA, isNum, divergingBg, qs, setQS, spinner, errorBox } from '../ui.js';
import { loadNames, cname, hsDesc, SRC } from './common.js';
import { IMPORTER_NAMES, RIVALS } from '../config.js';

const gapv = (v) => (isNum(v) ? `<span style="color:${v < -0.05 ? 'var(--good)' : v > 0.05 ? 'var(--bad)' : 'inherit'}">${pp(v)}</span>` : NA);

export async function render(host) {
  await loadNames();
  if (!D.has('h_rival_summary')) { host.innerHTML = '<h1>Competitor countries</h1><p class="na">unavailable: tariff and trade databases not in this build.</p>'; return; }
  const p = qs();
  let metric = p.get('metric') || 'gap';
  const sum = await D.q(`select *, ind_2024_usd / nullif(imports_2024_usd, 0) - ind_2019_usd / nullif(imports_2019_usd, 0) ind_dshare,
      rival_2024_usd / nullif(imports_2024_usd, 0) - rival_2019_usd / nullif(imports_2019_usd, 0) riv_dshare from h_rival_summary`);
  const rivals = RIVALS.filter((r) => sum.some((s) => s.rival === r));
  const imps = (D.manifest.target_importers || []).filter((i) => sum.some((s) => s.importer === i));
  const by = new Map(sum.map((s) => [`${s.importer}|${s.rival}`, s]));
  let selM = p.get('m'), selR = p.get('r');

  host.innerHTML = `<div class="page-head"><h1>Competitor countries</h1><span class="sub">India vs ${rivals.length} rivals across ${imps.length} markets · where India gains or loses relative duty and share</span></div>
    <div class="controls"><span class="small muted">Cell shows:</span><div class="pills" id="h-met">
      <button type="button" class="pill" data-m="gap" aria-pressed="${metric === 'gap'}">Duty gap India − rival (pp)</button>
      <button type="button" class="pill" data-m="share" aria-pressed="${metric === 'share'}">Share change India − rival, 2019→24 (pp)</button>
      <button type="button" class="pill" data-m="count" aria-pressed="${metric === 'count'}">HS6 India gaining vs losing vs rival</button></div></div>
    <section class="card"><div id="h-mx" class="tbl-scroll" style="max-height:none"></div>
      <div class="card-note"><b>Duty gap</b>: India's minus the rival's current applicable AVE, averaged over HS6 that both supply, weighted by India + rival 2024 imports; blue = India pays less, red = India pays more. <b>Share change</b>: change in India's share minus change in the rival's share of the importer's imports in those HS6, 2019→2024. Duty vintages differ by market (UK/EU/US 2026 lines; WITS 2021 elsewhere — RCEP cuts missing for JPN/KOR, Mexico 2026 increase not mapped). ${esc(SRC.baci)} Click a cell for product detail.</div></section>
    <div id="h-detail" style="margin-top:12px"></div>`;

  const mx = host.querySelector('#h-mx');
  function paint() {
    const cell = (s) => {
      if (!s) return `<td class="cell"><span class="na">–</span></td>`;
      let v, txt, bg;
      if (metric === 'gap') { v = s.gap_w_pp; txt = isNum(v) ? num(v, 1) : '–'; bg = divergingBg(v, 5); }
      else if (metric === 'share') { v = isNum(s.ind_dshare) && isNum(s.riv_dshare) ? (s.ind_dshare - s.riv_dshare) * 100 : null; txt = isNum(v) ? num(v, 2) : '–'; bg = divergingBg(isNum(v) ? -v : null, 1); }
      else { txt = `${s.n_india_gaining_vs_rival}/${s.n_india_losing_vs_rival}`; v = s.n_india_gaining_vs_rival - s.n_india_losing_vs_rival; bg = divergingBg(-v, Math.max(20, (s.n_india_gaining_vs_rival + s.n_india_losing_vs_rival) / 3)); }
      const tt = `${cname(s.importer)} — India vs ${cname(s.rival)}: duty gap ${isNum(s.gap_w_pp) ? num(s.gap_w_pp, 2) + ' pp' : 'unavailable'} over ${s.n_hs6_with_rates} HS6 with rates; India duty advantage in ${s.n_india_duty_adv}, disadvantage in ${s.n_india_duty_disadv}; India gaining share vs rival in ${s.n_india_gaining_vs_rival}, losing in ${s.n_india_losing_vs_rival}; rival 2024 ${usd(s.rival_2024_usd).replace(/<[^>]+>/g, '')}, India ${usd(s.ind_2024_usd).replace(/<[^>]+>/g, '')}`;
      return `<td class="cell${s.importer === selM && s.rival === selR ? ' sel' : ''}" style="background:${bg}" title="${esc(tt)}" data-m="${s.importer}" data-r="${s.rival}" tabindex="0">${txt}</td>`;
    };
    mx.innerHTML = `<table class="t heat"><thead><tr><th>Market \\ rival</th>${rivals.map((r) => `<th class="num" title="${esc(cname(r))}">${esc(r)}</th>`).join('')}</tr></thead><tbody>${imps.map((i) => `<tr><th style="position:sticky;left:0;background:var(--surface-2)">${esc(IMPORTER_NAMES[i] || i)}</th>${rivals.map((r) => cell(by.get(`${i}|${r}`))).join('')}</tr>`).join('')}</tbody></table>`;
  }
  paint();
  host.querySelector('#h-met').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]'); if (!b) return;
    metric = b.dataset.m; setQS({ metric });
    for (const x of host.querySelectorAll('#h-met button')) x.setAttribute('aria-pressed', String(x === b));
    paint();
  });
  const pick = (td) => { selM = td.dataset.m; selR = td.dataset.r; setQS({ m: selM, r: selR }); paint(); detail(host.querySelector('#h-detail'), selM, selR, by.get(`${selM}|${selR}`)); };
  mx.addEventListener('click', (e) => { const td = e.target.closest('td[data-m]'); if (td) pick(td); });
  mx.addEventListener('keydown', (e) => { const td = e.target.closest('td[data-m]'); if (td && e.key === 'Enter') pick(td); });
  if (selM && selR) detail(host.querySelector('#h-detail'), selM, selR, by.get(`${selM}|${selR}`));
}

async function detail(el, m, r, s) {
  el.innerHTML = `<section class="card">${spinner(`Decrypting ${cname(m)} market data…`)}</section>`;
  try {
    await Promise.all([D.ensure('market_growth', m), D.ensure('tariff_rates')]);
    const rows = await D.q(`
      with rates as (select hs12 hs6, country, avg(ave_pct) ave from tariff_rates where importer = ${D.lit(m)} and scenario = 'current' and country in ('IND', ${D.lit(r)}) group by all),
      g as (select * from market_growth where importer = ${D.lit(m)} and supplier in ('IND', ${D.lit(r)}))
      select i.hs6, i.imports_2024, i.imports_cagr_5y, i.share_2019 ind19, i.share_2024 ind24, i.share_change_pp_5y ind_d, i.supplier_2024 ind_v,
        x.share_2019 r19, x.share_2024 r24, x.share_change_pp_5y r_d, x.supplier_2024 r_v,
        ri.ave ind_ave, rr.ave r_ave, ri.ave - rr.ave gap
      from g i join g x on x.hs6 = i.hs6 and x.supplier = ${D.lit(r)}
      left join rates ri on ri.hs6 = i.hs6 and ri.country = 'IND' left join rates rr on rr.hs6 = i.hs6 and rr.country = ${D.lit(r)}
      where i.supplier = 'IND' and (i.supplier_2024 > 0 or x.supplier_2024 > 0)
      order by coalesce(i.supplier_2024, 0) + coalesce(x.supplier_2024, 0) desc limit 2000`);
    const desc = await hsDesc(rows.map((x) => x.hs6));
    for (const x of rows) { x.desc = desc(x.hs6); x.rel = isNum(x.ind_d) && isNum(x.r_d) ? x.ind_d - x.r_d : null; x.quad = !isNum(x.gap) || !isNum(x.rel) ? 'n/a' : `${x.gap < -0.5 ? 'duty adv.' : x.gap > 0.5 ? 'duty disadv.' : 'duty parity'} · ${x.rel > 0 ? 'gaining' : x.rel < 0 ? 'losing' : 'flat'}`; }
    el.innerHTML = `<section class="card"><h2>${esc(cname(m))}: India vs ${esc(cname(r))}<span class="asof">HS6 both supply; CY2019→2024; current duties</span></h2>
      ${s ? `<p class="small">Weighted duty gap <b>${gapv(s.gap_w_pp)}</b> (India ${isNum(s.ind_ave_w) ? num(s.ind_ave_w, 2) + '%' : 'n/a'} vs ${esc(cname(r))} ${isNum(s.rival_ave_w) ? num(s.rival_ave_w, 2) + '%' : 'n/a'}); India duty advantage in ${int(s.n_india_duty_adv)} HS6, disadvantage in ${int(s.n_india_duty_disadv)}; India gaining vs ${esc(cname(r))} in ${int(s.n_india_gaining_vs_rival)} HS6, losing in ${int(s.n_india_losing_vs_rival)}. India 2024 ${usd(s.ind_2024_usd)} vs ${esc(cname(r))} ${usd(s.rival_2024_usd)}.</p>` : ''}
      <div id="h-t"></div></section>`;
    table(el.querySelector('#h-t'), [
      { k: 'hs6', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}?m=${m}">${esc(v)}</a>` }, { k: 'desc', l: 'Product', cls: 'clip' },
      { k: 'imports_2024', l: 'Imports 2024', num: true, f: (v) => usd(v) },
      { k: 'ind24', l: 'India share', num: true, f: (v) => pct(v) }, { k: 'ind_d', l: 'India Δ', num: true, f: (v) => pp(v) },
      { k: 'r24', l: `${r} share`, num: true, f: (v) => pct(v) }, { k: 'r_d', l: `${r} Δ`, num: true, f: (v) => pp(v) },
      { k: 'rel', l: 'India − rival Δ', num: true, f: (v) => pp(v) },
      { k: 'ind_ave', l: 'India duty', num: true, f: (v) => (isNum(v) ? num(v, 1) + '%' : NA) }, { k: 'r_ave', l: `${r} duty`, num: true, f: (v) => (isNum(v) ? num(v, 1) + '%' : NA) },
      { k: 'gap', l: 'Gap', num: true, f: gapv }, { k: 'quad', l: 'Position' },
    ], rows, { csv: `india_vs_${r}_${m}`, foot: 'Up to 2,000 HS6 by combined India + rival 2024 value. Filter e.g. "duty adv. · losing" to find where a tariff edge is not converting into share.' });
  } catch (e) { console.error(e); el.innerHTML = errorBox(e); }
}
