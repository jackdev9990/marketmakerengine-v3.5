/* Select Instrument.
 *
 * Laid out like the reference: search and a venue list down the left, asset-class tabs across the
 * top, and the instruments in columns by quote type, grouped by sector.
 *
 * CURATED, not exhaustive. The catalogue has discovered thousands of symbols, but a picker that
 * lists everything a venue has ever traded is a worse tool than one that lists what this project
 * actually carries data for: you scroll past nine hundred things you cannot chart to reach the
 * three you can. The allow-list below is the current scope - BTC and the spot pairs - and the
 * search box still reaches everything else, so nothing is lost, only kept out of the way.
 */

import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';

const WIN_ID = 'symbols';
const FAV_KEY = 'orderflow.favourites.v1';

/* Venues in the reference's order. `have` marks the ones this project ingests today; the rest are
 * listed because they exist on the reference and their absence would otherwise read as a bug
 * rather than as work not done yet. */
export const VENUES = [
  { id: 'bybit', label: 'Bybit', have: true },
  { id: 'bybit-spot', label: 'Bybit Spot' },
  { id: 'hyperliquid', label: 'Hyperliquid' },
  { id: 'bitget-futures', label: 'Bitget Futures' },
  { id: 'bitget-spot', label: 'Bitget Spot' },
  { id: 'binance-um', label: 'Binance USDT-M', have: true },
  { id: 'binance-cm', label: 'Binance COIN-M' },
  { id: 'binance-spot', label: 'Binance Spot', have: true },
  { id: 'coinbase', label: 'Coinbase Spot' },
  { id: 'okx-futures', label: 'OKX Futures' },
  { id: 'okx-spot', label: 'OKX Spot' },
  { id: 'bitmex', label: 'BitMEX' },
];

const CLASSES = ['Crypto', 'Futures', 'Stocks', 'ETFs'];
const COLUMNS = ['Inverse USD', 'Linear USDT', 'Linear USDC', 'Inverse Futures'];

/** Which column an instrument belongs in, from how it is quoted. */
function columnOf(v) {
  if (/USD_PERP$|USD$/.test(v.symbol) && v.market !== 'spot') return 'Inverse USD';
  if (/USDT$/.test(v.symbol)) return 'Linear USDT';
  if (/USDC$/.test(v.symbol)) return 'Linear USDC';
  if (/\d{2}[A-Z]{3}\d{2}$/.test(v.symbol)) return 'Inverse Futures';
  return 'Linear USDT';
}

/* Current scope. Everything else is reachable through the search box rather than the columns. */
const IN_SCOPE = (base) => base === 'BTC';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function favourites() {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}

function toggleFav(key) {
  const favs = favourites();
  if (favs.has(key)) favs.delete(key);
  else favs.add(key);
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...favs]));
  } catch {
    /* favourites are a convenience, not worth interrupting anyone over */
  }
}

/**
 * @param {Array} pairs    the discovered catalogue: [{ id, base, quote, venues: [...] }]
 * @param {object} current { venue, symbol }
 * @param {object} handlers { onPick, onFetch }
 */
export function openInstrumentPicker(pairs, current, handlers) {
  let venueId = (current && current.venue) || 'bybit';
  let cls = 'Crypto';
  let query = '';
  let favOnly = false;

  const paint = () => {
    const favs = favourites();
    const root = el('div', 'ip-root');

    /* ---------------- left: search + venues ---------------- */
    const side = el('div', 'ip-side');
    const search = el('input', 'search ip-search');
    search.placeholder = 'Search…';
    search.value = query;
    search.addEventListener('input', () => {
      query = search.value;
      repaintList();
    });
    side.appendChild(search);

    const vlist = el('div', 'ip-venues');
    /* A designed star with a word beside it, not a lone text glyph. A bare '★' as a full-width
       row is exactly the kind of furniture that reads as generated. */
    const star = el('button', 'ip-venue ip-fav' + (favOnly ? ' on' : ''));
    star.appendChild(lucide('star', 13));
    star.appendChild(el('span', null, 'Favourites'));
    star.title = 'Favourites only';
    star.addEventListener('click', () => {
      favOnly = !favOnly;
      paint();
    });
    vlist.appendChild(star);

    for (const v of VENUES) {
      const b = el('button', 'ip-venue' + (v.id === venueId ? ' on' : '') + (v.have ? '' : ' soon'));
      b.appendChild(el('span', null, v.label));
      // an honest marker beats a venue that looks selectable and then shows an empty column
      if (!v.have) b.appendChild(el('em', 'ip-soon', 'no feed'));
      b.addEventListener('click', () => {
        venueId = v.id;
        paint();
      });
      vlist.appendChild(b);
    }
    side.appendChild(vlist);

    /* ---------------- right: class tabs + columns ---------------- */
    const main = el('div', 'ip-main');
    const tabs = el('div', 'ip-tabs');
    for (const c of CLASSES) {
      const t = el('button', 'ip-tab' + (c === cls ? ' on' : ''), c);
      t.addEventListener('click', () => {
        cls = c;
        paint();
      });
      tabs.appendChild(t);
    }
    main.appendChild(tabs);

    const cols = el('div', 'ip-cols');
    main.appendChild(cols);

    function repaintList() {
      cols.innerHTML = '';

      if (cls !== 'Crypto') {
        cols.appendChild(el('div', 'muted pad',
          `${cls} are not ingested. This project carries crypto trade archives only; the tab is `
          + 'here because the layout is, not because the data is.'));
        return;
      }

      const needle = query.trim().toLowerCase();
      // a search reaches the WHOLE catalogue; the columns show only what is in scope
      const rows = [];
      for (const p of pairs) {
        for (const v of p.venues) {
          if (v.venueId !== venueId) continue;
          const key = `${v.venueId}:${v.symbol}`;
          if (favOnly && !favs.has(key)) continue;
          const matches = needle
            ? `${p.base} ${p.quote} ${v.symbol} ${v.venue}`.toLowerCase().includes(needle)
            : IN_SCOPE(p.base) || favs.has(key);
          if (!matches) continue;
          rows.push({ pair: p, v, key });
        }
      }

      if (!rows.length) {
        cols.appendChild(el('div', 'muted pad', needle
          ? 'Nothing matches on this venue.'
          : 'No instruments in scope on this venue yet. Search to reach the full catalogue.'));
        return;
      }

      const byCol = new Map(COLUMNS.map((c) => [c, []]));
      for (const r of rows) {
        const c = columnOf(r.v);
        (byCol.get(c) || byCol.get('Linear USDT')).push(r);
      }

      for (const c of COLUMNS) {
        const list = byCol.get(c) || [];
        if (!list.length) continue;
        const col = el('div', 'ip-col');
        col.appendChild(el('div', 'ip-colhead', c));
        // sort local data first: what can be opened right now belongs at the top
        list.sort((a, b) => Number(b.v.local) - Number(a.v.local) || a.v.symbol.localeCompare(b.v.symbol));
        for (const r of list) {
          const on = current && r.v.venueId === current.venue && r.v.symbol === current.symbol;
          const row = el('div', 'ip-row' + (on ? ' on' : ''));

          const fav = el('button', 'ip-star' + (favs.has(r.key) ? ' on' : ''));
          fav.appendChild(lucide('star', 12));
          fav.title = 'Favourite';
          fav.addEventListener('click', (ev) => {
            ev.stopPropagation();
            toggleFav(r.key);
            paint();
          });
          row.appendChild(fav);

          row.appendChild(el('span', 'ip-sym', r.v.symbol));
          /* Three states, and they mean different things to the hand: on disk opens instantly,
           * fetch downloads first, live only can never be charted historically. */
          const meta = r.v.local ? 'on disk' : r.v.hasArchive ? 'fetch' : 'live only';
          row.appendChild(el('span', `ip-meta ip-${r.v.local ? 'local' : r.v.hasArchive ? 'fetch' : 'none'}`, meta));

          row.addEventListener('click', () => {
            if (r.v.local) {
              closeWindow(WIN_ID);
              handlers.onPick({ venue: r.v.venueId, symbol: r.v.symbol, market: r.v.market });
            } else if (r.v.hasArchive) {
              handlers.onFetch(r.v, r.pair, row);
            }
          });
          col.appendChild(row);
        }
        cols.appendChild(col);
      }
    }

    repaintList();
    root.append(side, main);
    openWindow({ id: WIN_ID, title: 'Select Instrument', body: root, w: 880, h: 520 });
    search.focus();
  };

  paint();
  return { close: () => closeWindow(WIN_ID) };
}
