// UI toolkit: escaping, formatters, badges, research-in-progress states, sortable/filterable tables, SVG charts.

// ---------------------------------------------------------------- basics
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function el(tag, attrs = {}, html = '') {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  if (html) e.innerHTML = html;
  return e;
}
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Missing values: never rendered as 0.
export const NA = '<span class="na" title="unavailable: no data (not zero)">–</span>';
export const NA_LONG = '<span class="na">unavailable</span>';

/** Only http(s) links; everything else is shown as text. */
export function safeUrl(u) { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } }
export function link(u, text) {
  const s = safeUrl(u);
  if (!s) return u ? esc(u) : NA;
  let host = text; if (!host) { try { host = new URL(s).hostname.replace(/^www\./, ''); } catch { host = s; } }
  return `<a href="${esc(s)}" target="_blank" rel="noopener noreferrer nofollow">${esc(host)}</a>`;
}
export function linkify(text) {
  return esc(text).replace(/https?:\/\/[^\s<>"')\]]+/g, (m) => { const s = safeUrl(m.replace(/&amp;/g, '&')); return s ? `<a href="${esc(s)}" target="_blank" rel="noopener noreferrer nofollow">${m}</a>` : m; });
}

// ---------------------------------------------------------------- number formats
const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
/** USD, auto-scaled (bn / m / k). Global trade convention. */
export function usd(v, d = 1) {
  if (!isNum(v)) return NA;
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e9) return `${s}$${nf(d).format(a / 1e9)}bn`;
  if (a >= 1e6) return `${s}$${nf(d).format(a / 1e6)}m`;
  if (a >= 1e3) return `${s}$${nf(0).format(a / 1e3)}k`;
  return `${s}$${nf(0).format(a)}`;
}
export const usdm = (v, d = 1) => (isNum(v) ? `$${nf(d).format(v / 1e6)}m` : NA);
/** INR crore (company figures). */
export const cr = (v) => (isNum(v) ? `₹${inr.format(v)} cr` : NA);
export const crN = (v) => (isNum(v) ? inr.format(v) : NA);
/** fraction -> % */
export const pct = (v, d = 1) => (isNum(v) ? `${nf(d).format(v * 100)}%` : NA);
/** value already in percent units -> % */
export const pctRaw = (v, d = 1) => (isNum(v) ? `${nf(d).format(v)}%` : NA);
/** percentage points (value in pp) with sign */
export const pp = (v, d = 1) => { if (!isNum(v)) return NA; const r = +v.toFixed(d); return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${nf(d).format(Math.abs(r))} pp`; };
/** percent change (fraction) with sign */
export const chg = (v, d = 1) => { if (!isNum(v)) return NA; const r = +(v * 100).toFixed(d); return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${nf(d).format(Math.abs(r))}%`; };
export const num = (v, d = 0) => (isNum(v) ? nf(d).format(v) : NA);
export const int = (v) => (isNum(v) ? nf(0).format(v) : NA);
export const txt = (v) => (v == null || v === '' ? NA : esc(v));
export const date = (v) => (v ? esc(String(v).slice(0, 10)) : NA);
export const est = (why = 'estimate') => `<span class="est" title="${esc(why)}">est.</span>`;

// ---------------------------------------------------------------- badges
const GRADE_TITLE = { A: 'A: legal / customs / audited / statutory', B: 'B: management / concall / rating report', C: 'C: industry research / commercial DB / reputable news', D: 'D: inference / indirect estimate', E: 'E: speculation / unverified' };
export function grade(g) {
  if (!g) return '<span class="grade gX" title="grade not recorded">?</span>';
  const k = String(g).trim().charAt(0).toUpperCase();
  return `<span class="grade g${GRADE_TITLE[k] ? k : 'X'}" title="${esc(GRADE_TITLE[k] ? GRADE_TITLE[k] + (String(g).length > 1 ? ' — ' + g : '') : g)}">${esc(k)}</span>`;
}
export function basis(b) {
  if (!b) return NA;
  const k = String(b).split(/[\s(]/)[0].toLowerCase();
  return `<span class="chip b-${esc(k)}" title="basis: ${esc(b)}">${esc(k)}</span>`;
}
export function status(s) {
  if (!s) return NA;
  const k = String(s).toLowerCase().split(/[;( ]/)[0];
  return `<span class="chip st-${esc(k)}" title="${esc(s)}">${esc(String(s).replace(/_/g, ' '))}</span>`;
}

/** "research in progress" state; no fake numbers. */
export function progress(title, what, extra = '') {
  return `<div class="progress"><strong>${esc(title)}</strong> — research in progress.${what ? `<div class="what">${what}</div>` : ''}${extra}</div>`;
}
export function card(title, body, { asOf, note, cls = 'span-12', id } = {}) {
  return `<section class="card ${cls}"${id ? ` id="${esc(id)}"` : ''}><h2>${title}${asOf ? `<span class="asof">${esc(asOf)}</span>` : ''}</h2>${body}${note ? `<div class="card-note">${note}</div>` : ''}</section>`;
}
export function kpi(label, value, sub = '') {
  return `<div class="kpi"><div class="l">${esc(label)}</div><div class="v">${value}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
}
export function errorBox(e) { return `<div class="err-box">${esc(e?.message || e)}</div>`; }
export const spinner = (msg = 'Loading…') => `<div class="spinner" role="status">${esc(msg)}</div>`;

// ---------------------------------------------------------------- CSV
function csvCell(v) {
  if (v == null) return '';
  if (typeof v === 'object') v = JSON.stringify(v);
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function downloadCSV(name, rows, cols) {
  cols = cols || (rows[0] ? Object.keys(rows[0]) : []);
  const lines = [cols.map((c) => csvCell(c.label ? c.label : c)).join(',')];
  for (const r of rows) lines.push(cols.map((c) => csvCell(r[c.k ?? c])).join(','));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = el('a', { href: URL.createObjectURL(blob), download: name.endsWith('.csv') ? name : `${name}.csv` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------------------------------------------------------------- table
/**
 * cols: [{k, l (label), f (row-aware formatter: (v,row)=>html), num, cls, title, sort:(row)=>value, csv:false}]
 * opts: {rows, csv: 'name', filter: true, pageSize, onRow: (row, tr)=>void, rowClass, empty, sortBy, desc, short, foot}
 */
export function table(container, cols, rows, opts = {}) {
  const st = { sortBy: opts.sortBy ?? null, desc: opts.desc ?? true, filter: '', shown: opts.pageSize ?? 200 };
  const wrap = el('div', { class: 'tbl-wrap' });
  const tools = el('div', { class: 'tbl-tools' });
  const count = el('span', { class: 'count' });
  tools.append(count);
  let fi = null;
  if (opts.filter !== false) {
    fi = el('input', { type: 'search', placeholder: 'Filter rows…', 'aria-label': 'Filter rows' });
    fi.addEventListener('input', () => { st.filter = fi.value.trim().toLowerCase(); st.shown = opts.pageSize ?? 200; render(); });
    tools.append(fi);
  }
  if (opts.csv) {
    const b = el('button', { class: 'btn', type: 'button', title: 'Download the filtered rows as CSV (raw values)' }, 'CSV');
    b.addEventListener('click', () => downloadCSV(opts.csv, view(), cols.filter((c) => c.csv !== false).map((c) => ({ k: c.k, label: c.k }))));
    tools.append(b);
  }
  if (opts.tools) tools.append(...[].concat(opts.tools));
  const scroll = el('div', { class: 'tbl-scroll' + (opts.short ? ' short' : '') });
  const t = el('table', { class: 't' });
  const thead = el('thead'); const tbody = el('tbody');
  t.append(thead, tbody); scroll.append(t);
  const foot = el('div', { class: 'tbl-foot' });
  wrap.append(tools, scroll, foot);
  const hasNA = { v: false };

  const sortVal = (c, r) => (c.sort ? c.sort(r) : r[c.k]);
  const index = rows.map((r) => cols.map((c) => { const v = r[c.k]; return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); }).join('\u0001').toLowerCase());
  function view() {
    let idx = rows.map((_, i) => i);
    if (st.filter) {
      const terms = st.filter.split(/\s+/);
      idx = idx.filter((i) => terms.every((tm) => index[i].includes(tm)));
    }
    if (st.sortBy != null) {
      const c = cols.find((x) => x.k === st.sortBy);
      if (c) {
        idx.sort((a, b) => {
          const va = sortVal(c, rows[a]), vb = sortVal(c, rows[b]);
          const na = va == null || va === '' || (typeof va === 'number' && !Number.isFinite(va));
          const nb = vb == null || vb === '' || (typeof vb === 'number' && !Number.isFinite(vb));
          if (na && nb) return 0; if (na) return 1; if (nb) return -1;   // missing always last
          const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true });
          return st.desc ? -r : r;
        });
      }
    }
    return idx.map((i) => rows[i]);
  }
  function header() {
    thead.innerHTML = '<tr>' + cols.map((c) => {
      const active = st.sortBy === c.k;
      const aria = active ? (st.desc ? 'descending' : 'ascending') : 'none';
      return `<th class="${c.num ? 'num' : ''}" aria-sort="${aria}"${c.title ? ` title="${esc(c.title)}"` : ''}>${c.nosort ? esc(c.l) : `<button type="button" data-k="${esc(c.k)}">${esc(c.l)}<span class="arrow">${active ? (st.desc ? '▼' : '▲') : ''}</span></button>`}</th>`;
    }).join('') + '</tr>';
  }
  thead.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const k = b.dataset.k;
    if (st.sortBy === k) st.desc = !st.desc; else { st.sortBy = k; st.desc = !!cols.find((c) => c.k === k)?.num; }
    render();
  });
  function render() {
    header();
    const v = view();
    const shown = v.slice(0, st.shown);
    hasNA.v = false;
    const html = shown.map((r, i) => {
      const cls = [opts.onRow ? 'click' : '', opts.rowClass ? opts.rowClass(r) : ''].filter(Boolean).join(' ');
      return `<tr data-i="${i}"${cls ? ` class="${cls}"` : ''}${opts.onRow ? ' tabindex="0"' : ''}>` + cols.map((c) => {
        const val = r[c.k];
        let out = c.f ? c.f(val, r) : (val == null || val === '' ? NA : esc(typeof val === 'object' ? JSON.stringify(val) : val));
        if (out === NA) hasNA.v = true;
        return `<td class="${[c.num ? 'num' : '', c.cls || ''].join(' ').trim()}">${out}</td>`;
      }).join('') + '</tr>';
    }).join('');
    tbody.innerHTML = html || `<tr><td colspan="${cols.length}" class="muted">${opts.empty || 'No rows.'}</td></tr>`;
    count.textContent = `${v.length.toLocaleString()} of ${rows.length.toLocaleString()} rows`;
    foot.innerHTML = '';
    if (v.length > shown.length) {
      const more = el('button', { class: 'btn', type: 'button' }, `Show ${Math.min(500, v.length - shown.length).toLocaleString()} more`);
      more.addEventListener('click', () => { st.shown += 500; render(); });
      foot.append(more);
    }
    if (hasNA.v || rows.length === 0) foot.append(el('span', {}, '– = unavailable (missing, not zero)'));
    if (opts.foot) foot.append(el('span', {}, opts.foot));
    if (opts.onRow) {
      for (const tr of tbody.querySelectorAll('tr[data-i]')) {
        const r = shown[+tr.dataset.i];
        const go = (e) => { if (e.target.closest('a,button,input')) return; opts.onRow(r, tr); };
        tr.addEventListener('click', go);
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(e); });
      }
    }
  }
  render();
  container.innerHTML = '';
  container.append(wrap);
  return { rerender: render, setRows(nr) { rows = nr; index.length = 0; index.push(...rows.map((r) => cols.map((c) => String(r[c.k] ?? '')).join('\u0001').toLowerCase())); render(); } };
}

// ---------------------------------------------------------------- tooltip
const tip = () => document.getElementById('tooltip');
export function showTip(html, x, y) {
  const t = tip(); if (!t) return;
  t.innerHTML = html; t.hidden = false;
  const w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = `${Math.min(window.innerWidth - w - 8, x + 12)}px`;
  t.style.top = `${Math.max(8, y - h - 10)}px`;
}
export function hideTip() { const t = tip(); if (t) t.hidden = true; }

// ---------------------------------------------------------------- charts
function niceTicks(min, max, n = 4) {
  if (!(max > min)) { max = min + 1; }
  const span = max - min, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || mag * 10;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}
/**
 * Line chart (one y-axis). series: [{name, color (css var), points:[{x, y, note}] , dash}]
 * opts: {yFmt, xFmt, height, yMin0, caption, xLabels}
 * Lines are direct-labelled at their right end; a legend appears for >= 2 series.
 */
export function lineChart(series, opts = {}) {
  // narrow screens get a narrower viewBox so 10px labels stay ~10px instead of being scaled down
  const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
  const W = narrow ? Math.max(300, window.innerWidth - 56) : 640, H = narrow ? Math.round((opts.height || 220) * 0.9) : (opts.height || 220);
  const m = { l: 44, r: narrow ? 64 : 92, t: 10, b: 24 };
  const pts = series.flatMap((s) => s.points.filter((p) => isNum(p.y)));
  if (!pts.length) return `<div class="muted small">No data points available.</div>`;
  const xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort((a, b) => a - b);
  const xmin = xs[0], xmax = xs[xs.length - 1] === xs[0] ? xs[0] + 1 : xs[xs.length - 1];
  let ymin = Math.min(...pts.map((p) => p.y)), ymax = Math.max(...pts.map((p) => p.y));
  if (opts.yMin0 !== false) ymin = Math.min(0, ymin);
  if (ymax === ymin) ymax = ymin + (Math.abs(ymin) || 1);
  const ticks = niceTicks(ymin, ymax, 4);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const X = (x) => m.l + ((x - xmin) / (xmax - xmin)) * (W - m.l - m.r);
  const Y = (y) => H - m.b - ((y - y0) / (y1 - y0)) * (H - m.t - m.b);
  const yFmt = opts.yFmt || ((v) => String(v));
  const xFmt = opts.xFmt || ((v) => String(v));
  let g = '';
  for (const t of ticks) g += `<line class="gridl" x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}"/><text class="lbl" x="${m.l - 6}" y="${Y(t) + 3}" text-anchor="end">${esc(stripTags(yFmt(t)))}</text>`;
  // thin x labels to the space available (~40 user units per label); keep the last only if it does not collide
  const maxL = Math.max(2, Math.floor((W - m.l - m.r) / (opts.xLabelWidth || 40)));
  const step = Math.ceil(xs.length / maxL);
  const xt = xs.filter((_, i) => i % step === 0 || (i === xs.length - 1 && (xs.length - 1) % step >= step / 2));
  for (const x of xt) g += `<text class="lbl" x="${X(x)}" y="${H - 6}" text-anchor="middle">${esc(xFmt(x))}</text>`;
  g += `<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" stroke="var(--border-strong)"/>`;
  let lines = '', labels = [];
  for (const s of series) {
    const p = s.points.filter((q) => isNum(q.y)).sort((a, b) => a.x - b.x);
    if (!p.length) continue;
    // break the line where a year is missing (no interpolation across gaps > 1 step when opts.gaps)
    const d = p.map((q, i) => `${i ? 'L' : 'M'}${X(q.x).toFixed(1)},${Y(q.y).toFixed(1)}`).join('');
    lines += `<path class="ln" d="${d}" stroke="${s.color}"${s.dash ? ' stroke-dasharray="5 4"' : ''}/>`;
    for (const q of p) lines += `<circle class="pt" cx="${X(q.x).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="${p.length > 16 ? 2.5 : 4}" fill="${s.color}"/>`;
    const last = p[p.length - 1];
    labels.push({ y: Y(last.y), x: X(last.x), text: series.length > 1 ? `${s.name}: ${stripTags(yFmt(last.y))}` : stripTags(yFmt(last.y)) });
  }
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 12) labels[i].y = labels[i - 1].y + 12;
  for (const l of labels) lines += `<text class="dlabel" x="${l.x + 6}" y="${l.y + 4}">${esc(l.text.length > 22 ? l.text.slice(0, 21) + '…' : l.text)}</text>`;
  const id = 'c' + Math.random().toString(36).slice(2, 8);
  const legend = series.length >= 2 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  queueMicrotask(() => wireLineHover(id, series, xs, X, Y, xFmt, yFmt, m, H));
  return `<div class="chart" id="${id}">${legend}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || series.map((s) => s.name).join(', '))}">${g}${lines}<line class="xh" y1="${m.t}" y2="${H - m.b}" x1="0" x2="0" visibility="hidden"/><rect class="hit" x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent"/></svg>${opts.caption ? `<div class="chart-cap">${opts.caption}</div>` : ''}</div>`;
}
function stripTags(s) { return String(s).replace(/<[^>]+>/g, ''); }
function wireLineHover(id, series, xs, X, Y, xFmt, yFmt, m, H) {
  const root = document.getElementById(id); if (!root) return;
  const svg = root.querySelector('svg'), hit = root.querySelector('.hit'), xh = root.querySelector('.xh');
  const move = (e) => {
    const r = svg.getBoundingClientRect(); const vbW = svg.viewBox.baseVal.width;
    const px = ((e.clientX - r.left) / r.width) * vbW;
    let best = xs[0]; for (const x of xs) if (Math.abs(X(x) - px) < Math.abs(X(best) - px)) best = x;
    xh.setAttribute('x1', X(best)); xh.setAttribute('x2', X(best)); xh.setAttribute('visibility', 'visible');
    const rowsH = series.map((s) => { const p = s.points.find((q) => q.x === best); return `<div><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${s.color};margin-right:4px"></i>${esc(s.name)}: <b>${p && isNum(p.y) ? stripTags(yFmt(p.y)) : 'unavailable'}</b>${p?.note ? ` <span class="faint">${esc(p.note)}</span>` : ''}</div>`; }).join('');
    showTip(`<div><b>${esc(xFmt(best))}</b></div>${rowsH}`, e.clientX, e.clientY);
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerleave', () => { hideTip(); xh.setAttribute('visibility', 'hidden'); });
}

/** Horizontal bars (magnitude). items: [{label, value, hl, title}] */
export function barList(items, { fmt = (v) => String(v), max, caption } = {}) {
  const vals = items.map((i) => i.value).filter(isNum);
  if (!vals.length) return '<div class="muted small">No data available.</div>';
  const mx = max ?? Math.max(...vals);
  return `<div class="bars">${items.map((i) => `<div class="bar-row${i.hl ? ' hl' : ''}" title="${esc(i.title || `${i.label}: ${stripTags(fmt(i.value))}`)}"><span class="name">${i.href ? `<a href="${esc(i.href)}">${esc(i.label)}</a>` : esc(i.label)}</span><span class="track">${isNum(i.value) ? `<span class="fill" style="width:${Math.max(0.5, (Math.max(0, i.value) / (mx || 1)) * 100).toFixed(1)}%"></span>` : ''}</span><span class="num">${isNum(i.value) ? fmt(i.value) : NA}</span></div>`).join('')}</div>${caption ? `<div class="chart-cap">${caption}</div>` : ''}`;
}

/** Diverging colour for a value in pp (negative = India advantage = blue). */
export function divergingBg(v, lim = 5) {
  if (!isNum(v)) return 'transparent';
  const t = Math.max(-1, Math.min(1, v / lim));
  const pole = t < 0 ? 'var(--div-neg)' : 'var(--div-pos)';
  const a = Math.round(Math.abs(t) * 70);
  return `color-mix(in srgb, ${pole} ${a}%, var(--div-mid))`;
}

// ---------------------------------------------------------------- misc
export function tabs(container, items, onSelect, selected) {
  const bar = el('div', { class: 'tabs', role: 'tablist' });
  for (const it of items) {
    const b = el('button', { type: 'button', role: 'tab', 'aria-selected': String(it.id === selected), 'data-id': it.id }, esc(it.label));
    b.addEventListener('click', () => { for (const x of bar.children) x.setAttribute('aria-selected', String(x === b)); onSelect(it.id); });
    bar.append(b);
  }
  container.append(bar);
  return bar;
}
export function qs() { const h = location.hash; const i = h.indexOf('?'); return new URLSearchParams(i >= 0 ? h.slice(i + 1) : ''); }
export function setQS(params) {
  const h = location.hash.split('?')[0];
  const p = qs(); for (const [k, v] of Object.entries(params)) { if (v == null || v === '') p.delete(k); else p.set(k, v); }
  const s = p.toString();
  history.replaceState(null, '', `${h}${s ? '?' + s : ''}`);
}
export function daysSince(d) { if (!d) return null; const t = Date.parse(String(d).slice(0, 10)); return Number.isFinite(t) ? Math.floor((Date.now() - t) / 864e5) : null; }
