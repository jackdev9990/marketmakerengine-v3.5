/* QUICK SYMBOL - the reference's Change Symbol box (TC2000 grammar, owner 2026-10-02: "I click
 * like any character on my keyboard, and I type maybe for example BTC... it pops up like the
 * stocks").
 *
 * Any printable character typed while the chart is standard opens this dialog centred, seeded
 * with that character. The box is one plate: the title, the Esc hint, the input, and the live
 * rows - ticker in the market blue, the name beside it, the venue dim on the right. Enter takes
 * the highlighted row, the arrows move, Esc backs out. No window chrome, no drag, no memory: a
 * question asked and answered.
 *
 * The rows come straight from the catalogue the picker serves, filtered to the same supported
 * allow-list, so what searches here is what opens everywhere else.
 */
import { SUPPORTED } from './instrument-picker.js';
import { PALETTE } from './draw.js';

let root = null;

const CSS = `
.qs-root { position: fixed; inset: 0; z-index: 9000; display: flex; align-items: flex-start;
  justify-content: center; background: color-mix(in srgb, var(--bg, #000) 55%, transparent); }
.qs-box { margin-top: 18vh; width: min(620px, 92vw); background: var(--panel, #111);
  border: 1px solid var(--line, #333); border-radius: var(--r, 0);
  box-shadow: 0 18px 50px rgb(0 0 0 / 55%); font-family: var(--ui, system-ui); }
.qs-title { padding: 9px 14px 7px; font-size: 13px; font-weight: var(--w-semi, 600);
  color: var(--ink, #eee); border-bottom: 1px solid var(--line, #333); }
.qs-hint { padding: 4px 14px 0; font-size: 10.5px; color: var(--sell, #ef4444); }
.qs-input { display: block; width: calc(100% - 28px); margin: 8px 14px 10px;
  padding: 7px 10px; font: 500 15px var(--ui, system-ui); color: var(--ink, #eee);
  background: var(--bg, #000); border: 1px solid var(--line-2, #3a3a3a);
  border-radius: var(--r, 0); outline: none; }
.qs-input:focus { border-color: var(--sel, #4682b4); }
.qs-rows { max-height: 46vh; overflow-y: auto; border-top: 1px solid var(--line, #333);
  overscroll-behavior: contain; }
.qs-row { display: flex; align-items: baseline; gap: 10px; padding: 6px 14px; cursor: pointer; }
.qs-row.on { background: var(--sel, #4682b4); }
.qs-sym { min-width: 64px; font: var(--w-semi, 600) 13px var(--mono, ui-monospace);
  color: var(--buy, #22c55e); }
.qs-row.on .qs-sym { color: var(--panel-ink, #fff); }
.qs-name { flex: 1; font-size: 12.5px; color: var(--ink, #eee); white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; }
.qs-row.on .qs-name { color: var(--panel-ink, #fff); }
.qs-venue { font-size: 10.5px; color: var(--ink-faint, #888); white-space: nowrap; }
.qs-row.on .qs-venue { color: var(--panel-ink, #fff); }
.qs-empty { padding: 14px; font-size: 12.5px; color: var(--ink-dim, #999); }
`;

const venueLabel = (id) => (id === 'binance-um' || id === 'binance-cm' ? 'Binance'
  : id === 'binance-spot' ? 'Binance Spot'
    : id === 'bybit-spot' ? 'Bybit Spot'
      : id === 'hyperliquid' ? 'Hyperliquid'
        : id ? id[0].toUpperCase() + id.slice(1) : '');

/**
 * Open the Change Symbol box.
 * @param {object} opts { pairs, seed, onPick(row), onCancel? }
 */
export function openQuickSymbol(opts) {
  closeQuickSymbol();
  const pairs = (opts.pairs || []).filter((p) => SUPPORTED.has(p.base));
  let query = String(opts.seed || '');
  let rows = [];
  let sel = 0;

  const style = document.createElement('style');
  style.id = 'qs-style';
  style.textContent = CSS;
  document.head.appendChild(style);

  root = document.createElement('div');
  root.className = 'qs-root';
  root.innerHTML = `
    <div class="qs-box" role="dialog" aria-label="Change symbol">
      <div class="qs-title">Change symbol</div>
      <div class="qs-hint">Esc to Cancel</div>
      <input class="qs-input" type="text" spellcheck="false" autocomplete="off">
      <div class="qs-rows"></div>
    </div>`;
  document.body.appendChild(root);

  const input = root.querySelector('.qs-input');
  const listEl = root.querySelector('.qs-rows');
  input.value = query;

  const close = (picked) => {
    if (!root) return;
    root.remove();
    root = null;
    document.getElementById('qs-style')?.remove();
    if (!picked && opts.onCancel) opts.onCancel();
  };

  const filter = () => {
    const needle = query.trim().toLowerCase();
    rows = [];
    for (const p of pairs) {
      for (const v of p.venues || []) {
        const matches = !needle
          || `${p.base} ${p.quote || ''} ${v.symbol} ${v.venueId} ${p.name || ''}`.toLowerCase().includes(needle);
        if (matches) rows.push({ pair: p, v });
      }
    }
    /* PREFIX FIRST, HOME VENUE NEXT: typing BTC wants BTCUSD on the venue you are on before
       every cross-quote the catalogue carries - the reference orders its rows by how directly
       they answer what was typed, not alphabetically across the whole book. */
    const curVenue = opts.current && opts.current.venue;
    const rank = (r) => {
      const sym = (r.v.symbol || '').toLowerCase();
      const n = query.trim().toLowerCase();
      return (sym.startsWith(n) ? 0 : 1) * 2 + (r.v.venueId === curVenue ? 0 : 1);
    };
    rows.sort((a, b) => rank(a) - rank(b) || (a.v.symbol + a.v.venueId).localeCompare(b.v.symbol + b.v.venueId));
    sel = Math.min(sel, Math.max(0, rows.length - 1));
  };

  const paint = () => {
    filter();
    listEl.innerHTML = '';
    if (!rows.length) {
      listEl.innerHTML = '<div class="qs-empty">No instrument matches.</div>';
      return;
    }
    rows.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'qs-row' + (i === sel ? ' on' : '');
      const sym = document.createElement('span');
      sym.className = 'qs-sym';
      sym.textContent = r.v.display || r.v.symbol;
      const name = document.createElement('span');
      name.className = 'qs-name';
      name.textContent = r.pair.name || r.pair.base + (r.pair.quote ? ' / ' + r.pair.quote : '');
      const venue = document.createElement('span');
      venue.className = 'qs-venue';
      venue.textContent = `(${venueLabel(r.v.venueId)})`;
      row.append(sym, name, venue);
      row.addEventListener('click', () => take(i));
      row.addEventListener('mousemove', () => { if (sel !== i) { sel = i; paintHighlight(); } });
      listEl.appendChild(row);
    });
  };

  const paintHighlight = () => {
    listEl.querySelectorAll('.qs-row').forEach((n, i) => n.classList.toggle('on', i === sel));
    const on = listEl.querySelectorAll('.qs-row')[sel];
    if (on) on.scrollIntoView({ block: 'nearest' });
  };

  const take = (i) => {
    const r = rows[i];
    if (!r) return;
    const row = { venue: r.v.venueId, symbol: r.v.symbol, market: r.v.market, pair: r.pair };
    close(true);
    if (opts.onPick) opts.onPick(row);
  };

  input.addEventListener('input', () => { query = input.value; sel = 0; paint(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(false); }
    else if (e.key === 'Enter') { e.preventDefault(); take(sel); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(rows.length - 1, sel + 1); paintHighlight(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); paintHighlight(); }
    e.stopPropagation();
  });
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(false); });

  paint();
  setTimeout(() => input.focus(), 0);
}

/** Is the keyboard free for a type-to-search? Not while a field, a window or a menu holds it. */
export function keyboardFreeForSearch() {
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return false;
  /* existence is not the test - the rail's flyouts and menus are BUILT once and live in the DOM
     hidden; only a VISIBLE overlay holds the keyboard. */
  for (const el of document.querySelectorAll('.qs-root, .ip-root, .ahub-back, .win, .ctxmenu, .rail-menu')) {
    if (el.getClientRects().length > 0) return false;
  }
  return true;
}

/** Who is on the plate, for the summary row. */
export const quickSymbolGround = () => PALETTE.panel;
export function closeQuickSymbol() {
  root?.querySelector('.qs-input')?.blur();
  root?.remove();
  root = null;
  document.getElementById('qs-style')?.remove();
}
