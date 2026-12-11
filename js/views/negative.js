// K. Negative impact: Indian products exposed to more import competition (opp_negative: India's EU-FTA tariff cuts).
import * as D from '../data.js';
import { esc, table, usd, pct, num, int, NA, progress, est, kpi, isNum, card } from '../ui.js';

const NOTE = 'Indicative import-side screen (opportunity engine opp-v1.0, METHODOLOGY s5 lower nest only: no domestic-production nest yet). India\'s tariff cuts under the EU-India FTA schedule (scheduled, pre-ratification; EIF assumed 2027-04-01). Rates grade A (schedule text); trade grade C (BACI); indicative EU import gain grade D.';

export async function render(host) {
  host.innerHTML = `<div class="page-head"><h1>Negative impact dashboard</h1><span class="sub">Indian products facing more import competition · company-level downside awaits company research</span></div><div id="k-body"></div>`;
  const body = host.querySelector('#k-body');
  if (!D.has('opp_negative')) {
    body.innerHTML = progress('Import-competition exposure', 'The opportunity engine\'s negative-exposure table (opp_negative) is not in this build.');
    return;
  }
  await D.ensure('opp_negative');
  const k = await D.q1(`select count(*) n, sum(imports_from_eu27_2024_usd) eu, sum(india_imports_2024_usd) tot, sum(indicative_eu_import_gain_lr_usd) gain, sum(import_cost_saving_pool_usd) pool,
      count(*) filter (where duty_cut_final_pp >= 5) n5 from opp_negative where not coalesce(excluded_bullion_crude, false)`);
  const rows = await D.q(`select hs6, description, sector, subsector, product_class, india_mfn_today * 100 mfn, rate_y1 * 100 y1, rate_y5 * 100 y5, rate_final * 100 fin, duty_cut_final_pp, duty_cut_y5_pp,
      staging_categories, n_lines, n_excluded_lines, any_trq, india_imports_2024_usd, imports_from_eu27_2024_usd, imports_from_chn_2024_usd, eu_share_of_india_imports,
      india_exports_world_2024_usd, india_rca_2024, indicative_eu_import_gain_lr_usd, import_cost_saving_pool_usd, exposure_score_usd, hs_concordance_mapped, excluded_bullion_crude, status, grade
    from opp_negative order by exposure_score_usd desc nulls last`);
  body.innerHTML = `
    <div class="banner info">${esc(NOTE)}</div>
    <div class="kpis" style="margin-bottom:12px">
      ${kpi('HS6 screened', int(k.n), `${int(k.n5)} with India duty cut ≥ 5 pp by final year`)}
      ${kpi('India imports from EU27, 2024', usd(k.eu), `of ${usd(k.tot)} total imports in these HS6 (CY)`)}
      ${kpi('Indicative EU import gain (long run)', usd(k.gain) + est(NOTE), 'not an earnings estimate')}
      ${kpi('Import-cost saving pool', usd(k.pool) + est(NOTE), 'gain for Indian users of EU inputs')}
    </div>
    <div class="grid">
      <section class="card span-12"><h2>Products by exposure${est(NOTE)}<span class="asof">rates: schedule text; trade CY2024</span></h2><div id="k-t"></div>
        <div class="card-note">Rates are India's applied duty (BCD + AIDC + SWS etc., as printed) today vs agreement years 1/5/final, simple average over Indian tariff lines mapped to the HS6 (HS2022→HS2012 where flagged). Exposure score = indicative EU import gain or cost-saving pool (see METHODOLOGY s5); it ranks where Indian domestic producers may face pricing/share pressure and where Indian users gain cheaper inputs. Excluded: bullion/crude (flagged).</div></section>
      ${card('Quantified company downside', progress('Company-level negative exposure', `Needs domestic revenue by product (company_products: ${int(D.rowsOf('company_products'))} rows), import penetration and the s5 upper nest. Ability to withstand competition, margin pressure and earnings downside will appear here per company.`), { cls: 'span-12' })}
    </div>`;
  table(body.querySelector('#k-t'), [
    { k: 'hs6', l: 'HS6', f: (v) => `<a href="#/product/${esc(v)}">${esc(v)}</a>` }, { k: 'description', l: 'Product', cls: 'clip' }, { k: 'sector', l: 'Sector', cls: 'clip' },
    { k: 'mfn', l: 'India duty today', num: true, f: (v) => (isNum(v) ? num(v, 1) + '%' : NA) }, { k: 'y1', l: 'Year 1', num: true, f: (v) => (isNum(v) ? num(v, 1) + '%' : NA) },
    { k: 'y5', l: 'Year 5', num: true, f: (v) => (isNum(v) ? num(v, 1) + '%' : NA) }, { k: 'fin', l: 'Final', num: true, f: (v) => (isNum(v) ? num(v, 1) + '%' : NA) },
    { k: 'duty_cut_final_pp', l: 'Cut (pp)', num: true, f: (v) => num(v, 1) }, { k: 'staging_categories', l: 'Staging', cls: 'small' },
    { k: 'imports_from_eu27_2024_usd', l: 'Imports from EU', num: true, f: (v) => usd(v) }, { k: 'eu_share_of_india_imports', l: 'EU share', num: true, f: (v) => pct(v, 0) },
    { k: 'imports_from_chn_2024_usd', l: 'from China', num: true, f: (v) => usd(v) },
    { k: 'india_rca_2024', l: 'India RCA', num: true, f: (v) => num(v, 2), title: 'India export RCA 2024: >1 suggests a competitive domestic industry' },
    { k: 'indicative_eu_import_gain_lr_usd', l: 'EU import gain', num: true, f: (v) => usd(v) },
    { k: 'exposure_score_usd', l: 'Exposure', num: true, f: (v) => usd(v) },
    { k: 'flags', l: 'Flags', f: (v, r) => [r.any_trq ? 'TRQ' : '', r.n_excluded_lines ? `${r.n_excluded_lines} excl. lines` : '', r.excluded_bullion_crude ? 'excluded' : '', r.hs_concordance_mapped ? 'concordance' : ''].filter(Boolean).join(' · '), csv: false },
  ], rows, { csv: 'negative_exposure_eu_fta', sortBy: 'exposure_score_usd' });
}
