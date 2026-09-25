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
import { lucide, starGlyphs } from './icons.js';
import { listState } from './list-states.js';
import { setTicker, assetOf, hueOf } from './ticker.js';
import { hasArt, wantArt, retryArt, artUrl, forgetArt, onArt } from './logo-cache.js';
import { softFocus, PHONE } from './device.js';

const WIN_ID = 'symbols';
let popKey = '';   /* the star just tapped - its fresh node pops in the repaint */
const FAV_KEY = 'orderflow.favourites.v1';

/* Venues in the reference's order. The ones this project can actually open are marked from the
 * CATALOGUE rather than from a list written here, because a hand-kept `have` flag is wrong the
 * moment a venue is wired up and nobody remembers to come back - which is exactly what it was:
 * Bybit Spot and Coinbase had been recording on the box for days while this file still dimmed
 * them as "no feed yet", and Hyperliquid was dimmed while serving three hundred instruments.
 *
 * The rest are listed because they exist on the reference and their absence would otherwise read
 * as a bug rather than as work not done yet. */
export const VENUES = [
  { id: 'bybit', label: 'Bybit' },
  { id: 'bybit-spot', label: 'Bybit Spot' },
  { id: 'hyperliquid', label: 'Hyperliquid' },
  { id: 'bitget-futures', label: 'Bitget Futures' },
  { id: 'bitget-spot', label: 'Bitget Spot' },
  { id: 'binance-um', label: 'Binance USDT-M' },
  { id: 'binance-cm', label: 'Binance COIN-M' },
  { id: 'binance-spot', label: 'Binance Spot' },
  { id: 'coinbase', label: 'Coinbase Spot' },
  { id: 'okx-futures', label: 'OKX Futures' },
  { id: 'okx-spot', label: 'OKX Spot' },
  { id: 'bitmex', label: 'BitMEX' },
];

/** Venues with at least one instrument this install can open right now. */
function servedVenues(pairs) {
  const out = new Set();
  for (const p of pairs || []) {
    for (const v of p.venues || []) {
      if (v.local || v.onDemand || v.hasArchive) out.add(v.venueId);
    }
  }
  return out;
}

/* The classes a venue can actually offer. Stocks, indices, metals and FX arrived with
   Hyperliquid's HIP-3 dexes - builders deploy their own perp markets there, and that is where
   TSLA, the S&P and gold live - so these tabs stopped being decoration and started being
   filters. An instrument's class travels on the catalogue listing; anything unlabelled is
   crypto, which is what every other venue here lists. */
const CLASSES = ['Crypto', 'Stocks', 'Index', 'Commodities', 'FX', 'Futures'];
const CLASS_OF = { Crypto: 'crypto', Stocks: 'equity', Index: 'index', Commodities: 'commodity', FX: 'fx' };
/* A SPOT BOOK IS NOT A LINEAR PERP, and four derivative column heads said it was: every Coinbase
   product and every Bybit Spot pair fell through the quote rules and landed under "Linear USDT" -
   BTC-USD, a dollar spot book, filed under a stablecoin-margined swap. The columns a venue does
   not fill are not drawn, so adding the spot quotes costs the derivative venues nothing. */
const COLUMNS = [
  'Inverse USD', 'Linear USDT', 'Linear USDC', 'Inverse Futures',
  'Spot USD', 'Spot USDT', 'Spot USDC', 'Spot',
];

/* WHAT A PAIR IS QUOTED IN, spelled the way the venue spells it.
 *
 * Read off the END of the symbol it was, and a suffix test cannot tell a dollar from a token that
 * ends in one: BTCFDUSD, BTCTUSD and BTCBUSD all match /USD$/, and fifty-two Binance Spot books
 * margined in First Digital, TrueUSD and BUSD were filed under a column head that said "Spot USD".
 * A stablecoin is not the dollar and the difference is the whole reason somebody picks one book
 * over another.
 *
 * So the quote is what is LEFT once the base is taken off the front - the base the catalogue
 * already worked out - and the answer is a token to compare, not a pattern to match. */
function quoteOf(v, base) {
  let sym = v.symbol.includes(':') ? v.symbol.slice(v.symbol.indexOf(':') + 1) : v.symbol;
  sym = sym.replace(/_PERP$/, '');                 // Binance COIN-M: BTCUSD_PERP
  if (sym.includes('-')) return sym.slice(sym.indexOf('-') + 1);   // Coinbase: BTC-USD
  if (base && sym.startsWith(base)) return sym.slice(base.length);
  return '';
}

/** Which column an instrument belongs in, from how it is quoted. */
function columnOf(v, pair) {
  /* HYPERLIQUID SPELLS NO QUOTE AT ALL - its perps are `BTC` and its HIP-3 assets are `xyz:TSLA` -
     so every rule below finds nothing to read and the whole venue would default to USDT, which it
     has never been margined in. The collateral is USDC, core perps and builder dexes alike. */
  if (v.venueId === 'hyperliquid') return 'Linear USDC';
  const q = quoteOf(v, pair && pair.base);
  if (v.market === 'spot') {
    if (q === 'USDT') return 'Spot USDT';
    if (q === 'USDC') return 'Spot USDC';
    if (q === 'USD') return 'Spot USD';
    return 'Spot';                                 // FDUSD, TUSD, EUR, TRY - reachable, not relabelled
  }
  if (/^\d{2}[A-Z]{3}\d{2}$/.test(q) || /\d{2}[A-Z]{3}\d{2}$/.test(v.symbol)) return 'Inverse Futures';
  if (q === 'USD') return 'Inverse USD';
  /* Bybit's USDC perps drop the quote and say PERP instead - BTCPERP, ETHPERP - which is not a
     currency and was reading as one, filing a USDC-margined swap under USDT. */
  if (q === 'PERP') return 'Linear USDC';
  if (q === 'USDC') return 'Linear USDC';
  if (q === 'USDT') return 'Linear USDT';
  return 'Linear USDT';
}

/* WHAT THE COLUMNS SHOW BEFORE ANYONE TYPES. Everything else is reachable through the search box.
 *
 * It used to be the single word BTC, on every venue and every tab, written when BTC was the only
 * book this install stored. It stopped being true some time ago - the box records ETH, SOL, XRP
 * and DOGE across five venues - and the effect was a picker that answered "no instruments in scope
 * on this venue yet" while the data sat on disk, with the only way through being to know the
 * ticker and type it.
 *
 * So scope is now three things, in order of how sure we are:
 *
 *   1. WHAT WE HOLD. `local` means bars are on disk and the chart opens instantly. Always shown,
 *      on every venue, whatever else is here - the catalogue is the authority, not this file.
 *   2. THE MAJORS. Names worth offering on a venue that lists a thousand: they download on first
 *      open (`hasArchive`) or stream live (`onDemand`), and a list of twenty is a list you scan.
 *   3. WHAT ACTUALLY TRADES. Hyperliquid publishes 24h turnover per market, so its crypto tab is
 *      ranked by that rather than curated by hand - no list here goes stale when HYPE moves.
 *
 * The other asset classes need no floor at all: a hundred equities is a browsable list, not a
 * wall, and there is no equivalent of "the majors" for them. */
const MAJORS = new Set([
  'BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ADA', 'AVAX', 'LINK',
  'LTC', 'SUI', 'TRX', 'TON', 'DOT', 'AAVE', 'PEPE', 'WLD', 'ARB', 'OP',
]);
/* The dollar quotes. A stablecoin that is not one of these is a book somebody chose on purpose
   and can search for; putting all eight of Binance Spot's on the crypto tab was 232 rows of the
   same twenty coins. */
const DOLLARS = new Set(['USD', 'USDT', 'USDC']);
/* Hyperliquid's crypto tab is deep - 194 listings once every builder dex is counted - and most of
   the tail turns over less in a day than the twentieth core perp does in an hour. */
const HL_MIN_NOTIONAL = 25_000_000;

function inScope(pair, v) {
  if (v.local) return true;
  if (v.venueId === 'hyperliquid') {
    /* A dex prefix on a CRYPTO market is a duplicate of a book that already has a row - hyna:BTC
       beside BTC - so it stays out of the columns and inside the search box. On every other class
       the prefix IS the market: xyz:TSLA has no unprefixed twin. */
    if (v.dex) return false;
    return (v.dayNotional || 0) >= HL_MIN_NOTIONAL;
  }
  if (!MAJORS.has(pair.base)) return false;
  /* ONE ROW PER BOOK, not one per stablecoin. Binance Spot lists BTC against USDT, USDC, FDUSD,
     TUSD, DAI, EUR, TRY and more; twenty majors times a dozen quotes is 232 rows of the same
     twenty coins, and every quote past the first two lands in the USDT column because no rule
     here knows what FDUSD is. The venue's real books are the dollar perp quotes; the rest stay
     one search away. Anything held locally skipped this test above and shows regardless. */
  const q = quoteOf(v, pair.base);
  return DOLLARS.has(q) || q === 'PERP';
}

/* How many rows a column carries before a lone quote is dealt across several. Four fit the
   window at its default height; more than that and the list scrolls, which is what the split is
   there to avoid. */
const COLUMN_ROWS = 16;
const MAX_COLUMNS = 4;

/* Deal one long list into balanced columns, filling each top to bottom before starting the next.
   The heads after the first are prefixed with a NUL so the renderer knows to draw them for their
   height and not for their text - the label belongs to the block, not to each column of it. */
function deal(list, head) {
  const n = Math.min(MAX_COLUMNS, Math.max(1, Math.ceil(list.length / COLUMN_ROWS)));
  const per = Math.ceil(list.length / n);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push([i ? ` ${head}` : head, list.slice(i * per, (i + 1) * per)]);
  }
  return out;
}

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* THE ASSET'S OWN MARK, in the list you choose an instrument FROM.
 *
 * Four columns of capitals is the wall the ticker split was introduced to break, and it only gets
 * you so far: BTCUSDT, BNBUSDT and BCHUSDT still differ by one letter in the middle. The mark is
 * recognised before the name is read, which is what turns four columns of text into something you
 * scan. Same art, same cache and same rule as the watchlist - the venue's own, never drawn here,
 * and initials where an asset has none (server/logos.ts).
 *
 * ASKED FOR AS A LIST, not a request per row. A picker can render four hundred rows, and a row
 * that fires an <img> for art that does not exist is four hundred 404s in the network panel. The
 * server says which assets it holds and downloads the rest behind the answer, so the marks that
 * are not there yet arrive on the next paint rather than as a broken image now. */
/* WHAT THIS INSTALL HOLDS IS REMEMBERED, page-wide and across reloads (lib/logo-cache.js), so a
   picker opened for the second time paints its marks with the window - no round trip between the
   list appearing and the list being scannable, which is the entire reason the marks are here. */
let artAsked = 0;

/* THE KEY THE ART IS FILED UNDER IS NOT ALWAYS THE BASE.
 *
 * A HIP-3 market's mark belongs to the DEX that lists it - Hyperliquid publishes
 * `/coins/xyz:TSLA.svg` and answers its own app shell for `/coins/TSLA.svg` - so a row asking for
 * "TSLA" asks a coin index for a stock, gets nothing, and draws initials. Every stock, metal and
 * index on the venue was a two-letter grey box for exactly this reason, next to a bitcoin logo.
 *
 * The server already knew: logos.ts takes `XYZ:TSLA`, lower-cases the prefix for the venue's path
 * and never sends a dex market to the coin index. It was only ever the caller asking under the
 * wrong name. The INITIALS still come from the ticker a person reads, because "XY" is not what
 * Tesla is called when the picture is missing. */
function markFor(artKey, label) {
  const mark = el('span', 'ip-mark');
  mark.dataset.base = artKey;
  const ini = el('span', 'ip-initials', assetOf(label || artKey).slice(0, 2));
  /* NO ART IS NOT A GREY BOX. The monogram wears a hue derived from its own key - the same two
     letters in the same colour every time that asset is drawn, a disc rather than a placeholder
     that reads as a failed logo. Painted inline so the art branch (which replaces it with the
     logo img) needs no knowledge of it. */
  const hue = hueOf(artKey);
  ini.style.background = `linear-gradient(135deg, hsl(${hue} 60% 46%), hsl(${(hue + 36) % 360} 60% 30%))`;
  ini.style.color = '#fff';
  ini.style.border = 'none';
  mark.appendChild(ini);
  return mark;
}

function paintArt(root) {
  for (const mark of root.querySelectorAll('.ip-mark:not(.art)')) {
    const base = mark.dataset.base;
    if (!base || !hasArt(base)) continue;
    const img = el('img', 'ip-logo');
    img.src = artUrl(base);
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.addEventListener('error', () => {
      mark.classList.remove('art');
      img.remove();
      forgetArt(base);
    }, { once: true });
    mark.classList.add('art');
    mark.appendChild(img);
  }
}

function loadArt(bases, root, again) {
  /* Whatever is already known goes in first, without asking anyone. */
  paintArt(root);
  /* Bounded, but bounded WIDE: the All tab is a seven-thousand-row wall, and the marks ask as
     one names-only batch per 120 - so 180 names covered under a quarter of the wall, and a fast
     scroll kept finding rows the ask never reached (his report: the logos are not there yet
     when he gets there). The whole catalogue's unique bases ask once at open - a dozen coalesced
     names-only requests - and the retry budget below outlives a slow first answer. */
  const want = [...new Set(bases)].filter((b) => b && !hasArt(b)).slice(0, 900);
  if (!want.length) return;
  wantArt(want);
  /* Keep looking for a few seconds while the window is open - the server downloads what it did
     not have behind this answer, and a mark that appears a moment later is the point of asking
     twice. It stops: a list that polls forever is a list polling another company's CDN through
     ours. This request never leaves the machine. */
  if (again && artAsked++ < 12) {
    setTimeout(() => {
      if (!root.isConnected) return;
      retryArt(want);
      loadArt(bases, root, true);
    }, 1500);
  }
}

/* Art confirmed anywhere on the page - a feed printing a market, a watchlist row - lands in an
   open picker too. */
onArt(() => {
  for (const root of document.querySelectorAll('.ip-root')) paintArt(root);
});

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
  /* Same-tab localStorage writes fire no storage event, so the watchlist (and any other
     listener) is told directly - a star lands in the list the moment it is tapped. */
  window.dispatchEvent(new CustomEvent('orderflow.favourites'));
}

/**
 * @param {Array} pairs    the discovered catalogue: [{ id, base, quote, venues: [...] }]
 * @param {object} current { venue, symbol }
 * @param {object} handlers { onPick, onFetch }
 */
/**
 * @param {object} handlers  onPick, onCancel, onFetch, and `query` - what the search box opens
 *        with. A caller that already knows the subject (a position's coin, say) should not make
 *        somebody type it again; the search still reaches the whole catalogue from there.
 */
export function openInstrumentPicker(pairs, current, handlers) {
  if (PHONE) return openPhoneInstrumentPicker(pairs, current, handlers);
  let picked = false;
  artAsked = 0;      // a fresh window looks again for whatever was downloaded since the last one
  let venueId = (current && current.venue) || 'bybit';
  let cls = 'Crypto';
  let query = (handlers && handlers.query) || '';
  let favOnly = false;

  const paint = () => {
    const favs = favourites();
    const root = el('div', 'ip-root');

    /* ---------------- left: search + venues ---------------- */
    /* The reference's search dialog, not the desktop terminal's: the search is the headline
       across the whole width, the venues are one row of pills beneath it, and the left column
       is gone - a permanent sidebar to switch between twelve names was furniture, and the
       owner called it that. */
    const wrap = el('div', 'im-searchwrap ip-searchwrap');
    wrap.appendChild(lucide('search', 16));
    const search = el('input', 'search im-search');
    search.placeholder = 'Instruments';
    search.value = query;
    /* Seeded, not committed: the box opens holding the coin with it selected, so typing replaces
       it and nobody has to clear someone else's text first. */
    if (query) setTimeout(() => softFocus(search, true), 0);
    search.addEventListener('input', () => {
      query = search.value;
      repaintList();
    });
    wrap.appendChild(search);

    const served = servedVenues(pairs);
    const vrow = el('div', 'ip-pills');
    const star = el('button', 'ip-pill ip-fav' + (favOnly ? ' on' : ''));
    star.appendChild(starGlyphs(13));
    star.title = 'Favourites only';
    star.addEventListener('click', () => {
      favOnly = !favOnly;
      paint();
    });
    vrow.appendChild(star);
    for (const v of VENUES) {
      const have = served.has(v.id);
      /* A venue with no feed is not a button: it filtered nothing, and thirteen pills in a
         seven-hundred-pixel row were how the far ones ended up cut off mid-word ("Coin" for
         Coinbase) with no mouse-way to reach them. The search box still reaches every venue's
         catalogue - see the note at the top of this file - so nothing is lost, only not shown. */
      if (!have && served.size) continue;
      const b = el('button', 'ip-pill' + (v.id === venueId ? ' on' : '') + (have ? '' : ' soon'));
      b.textContent = v.label;
      // honest, but quiet: a venue with no feed is dimmed and says so on hover, not in a badge
      if (!have) b.title = 'No feed yet';
      b.addEventListener('click', () => {
        venueId = v.id;
        paint();
      });
      vrow.appendChild(b);
    }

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

      /* Futures is still a shape rather than a class - dated contracts land in their own column
         under Crypto - so it is the one tab with nothing of its own to list. */
      if (cls === 'Futures') {
        cols.appendChild(el('div', 'muted pad',
          'Dated contracts appear in the Inverse Futures column under Crypto, beside the perp '
          + 'they expire against.'));
        return;
      }
      const wantClass = CLASS_OF[cls] || 'crypto';

      const needle = query.trim().toLowerCase();
      // a search reaches the WHOLE catalogue; the columns show only what is in scope
      const rows = [];
      for (const p of pairs) {
        for (const v of p.venues) {
          if (v.venueId !== venueId) continue;
          /* Unlabelled means crypto: every venue but Hyperliquid lists nothing else. */
          if ((v.assetClass || 'crypto') !== wantClass) continue;
          const key = `${v.venueId}:${v.symbol}`;
          if (favOnly && !favs.has(key)) continue;
          const matches = needle
            ? `${p.base} ${p.quote} ${v.symbol} ${v.venue}`.toLowerCase().includes(needle)
            : (wantClass !== 'crypto' || inScope(p, v) || favs.has(key));
          if (!matches) continue;
          rows.push({ pair: p, v, key });
        }
      }

      if (!rows.length) {
        /* A DEAD END NAMES ITS WAY OUT. Stocks, metals and FX exist on exactly one venue here -
           they arrived with Hyperliquid's HIP-3 dexes - so opening the Stocks tab on Bybit is not
           a mistake anyone should have to work out from an empty column. Where another venue
           carries the class, the message says which and switches to it. */
        const elsewhere = [];
        for (const v of VENUES) {
          if (v.id === venueId || !served.has(v.id)) continue;
          const any = pairs.some((p) => p.venues.some((x) =>
            x.venueId === v.id && (x.assetClass || 'crypto') === wantClass));
          if (any) elsewhere.push(v);
        }
        if (elsewhere.length && !needle) {
          const line = el('div', 'muted pad');
          line.appendChild(document.createTextNode(`${cls} trade on `));
          elsewhere.forEach((v, i) => {
            if (i) line.appendChild(document.createTextNode(i === elsewhere.length - 1 ? ' and ' : ', '));
            const go = el('button', 'ip-goto', v.label);
            go.addEventListener('click', () => { venueId = v.id; paint(); });
            line.appendChild(go);
          });
          line.appendChild(document.createTextNode('.'));
          cols.appendChild(line);
          return;
        }
        cols.appendChild(el('div', 'muted pad', needle
          ? 'Nothing matches on this venue.'
          : 'No instruments in scope on this venue yet. Search to reach the full catalogue.'));
        return;
      }

      const byCol = new Map(COLUMNS.map((c) => [c, []]));
      for (const r of rows) {
        const c = columnOf(r.v, r.pair);
        (byCol.get(c) || byCol.get('Linear USDT')).push(r);
      }

      /* ONE QUOTE IS STILL FOUR COLUMNS OF NAMES.
       *
       * The grid is by quote, which is the right cut on a venue that lists a book three ways -
       * and useless on one that does not. Hyperliquid margins everything in USDC, so its every
       * tab collapsed to a single column: a hundred and nine equities in one narrow strip down
       * the left with three quarters of the window empty beside it, scrolling for two minutes to
       * reach the S's. A list a person scans is a list that uses the width it has.
       *
       * So a lone quote is dealt into as many columns as the window holds, top to bottom and then
       * across, which is the order a column of names is read in. The head is drawn once and the
       * columns after it carry an invisible copy, so every list starts on the same line. */
      /* TWO DEXES LIST THE SAME COMPANY and the row says the same word twice.
       *
       * A HIP-3 ticker is namespaced by its builder - `xyz:SNDK` and `io:SNDK` are two different
       * books on two different dexes - and the row shows the ticker without the prefix, because
       * the prefix is routing rather than identity. Which is right until both are on screen: the
       * Stocks tab drew SNDK twice, one above the other, identical, and a list that repeats itself
       * reads as broken software rather than as two venues.
       *
       * So the prefix appears exactly where it disambiguates and nowhere else - the same rule the
       * chart's marker tags follow when names crowd: merge, do not vanish. */
      const nameCount = new Map();
      for (const r of rows) {
        const n = r.v.display || r.v.symbol;
        nameCount.set(n, (nameCount.get(n) || 0) + 1);
      }

      const single = [...byCol.entries()].filter(([, l]) => l.length);
      const columns = single.length === 1 && single[0][1].length > COLUMN_ROWS
        ? deal(single[0][1], single[0][0])
        : COLUMNS.map((c) => [c, byCol.get(c) || []]);

      for (const [c, list] of columns) {
        if (!list.length) continue;
        const col = el('div', 'ip-col');
        const head = el('div', 'ip-colhead', String(c).replace(/^ /, ''));
        if (String(c).startsWith(' ')) head.classList.add('ip-colhead-echo');
        col.appendChild(head);
        /* What can be opened right now belongs at the top, then the biggest book, then the
           alphabet. Turnover only exists where the venue publishes it (Hyperliquid), so on every
           other venue this falls straight through to the name and the order is unchanged. */
        list.sort((a, b) => Number(b.v.local) - Number(a.v.local)
          || (b.v.dayNotional || 0) - (a.v.dayNotional || 0)
          || a.v.symbol.localeCompare(b.v.symbol));
        for (const r of list) {
          const on = current && r.v.venueId === current.venue && r.v.symbol === current.symbol;
          const row = el('div', 'ip-row' + (on ? ' on' : ''));

          const fav = el('button', 'ip-star' + (favs.has(r.key) ? ' on' : '') + (r.key === popKey ? ' pop' : ''));
          fav.appendChild(starGlyphs(12));
          fav.title = 'Favourite';
          fav.addEventListener('click', (ev) => {
            ev.stopPropagation();
            toggleFav(r.key);
            popKey = r.key;
            paint();
            popKey = '';
          });
          row.appendChild(fav);

          /* The name a person uses. Hyperliquid's HIP-3 assets are spelled `xyz:TSLA` because the
             dex namespaces them; the row says TSLA and keeps the full id on the tooltip, since the
             prefix is routing rather than identity. */
          const shown = r.v.display || r.v.symbol;
          const base = String((r.pair && r.pair.base) || shown).toUpperCase();
          row.appendChild(markFor(r.v.dex ? r.v.symbol.toUpperCase() : base, shown));
          const sym = setTicker(el('span', 'ip-sym'), shown, r.pair && r.pair.base);
          if (shown !== r.v.symbol) sym.title = r.v.symbol;
          row.appendChild(sym);
          if (r.v.dex && nameCount.get(shown) > 1) row.appendChild(el('span', 'ip-dex', r.v.dex));
          /* The states stay - they mean different things to the hand - but the words go. An
             instant instrument says NOTHING, which is what instant looks like; one that needs a
             download shows the glyph for it; live-only dims and says why on hover. "on disk" was
             storage jargon in a trading product, and it read as exactly that. */
          if (!r.v.local && r.v.onDemand) {
            /* Nothing to download and nothing missing: the venue answers for any window. */
            row.title = `${r.v.symbol} - candles served live from the venue`;
          } else if (!r.v.local && r.v.hasArchive) {
            const dl = el('span', 'ip-dl');
            dl.appendChild(lucide('download', 13));
            dl.title = 'Historical data downloads on first open';
            row.appendChild(dl);
          } else if (!r.v.local && !r.v.hasArchive) {
            row.classList.add('ip-liveonly');
            row.title = 'Live only - no historical archive exists';
          }

          row.addEventListener('click', () => {
            if (r.v.local || r.v.onDemand) {
              closeWindow(WIN_ID);
              picked = true; handlers.onPick({ venue: r.v.venueId, symbol: r.v.symbol, market: r.v.market });
            } else if (r.v.hasArchive) {
              handlers.onFetch(r.v, r.pair, row);
            }
          });
          col.appendChild(row);
        }
        cols.appendChild(col);
      }
      paintArt(cols);
      loadArt([...cols.querySelectorAll('.ip-mark')].map((m) => m.dataset.base), cols, true);
    }

    repaintList();
    root.append(wrap, vrow, main);
    openWindow({
      id: WIN_ID,
      title: 'Select Instrument',
      body: root,
      w: 880,
      h: 520,
      /* A close without a pick is a CANCEL, and the caller may want to unwind a page that
         only existed to host this window. Repaints reopen under the same id and must not
         fire it - hence the picked flag over in onPick's path. */
      onClose: () => { if (!picked && handlers.onCancel) handlers.onCancel(); },
    });
    softFocus(search);
  };

  paint();
  return { close: () => closeWindow(WIN_ID) };
}
/* ===================================================================== PHONE */
/* THE PHONE PICKER IS A SEARCH FIELD, not a window. The desktop grid of columns is a mouse
   instrument; on a thumb it is a maze. Here: the search pill IS the header, one row of text
   tabs, contextual filter chips that open a bottom sheet, and a 44px row per instrument -
   avatar, the symbol with the query highlighted, the venue and its class on the right, and a
   +/check that adds it to the watchlist in place. */

const PHONE_TYPES = [['Perp', 'Perp'], ['Spot', 'Spot'], ['Inverse', 'Inverse']];
const phoneMarketName = (market) => (market === 'spot' ? 'Spot'
  : market === 'inverse' ? 'Inverse perpetual' : 'Perpetual');
const phoneTypeMatch = (fType, market) => (fType === 'Perp' ? market === 'linear' || market === 'perp'
  : fType === 'Inverse' ? market === 'inverse'
  : fType === 'Spot' ? market === 'spot' : true);
/* The search term wears the accent inside the symbol it matched - the one detail that makes a
   result list feel like it answered the question. */
function phoneHighlight(text, needle) {
  const n = needle.trim().toLowerCase();
  if (!n) return [document.createTextNode(text)];
  const i = text.toLowerCase().indexOf(n);
  if (i < 0) return [document.createTextNode(text)];
  return [
    document.createTextNode(text.slice(0, i)),
    Object.assign(el('span', 'ipp-hl'), { textContent: text.slice(i, i + n.length) }),
    document.createTextNode(text.slice(i + n.length)),
  ];
}

/* THE VENUES IN THE ORDER A WATCHER RANKS THEM. The All tab sorts by turnover, and turnover is
 * a field only Hyperliquid publishes - so the top of the list was every Hyperliquid perp while
 * Bybit and Binance, the venues people actually mean by "the popular one", read alphabetically
 * from the middle down (his report, verbatim). Venue rank sits between "what is stored" and
 * "what turns over": local first, then the majors' venues, then the rest by their own numbers. */
const VENUE_RANK = new Map([
  ['bybit', 0], ['bybit-spot', 1],
  ['binance-um', 2], ['binance-cm', 3], ['binance-spot', 4],
  ['bitget-futures', 5], ['bitget-spot', 6],
  ['okx-futures', 7], ['okx-spot', 8],
  ['coinbase', 9], ['bitmex', 10],
  ['hyperliquid', 11],
]);
const venueRank = (id) => VENUE_RANK.get(id) ?? 20;

function openPhoneInstrumentPicker(pairs, current, handlers) {
  let picked = false;
  artAsked = 0;
  let tab = 'All';
  let query = (handlers && handlers.query) || '';
  let fSource = 'All';
  let fType = 'All';
  const served = servedVenues(pairs);
  const venueLabel = (id) => (VENUES.find((v) => v.id === id) || { label: id }).label;

  const root = el('div', 'ipp-root');

  /* THE SEARCH IS THE HEADER: a pill with a glass in it, and a plain-text Close on the right. */
  const headRow = el('div', 'ipp-head');
  const wrap = el('div', 'ipp-search');
  wrap.appendChild(lucide('search', 15));
  const search = el('input', 'ipp-input');
  search.placeholder = 'Instruments';
  search.value = query;
  search.autocomplete = 'off';
  search.spellcheck = false;
  wrap.appendChild(search);
  const close = el('button', 'ipp-close', 'Close');
  close.type = 'button';
  headRow.append(wrap, close);
  root.appendChild(headRow);

  /* ROW 1: category tabs - text only, weight and colour carry the state. Only classes this
     catalogue actually holds get a tab; a tab that always answers empty is a broken promise. */
  const tabs = el('div', 'ipp-tabs');
  const hasClass = new Map(CLASSES.map((c) => [c, pairs.some((p) => p.venues.some((v) => (v.assetClass || 'crypto') === (CLASS_OF[c] || 'crypto')))]));
  const tabsFor = ['All', ...CLASSES.filter((c) => c !== 'Futures' && hasClass.get(c))];
  root.appendChild(tabs);

  /* ROW 2: contextual chips, one set per category, none on All. */
  const chips = el('div', 'ipp-chips');
  root.appendChild(chips);

  const list = el('div', 'ipp-list');
  root.appendChild(list);
  /* Art that arrived while the hand was scrolling goes in when the flick settles - the ask at
     open covers the whole catalogue, and every other view on the page broadcasts new art, but a
     scroll is not a reason to rebuild seven thousand rows. */
  let artTimer = 0;
  list.addEventListener('scroll', () => {
    clearTimeout(artTimer);
    artTimer = setTimeout(() => paintArt(list), 180);
  }, { passive: true });

  /* THE FILTER SHEET: slides from the bottom, rounded top, centred title, plain-text Close,
     a check on the live option, dismissed by tapping out - and it never changes anything
     unless an option was chosen. */
  let sheet = null;
  const closeSheet = () => {
    if (!sheet) return;
    sheet.back.remove();
    sheet.node.remove();
    sheet = null;
  };
  const openSheet = (title, opts, activeId, onPick) => {
    closeSheet();
    const back = el('div', 'ips-back');
    const node = el('div', 'ips-sheet');
    const shead = el('div', 'ips-shead');
    shead.appendChild(el('span', 'ips-stitle', title));
    const x = el('button', 'ipp-close', 'Close');
    x.type = 'button';
    x.addEventListener('click', closeSheet);
    shead.appendChild(x);
    node.appendChild(shead);
    for (const o of opts) {
      const r = el('button', 'ips-row' + (o.id === activeId ? ' on' : ''));
      r.type = 'button';
      r.appendChild(el('span', null, o.label));
      if (o.id === activeId) r.appendChild(lucide('check', 15));
      r.addEventListener('click', () => {
        closeSheet();
        onPick(o.id);
      });
      node.appendChild(r);
    }
    back.addEventListener('click', closeSheet);
    document.body.append(back, node);
    sheet = { back, node };
  };

  const paintTabs = () => {
    tabs.innerHTML = '';
    for (const c of tabsFor) {
      const t = el('button', 'ipp-tab' + (c === tab ? ' on' : ''), c);
      t.type = 'button';
      /* A tab switch resets the chips that belonged to the last category - stale filters are
         how a list silently empties. The query survives; that is the search's own state. */
      t.addEventListener('click', () => {
        tab = c;
        fSource = 'All';
        fType = 'All';
        paintTabs();
        paintChips();
        repaintList();
      });
      tabs.appendChild(t);
    }
  };

  const chipFor = (kind, label) => {
    const c = el('button', 'ipp-chip');
    c.type = 'button';
    c.append(el('span', null, label), lucide('chevronDown', 11));
    c.addEventListener('click', () => {
      const opts = kind === 'source'
        ? [{ id: 'All', label: 'All sources' }, ...VENUES.filter((v) => served.has(v.id)).map((v) => ({ id: v.id, label: v.label }))]
        : [{ id: 'All', label: 'All types' }, ...PHONE_TYPES.map(([id, l]) => ({ id, label: l }))];
      openSheet(kind === 'source' ? 'Sources' : 'Types', opts, kind === 'source' ? fSource : fType, (id) => {
        if (kind === 'source') fSource = id;
        else fType = id;
        paintChips();
        repaintList();
      });
    });
    return c;
  };
  const paintChips = () => {
    chips.innerHTML = '';
    if (tab === 'All') return;
    chips.appendChild(chipFor('source', fSource === 'All' ? 'All sources' : venueLabel(fSource)));
    if (tab === 'Crypto') chips.appendChild(chipFor('type', fType === 'All' ? 'All types' : fType));
  };

/* WHAT "TOP" MEANS TO A HUMAN. The All tab sorted by venue rank and then turnover, and turnover
 * is a number only Hyperliquid publishes - inside Bybit the tie broke ALPHABETICALLY, which is
 * how a 3,000-pair catalogue put OGUSD-M and friends on the first screen while BTC sat mid-list
 * under a venue nobody had favourited. This is the order a person means by "the popular ones";
 * everything the list misses still sits one search away. */
const POPULAR = [
  'BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK', 'AVAX', 'XLM',
  'TON', 'TRX', 'SUI', 'DOT', 'LTC', 'PEPE', 'SHIB', 'WIF', 'BONK', 'NEAR',
  'APT', 'ARB', 'OP', 'INJ', 'TIA', 'SEI', 'FET', 'AAVE', 'UNI', 'RENDER',
];
const popRank = (base) => {
  const i = POPULAR.indexOf(String(base || '').toUpperCase());
  return i === -1 ? 99 : i;
};
/* A PHONE DOES NOT BUILD 7,466 ROWS. The wall was the scroll lag: content-visibility keeps
 * off-screen rows cheap to PAINT, but the list itself is still seven thousand buttons the
 * scroller has to measure, and a real iPhone stutters on it. Four hundred - every popular asset
 * on every major venue - is the part anybody scrolls; the hint below the cut says how to reach
 * the rest, which is a search, the thing the wall was never good at anyway. */
const PHONE_ROWS_MAX = 400;

  function repaintList() {
    list.innerHTML = '';
    const favs = favourites();
    const needle = query.trim().toLowerCase();
    const rows = [];
    for (const p of pairs) {
      for (const v of p.venues) {
        if (tab !== 'All' && (v.assetClass || 'crypto') !== (CLASS_OF[tab] || 'crypto')) continue;
        if (fSource !== 'All' && v.venueId !== fSource) continue;
        if (fType !== 'All' && !phoneTypeMatch(fType, v.market)) continue;
        if (needle && !`${p.base} ${p.quote} ${v.symbol} ${v.venue} ${p.id}`.toLowerCase().includes(needle)) continue;
        rows.push({ pair: p, v, key: `${v.venueId}:${v.symbol}` });
      }
    }
    rows.sort((a, b) => Number(b.v.local) - Number(a.v.local)
      || venueRank(a.v.venueId) - venueRank(b.v.venueId)
      || popRank(a.pair.base) - popRank(b.pair.base)
      || (b.v.dayNotional || 0) - (a.v.dayNotional || 0)
      || a.v.symbol.localeCompare(b.v.symbol));
    const cut = rows.length > PHONE_ROWS_MAX ? rows.slice(0, PHONE_ROWS_MAX) : rows;
    if (!rows.length) {
      list.appendChild(listState({
        icon: 'search',
        message: needle ? `Nothing matches "${query.trim()}".` : 'Search every market on every source.',
      }));
      return;
    }
    for (const r of cut) {
      const on = current && r.v.venueId === current.venue && r.v.symbol === current.symbol;
      const row = el('button', 'iprow' + (on ? ' on' : ''));
      row.type = 'button';
      const shown = r.v.display || r.v.symbol;
      const base = String((r.pair && r.pair.base) || shown).toUpperCase();
      row.appendChild(markFor(r.v.dex ? r.v.symbol.toUpperCase() : base, shown));
      const id = el('span', 'iprow-id');
      const sym = el('span', 'iprow-sym');
      sym.append(...phoneHighlight(shown, needle));
      if (shown !== r.v.symbol) sym.title = r.v.symbol;
      id.appendChild(sym);
      id.appendChild(el('span', 'iprow-desc', phoneMarketName(r.v.market)));
      row.appendChild(id);
      const num = el('span', 'iprow-num');
      num.appendChild(el('span', 'iprow-venue', venueLabel(r.v.venueId)));
      const ac = r.v.assetClass || 'crypto';
      num.appendChild(el('span', 'iprow-class', (ac !== 'crypto' ? `${ac} ` : '') + (r.v.market === 'spot' ? 'spot' : 'perp')));
      row.appendChild(num);
      const fav = favs.has(r.key);
      const act = el('span', 'iprow-act' + (fav ? ' on' : ''));
      act.appendChild(lucide(fav ? 'check' : 'plus', 15));
      act.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleFav(r.key);       /* the broadcast lands in any open watchlist */
        const nowFav = favourites().has(r.key);
        act.classList.toggle('on', nowFav);
        act.innerHTML = '';
        act.appendChild(lucide(nowFav ? 'check' : 'plus', 15));
      });
      row.appendChild(act);
      row.addEventListener('click', () => {
        if (r.v.local || r.v.onDemand) {
          closeWindow(WIN_ID);
          picked = true;
          handlers.onPick({ venue: r.v.venueId, symbol: r.v.symbol, market: r.v.market });
        } else if (r.v.hasArchive) {
          handlers.onFetch(r.v, r.pair, row);
        }
      });
      list.appendChild(row);
    }
    if (cut.length < rows.length) {
      const more = el('div', 'iprow-hint',
        `First ${cut.length} of ${rows.length.toLocaleString()} - search narrows the rest.`);
      list.appendChild(more);
    }
    paintArt(list);
    loadArt([...list.querySelectorAll('.ip-mark')].map((mk) => mk.dataset.base), list, true);
  }

  /* Every keystroke used to re-sort the whole catalogue synchronously - the search field lagged
   * exactly because it was answering immediately. A 140ms debounce keeps the live feel and pays
   * for the sort once per burst of typing. */
  let searchTimer = 0;
  search.addEventListener('input', () => {
    /* THE VALUE HAS TO LAND IN `query` - the debounce only schedules the repaint. This shipped
       without the assignment once: the field accepted text, the list answered nothing, and the
       400-row wall never narrowed - a search that did not search. The desktop picker's own
       listener (up top) is the shape this one is supposed to mirror. */
    query = search.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(repaintList, 140);
  });
  close.addEventListener('click', () => closeWindow(WIN_ID));

  paintTabs();
  paintChips();
  repaintList();
  openWindow({
    id: WIN_ID,
    title: 'Select Instrument',
    body: root,
    bare: true,
    onClose: () => {
      closeSheet();
      if (!picked && handlers.onCancel) handlers.onCancel();
    },
  });
  softFocus(search);
  return { close: () => closeWindow(WIN_ID) };
}
