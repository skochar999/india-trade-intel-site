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

// "Model this" shortlist: companies the owner wants a full 5-year model for. Per browser; copied to chat by the owner.
// Every change fires a window event 'shortlist:change' so the header counter and any visible checkbox stay in sync.
const KEY_SL = 'fta.shortlist5y.v1';
export const shortlist = {
  all() { const v = read(KEY_SL, []); return Array.isArray(v) ? v.filter((x) => x && x.isin) : []; },
  has(isin) { return this.all().some((x) => x.isin === isin); },
  set(item, on) {
    const a = this.all().filter((x) => x.isin !== item.isin);
    if (on) a.push({ ...item, added: new Date().toISOString().slice(0, 10) });
    const ok = write(KEY_SL, a);
    try { window.dispatchEvent(new CustomEvent('shortlist:change', { detail: { isin: item.isin, on } })); } catch { /* old browser */ }
    return ok ? on : !on;
  },
  remove(isin) { return this.set({ isin }, false); },
  clear() { write(KEY_SL, []); try { window.dispatchEvent(new CustomEvent('shortlist:change', { detail: {} })); } catch { /* old browser */ } },
};

/** Plain text to paste to Claude. Handles items saved by the top layer and by the Research-desk deal explorer. */
export function shortlistText() {
  const items = shortlist.all();
  const lines = items.map((x, i) => {
    const id = `${x.name || x.isin} (NSE: ${x.nse || 'n/a'}, ISIN ${x.isin})`;
    if (x.why != null || x.effect_cr != null) {
      return `${i + 1}. ${id} — why: ${x.why || 'n/a'}. FY31 trade effect about ₹${x.effect_cr ?? 'n/a'} cr EBITDA (${x.pct_ebitda ?? 'n/a'} of EBITDA, ${x.pct_mcap ?? 'n/a'} of market cap)`
        + `${x.us_deal_cr != null ? `; US tariffs with the deal ₹${x.us_deal_cr} cr` : ''}${x.us_nodeal_cr != null ? ` (if the deal falls through ₹${x.us_nodeal_cr} cr)` : ''}. Confidence: ${x.confidence || 'n/a'}. Source: ${x.from || 'dashboard'}; first-pass estimate (exp-fp-v0.1, most likely scenario).`;
    }
    return `${i + 1}. ${id} — why: ${x.deal} [${x.markets}]${x.subsector ? ` · ${x.subsector}` : ''} · FY31 extra exports ₹${x.exports_cr} cr, EBITDA impact ₹${x.ebitda_cr} cr (${x.pct_ebitda} of TTM EBITDA, ${x.pct_mcap} of mcap) · ${x.verification || 'first-pass'} · first-pass estimate, ${x.scenario}`;
  });
  return `Please build 5-year models for these ${items.length} companies (shortlist from the trade dashboard, ${new Date().toISOString().slice(0, 10)}):\n${lines.join('\n')}`;
}
