// Shared helpers for views: country names, HS descriptions, provenance captions.
import * as D from '../data.js';
import { esc } from '../ui.js';
import { IMPORTER_NAMES } from '../config.js';

let names = null;
export async function loadNames() {
  if (names) return names;
  names = { EUN: 'EU27 (extra-EU)', MFN: 'MFN (all origins)', ERGA_OMNES: 'All origins', OTH: 'Other', S19: 'Other Asia nes (Taiwan area)', ...IMPORTER_NAMES };
  if (D.has('trade_countries')) for (const r of await D.q('select iso3, name from trade_countries')) if (!names[r.iso3]) names[r.iso3] = r.name;
  return names;
}
export const cname = (iso) => (names && names[iso]) || iso || '';
export const cnameHtml = (iso) => `<span title="${esc(iso)}">${esc(cname(iso))}</span>`;

const hsCache = new Map();
export async function hsDesc(codes) {
  const need = codes.filter((c) => c && !hsCache.has(c));
  if (need.length) for (const r of await D.q(`select hs_code, description from hs_codes where hs_code in (${D.litList(need)})`)) hsCache.set(r.hs_code, r.description);
  return (c) => hsCache.get(c) ?? null;
}

export const SRC = {
  baci: 'BACI HS12 V202601 (CEPII; mirror-reconciled), calendar years, USD; grade C, basis derived. EUN = extra-EU27 imports.',
  tariffLine: 'Tariff lines: UK DBT tariff, EU TARIC (1 Dec 2026), USITC HTS 2026 Rev 24 (grade A); WITS TRAINS 2021 (2018 Mexico) for other markets; AVEs of specific duties are estimates (grade D).',
  relDuty: 'tariffs.relative_duty: India vs top-5 rivals (2024 value) simple-average applicable AVE per importer × HS6; rivals weighted by 2022–24 imports; gap = India − rivals (pp; negative = India pays less).',
  monthly: 'Eurostat Comext (EUN extra-EU, CIF) and HMRC OTS (GBR), monthly, HS2022 at HS6; latest months provisional; grade A, basis reported.',
  hsrev: 'Trade data are HS2012; tariff schedules are HS2022 (UK/EU/US) or HS2017 (WITS). Codes are linked through the tariff workstream concordance (hs12 column), never by assuming identical digits.',
};

export function importerOptions(sel, list) {
  return list.map((i) => `<option value="${esc(i)}"${i === sel ? ' selected' : ''}>${esc(cname(i))} (${esc(i)})</option>`).join('');
}

// ---------------------------------------------------------------- markdown (trusted internal docs; raw HTML still escaped)
let markedP = null;
export async function renderMarkdown(target, md, { toc } = {}) {
  const { MARKED_ESM } = await import('../config.js');
  const { safeUrl } = await import('../ui.js');
  markedP = markedP || import(MARKED_ESM).then((mod) => {
    const m = mod.marked;
    m.use({ gfm: true, renderer: {
      html(h) { return esc(typeof h === 'string' ? h : h?.text || ''); },
      link(href, title, text) { const u = safeUrl(typeof href === 'string' ? href : href?.href); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer nofollow">${text}</a>` : `${text}`; },
      image(href, title, text) { return esc(text || ''); },
    } });
    return m;
  });
  const marked = await markedP;
  target.innerHTML = marked.parse(md || '');
  const hs = [...target.querySelectorAll('h1, h2, h3')];
  hs.forEach((h, i) => { h.id = `md-${i}-${h.textContent.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`; });
  if (toc) toc.innerHTML = hs.filter((h) => h.tagName !== 'H1').map((h) => `<a class="${h.tagName === 'H3' ? 'l3' : ''}" href="#" data-id="${h.id}">${esc(h.textContent)}</a>`).join('');
  if (toc) toc.addEventListener('click', (e) => { const a = e.target.closest('a[data-id]'); if (!a) return; e.preventDefault(); document.getElementById(a.dataset.id)?.scrollIntoView({ behavior: 'smooth' }); });
}
