// Research desk: index of the detailed views (unchanged in substance), with plain names and one-line descriptions.
import { esc } from '../ui.js';
import { VIEWS } from '../app.js';

export async function render(host) {
  const groups = [];
  for (const v of VIEWS.filter((x) => x.desk)) {
    let g = groups.find((x) => x.name === v.desk);
    if (!g) { g = { name: v.desk, items: [] }; groups.push(g); }
    g.items.push(v);
  }
  host.innerHTML = `<div class="page">
    <h1 class="title">Research desk</h1>
    <p class="lede">The full detail behind the simple pages: every table, filter, grade and source. Technical labels (scenario codes, grades, duty gaps in percentage points) are used here.</p>
    ${groups.map((g) => `<section class="block"><h2>${esc(g.name)}</h2><ul class="desk-list">${g.items.map((v) => `<li><a href="#/${esc(v.id)}">${esc(v.label)}</a><span>${esc(v.desc || '')}</span></li>`).join('')}
      ${g.name === 'Companies' ? '<li><a href="#/company">Company research page</a><span>Every fact we hold on one company, with sources. Open it from search or any company link.</span></li>' : ''}</ul></section>`).join('')}
  </div>`;
}
