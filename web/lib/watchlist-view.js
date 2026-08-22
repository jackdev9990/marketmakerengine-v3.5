/* WATCHLIST: the instruments someone is actually watching, priced, in one cell.
 *
 * The split grid makes this worth building. A watchlist inside a chart would be a sidebar nobody
 * has room for; a watchlist that IS a panel is the thing you put in the corner cell and glance at
 * while the other three cells do the work - and clicking a row turns the chart panel to that
 * instrument, which is the only reason a watchlist exists.
 *
 * The list is per browser, not per tab: a watchlist that reset when you opened a second one would
 * be a list of nothing. It seeds from the majors this install already has data for, because an
 * empty watchlist is a worse first impression than a wrong one.
 *
 * Prices come from one server call that returns whole venues at once, refreshed every few seconds
 * rather than streamed. A watchlist is read at a glance and a number that changes ten times a
 * second is harder to read, not easier; the tape and the book are where live belongs.
 */
import { lucide } from './icons.js';
import { full, short } from './draw.js';

const KEY = 'orderflow.watchlist.v1';
const POLL_MS = 5000;

/* What a new install starts with. Instruments this project ships data for, in the order anyone
   would actually look at them. */
const SEED = [
  { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse' },
  { venue: 'bybit', symbol: 'ETHUSDT', market: 'linear' },
  { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear' },
  { venue: 'hyperliquid', symbol: 'HYPE-USD', market: 'perp' },
];

/** The base asset, for the row's mark. BTCUSD, BTCUSDT and BTC-USD are all BTC. */
const baseOf = (symbol) => String(symbol)
  .replace(/[-_/]?(USDT|USDC|USDE|USDH|PERP|USD)$/i, '')
  .replace(/[-_/].*$/, '') || String(symbol);

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

export function loadWatchlist() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (Array.isArray(raw) && raw.length) return raw.filter((r) => r && r.venue && r.symbol);
    /* An EMPTY stored list is a decision - somebody removed everything - and re-seeding it would
       put the rows back every reload. Only the absence of the key seeds. */
    if (Array.isArray(raw)) return [];
  } catch { /* corrupt storage seeds like a new install */ }
  return SEED.slice();
}

function saveWatchlist(rows) {
  try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* private mode: session only */ }
}

let state = null;   // { wrap, rows, timer, dead, opts }

/**
 * @param {HTMLElement} host
 * @param {object} opts { onBack, onOpen(row), onAdd(cb) }  onAdd opens the instrument picker
 */
export function renderWatchlist(host, opts) {
  closeWatchlist();
  const wrap = el('div', 'wl');
  state = { wrap, rows: loadWatchlist(), timer: null, dead: false, opts, prices: {}, alias: {} };

  const head = el('div', 'wl-head');
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => opts.onBack && opts.onBack());
  head.appendChild(back);
  head.appendChild(el('span', 'wl-title', 'Watchlist'));

  const add = el('button', 'ctl');
  add.type = 'button';
  add.appendChild(lucide('plus', 14));
  add.appendChild(el('span', null, 'Add'));
  add.title = 'Add an instrument to the list';
  add.addEventListener('click', () => {
    if (!opts.onAdd) return;
    opts.onAdd((row) => {
      if (!row || !state) return;
      const key = rowKey(row);
      if (state.rows.some((r) => rowKey(r) === key)) return;
      state.rows.push({ venue: row.venue, symbol: row.symbol, market: row.market });
      saveWatchlist(state.rows);
      paint();
      refresh();
    });
  });
  head.appendChild(add);
  wrap.appendChild(head);

  const body = el('div', 'wl-body');
  wrap.appendChild(body);
  state.body = body;
  host.appendChild(wrap);

  paint();
  refresh();
  state.timer = setInterval(refresh, POLL_MS);
}

function paint() {
  if (!state) return;
  const { body, rows } = state;
  body.innerHTML = '';
  if (!rows.length) {
    body.appendChild(el('div', 'wl-empty', 'Nothing on the list. Add an instrument to start one.'));
    return;
  }

  const headRow = el('div', 'wl-row wl-colhead');
  headRow.appendChild(el('span', 'wl-sym', 'Instrument'));
  headRow.appendChild(el('span', 'wl-last', 'Last'));
  headRow.appendChild(el('span', 'wl-chg', '24h'));
  headRow.appendChild(el('span', 'wl-vol', 'Turnover'));
  headRow.appendChild(el('span', 'wl-del', ''));
  body.appendChild(headRow);

  for (const r of rows) {
    const key = rowKey(r);
    const t = tickerFor(r);
    const row = el('div', 'wl-row');
    row.tabIndex = 0;
    row.title = `Open ${r.symbol} on ${r.venue}`;

    /* A MARK BEFORE THE NAME, the way every trading table does it. Not a logo - this app ships no
       coin artwork and inventing some is exactly the tell to avoid - but the base ticker's own
       first letters set in a small square. It gives the column a left edge to line up against,
       which is most of what makes a list of instruments read as a table rather than as text. */
    const sym = el('span', 'wl-sym');
    sym.appendChild(el('span', 'wl-mark', baseOf(r.symbol).slice(0, 4)));
    const names = el('span', 'wl-names');
    names.appendChild(el('b', null, r.symbol));
    names.appendChild(el('i', null, r.venue));
    sym.appendChild(names);
    row.appendChild(sym);

    /* A price that has not arrived prints a dash, never a zero. A watchlist showing 0.00 for an
       instrument that is trading is the one failure mode that is worse than showing nothing. */
    row.appendChild(el('span', 'wl-last', t ? full(t.last, decimalsFor(t.last)) : '-'));

    const chg = el('span', 'wl-chg' + (t && t.changePct != null ? (t.changePct >= 0 ? ' up' : ' down') : ''));
    chg.textContent = t && t.changePct != null
      ? `${t.changePct >= 0 ? '+' : ''}${t.changePct.toFixed(2)}%` : '-';
    row.appendChild(chg);

    row.appendChild(el('span', 'wl-vol', t && t.turnover != null ? short(t.turnover) : '-'));

    const del = el('button', 'wl-del');
    del.type = 'button';
    del.title = 'Remove from the list';
    del.setAttribute('aria-label', `Remove ${r.symbol}`);
    del.appendChild(lucide('x', 12));
    del.addEventListener('click', (e) => {
      e.stopPropagation();      // removing a row must not also open it
      state.rows = state.rows.filter((x) => rowKey(x) !== key);
      saveWatchlist(state.rows);
      paint();
    });
    row.appendChild(del);

    const open = () => state.opts.onOpen && state.opts.onOpen(r);
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    body.appendChild(row);
  }
}

/* A SYMBOL IS NOT UNIQUE WITHIN A VENUE: Bybit lists BTCUSD as an inverse perpetual and as a spot
   pair, and reading the price by name alone gave whichever the server happened to index last -
   the perp's row wearing spot's turnover, $21k against $248M. The market qualifies the lookup,
   and the alias only answers for a row that never recorded one. */
/* The market is part of a row's identity for the same reason: BTCUSD inverse and BTCUSD spot are
   two instruments, and a list that can only hold one of them is holding the wrong one half the
   time. */
const rowKey = (r) => `${r.venue}:${r.market || '?'}:${r.symbol}`;

function tickerFor(r) {
  const { prices, alias } = state;
  if (r.market && prices[`${r.venue}:${r.market}:${r.symbol}`]) {
    return prices[`${r.venue}:${r.market}:${r.symbol}`];
  }
  const a = alias[`${r.venue}:${r.symbol}`];
  return a ? prices[a] : null;
}

/* Decimals from the price itself. A watchlist holding BTC at 77,000 and a token at 0.00042 cannot
   use one format, and rounding the token to two places would print 0.00 for a live market. */
function decimalsFor(p) {
  const a = Math.abs(p);
  if (!Number.isFinite(a) || a === 0) return 2;
  if (a >= 1000) return 1;
  if (a >= 1) return 2;
  if (a >= 0.01) return 4;
  return 6;
}

async function refresh() {
  if (!state || state.dead) return;
  try {
    const r = await fetch('/api/tickers').then((x) => x.json());
    if (!state || state.dead || !r || !r.tickers) return;
    state.prices = r.tickers;
    state.alias = r.alias || {};
    paint();
  } catch { /* one failed poll keeps the last prices rather than blanking the list */ }
}

export function closeWatchlist() {
  if (!state) return;
  state.dead = true;
  clearInterval(state.timer);
  state.wrap.remove();
  state = null;
}
