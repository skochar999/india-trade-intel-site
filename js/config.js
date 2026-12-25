// Pinned third-party code (public, no data). Bump deliberately; see web/README.md "Dependencies".
export const DUCKDB_VERSION = '1.29.0';                 // published 2024-10-07 on npm
export const DUCKDB_ESM = `https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@${DUCKDB_VERSION}/+esm`;
export const MARKED_ESM = 'https://cdn.jsdelivr.net/npm/marked@12.0.2/lib/marked.esm.js'; // 2024-04-19

export const RIVALS = ['CHN', 'VNM', 'BGD', 'IDN', 'THA', 'MEX', 'TUR', 'PAK', 'MYS', 'KHM', 'LKA', 'DEU', 'ITA', 'USA', 'JPN', 'KOR'];
export const IMPORTER_NAMES = {
  ARE: 'UAE', AUS: 'Australia', CAN: 'Canada', CHE: 'Switzerland', EUN: 'EU27 (extra-EU)', GBR: 'United Kingdom',
  IDN: 'Indonesia', JPN: 'Japan', KOR: 'Korea', MEX: 'Mexico', MYS: 'Malaysia', NOR: 'Norway', NZL: 'New Zealand',
  OMN: 'Oman', SGP: 'Singapore', THA: 'Thailand', USA: 'United States', VNM: 'Vietnam',
};
// Opportunity-engine scenario labels (pipelines/opportunity/build_opportunity.py, params.json us_branches)
export const SCENARIO_LABELS = {
  S0: 'S0 status quo: measures in force 11 Dec 2026 (still-to-come effect)',
  S1_B3: 'S1-B3: S0 + scheduled (EU 2027, EU-India FTA from 2027-06-01 (assumed)), US status quo 10%',
  S1_B1: 'S1-B1: S1 + US excess-capacity 301 with India deal (17%)',
  S1_B2: 'S1-B2: S1 + US excess-capacity 301, no deal (25%)',
  S1_PW: 'S1-PW: most likely outcome. Owner weights from 15 Dec 2026: 1.0 B1 (interim US deal, 17%), 0 B2, 0 B3; before that 0.45 / 0.35 / 0.20',
};
