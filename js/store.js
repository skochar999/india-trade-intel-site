// Per-browser storage (localStorage). Never research data: only the viewer's own watchlist, notes and UI prefs.
const KEY_WL = 'fta.watchlist.v1';
const KEY_PREF = 'fta.prefs.v1';

function read(k, dflt) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : dflt; } catch { return dflt; } }
function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }

export const watchlist = {
  all() { const v = read(KEY_WL, []); return Array.isArray(v) ? v : []; },
  has(isin) { return this.all().some((w) => w.isin === isin); },
  add(isin, name) { const a = this.all(); if (!a.some((w) => w.isin === isin)) { a.push({ isin, name, added: new Date().toISOString().slice(0, 10), note: '', thesis_status: 'watching' }); write(KEY_WL, a); } },
  remove(isin) { write(KEY_WL, this.all().filter((w) => w.isin !== isin)); },
  toggle(isin, name) { if (this.has(isin)) { this.remove(isin); return false; } this.add(isin, name); return true; },
  update(isin, patch) { write(KEY_WL, this.all().map((w) => (w.isin === isin ? { ...w, ...patch } : w))); },
  replace(list) { return write(KEY_WL, list); },
};
export const prefs = {
  get(k, d) { return read(KEY_PREF, {})[k] ?? d; },
  set(k, v) { const p = read(KEY_PREF, {}); p[k] = v; write(KEY_PREF, p); },
};

/** Star button HTML; wire with wireStars(root). */
export function starBtn(isin, name) {
  const on = watchlist.has(isin);
  return `<button type="button" class="star" data-isin="${String(isin).replace(/"/g, '')}" data-name="${String(name || '').replace(/"/g, '&quot;')}" aria-pressed="${on}" title="${on ? 'Remove from' : 'Add to'} watchlist">${on ? '★' : '☆'}</button>`;
}
export function wireStars(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button.star'); if (!b) return;
    e.stopPropagation();
    const on = watchlist.toggle(b.dataset.isin, b.dataset.name);
    b.setAttribute('aria-pressed', String(on)); b.textContent = on ? '★' : '☆';
    b.title = `${on ? 'Remove from' : 'Add to'} watchlist`;
  });
}

// "Request 5-year model" shortlist (Deal explorer). Per browser; copied to chat by the owner.
const KEY_SL = 'fta.shortlist5y.v1';
export const shortlist = {
  all() { const v = read(KEY_SL, []); return Array.isArray(v) ? v : []; },
  has(isin) { return this.all().some((x) => x.isin === isin); },
  set(item, on) {
    const a = this.all().filter((x) => x.isin !== item.isin);
    if (on) a.push({ ...item, added: new Date().toISOString().slice(0, 10) });
    write(KEY_SL, a); return on;
  },
  clear() { write(KEY_SL, []); },
};
