/* FLOWS: the liquidation feed, as its own view.
 *
 * A chart answers "what is this instrument doing". This answers the other question a desk keeps a
 * second screen for: what is getting FORCED out, anywhere, right now. It is the shape of the
 * Telegram flow channels people already watch - one line per print, newest on top, the coin named
 * and the notional and the price it happened at - which is a format that survives being read out
 * of the corner of the eye while you are working on something else. That is the whole design
 * brief: nothing here is allowed to need a second look.
 *
 * It replaces the page rather than floating over it, the same as the Web directory, so a panel
 * can BE the feed - split the window and you have a chart beside a live flow, which is the layout
 * this exists for.
 *
 * The data is Bybit's `allLiquidation` stream across many symbols at once (/api/flows). One line
 * about what is NOT here, because it is the obvious question: Hyperliquid publishes no public
 * liquidation feed - its trades carry no liquidation flag and there is no such subscription - so
 * a row here is a real Bybit print rather than an inference dressed as one.
 */

import { lucide } from './icons.js';

const KEEP = 300;
const MIN_KEY = 'orderflow.flows.min.v1';
const MIN_STEPS = [0, 10_000, 50_000, 100_000, 500_000];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* $100.39K, $1.24M - the flow channels' own grammar, and the reason is legibility rather than
   taste: a column of full notionals is a column nobody can compare down. */
const money = (v) => {
  if (!Number.isFinite(v)) return '--';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  return `$${v.toFixed(0)}`;
};

/* The price is printed at the instrument's OWN resolution: $674.2352 and $0.00402608 are both
   right, and rounding either to two decimals would throw away the thing being reported. */
const priceText = (p) => {
  if (!Number.isFinite(p)) return '--';
  if (p >= 1000) return p.toLocaleString('en-US', { maximumFractionDigits: 4 });
  if (p >= 1) return String(Number(p.toFixed(4)));
  return String(Number(p.toPrecision(3)));
};

const hhmm = (ts) => {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

/** Strip the quote so the row says ZEC, not ZECUSDT - the coin is the subject of the sentence. */
const coinOf = (symbol) => String(symbol || '').replace(/(USDT|USDC|USD|PERP)$/, '') || symbol;

/* A print has no id of its own, so it is keyed on the four things that make it that print. Two
   liquidations of the same size at the same price in the same millisecond on the same side are
   indistinguishable in the feed anyway - and the alternative is what this fixes: the server seeds
   a joiner from the recorded buffer AND each room replays its own buffer to a new listener, so
   every row arrived twice. Deduping at the door is robust to both, and to a reconnect replaying
   the overlap again. */
const keyOf = (p) => `${p.ts}|${p.symbol}|${p.price}|${p.side}|${p.size}`;

let state = null;   // { host, rows, seen, list, src, min }

export function closeFlows() {
  if (!state) return;
  state.src?.close();
  state = null;
}

const loadMin = () => {
  try {
    const v = Number(localStorage.getItem(MIN_KEY));
    return MIN_STEPS.includes(v) ? v : 0;
  } catch { return 0; }
};

/**
 * Render the feed into a host element that the caller owns (the new-tab page's stage).
 * @param {HTMLElement} host
 * @param {{ onBack?: () => void }} handlers
 */
export function renderFlows(host, handlers = {}) {
  closeFlows();
  const root = el('div', 'fl-root');

  /* ---- head: what this is, what it is watching, and the one filter that matters ---- */
  const head = el('div', 'fl-head');
  if (handlers.onBack) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => { closeFlows(); handlers.onBack(); });
    head.appendChild(back);
  }
  const title = el('div', 'fl-title');
  title.appendChild(el('span', 'fl-name', 'Liquidations'));
  const status = el('span', 'fl-status', 'connecting');
  title.appendChild(status);
  head.appendChild(title);

  /* The minimum is a stepper over a fixed ladder rather than a free number: a feed you have to
     type into is a feed you stop tuning, and these five rungs are the ones that change what the
     column is FOR - everything, real, big, cascade. */
  const filter = el('div', 'fl-filter');
  filter.appendChild(el('span', 'fl-flabel', 'Min'));
  const minBtn = el('button', 'ctl fl-min');
  minBtn.type = 'button';
  filter.appendChild(minBtn);
  head.appendChild(filter);
  root.appendChild(head);

  const list = el('div', 'fl-list');
  root.appendChild(list);
  const empty = el('div', 'fl-empty', 'Waiting for the next liquidation.');
  list.appendChild(empty);

  host.appendChild(root);

  state = { host, rows: [], seen: new Set(), list, src: null, min: loadMin(), empty };

  const paintMin = () => {
    minBtn.textContent = state.min ? money(state.min) : 'Any';
  };
  minBtn.addEventListener('click', () => {
    const i = MIN_STEPS.indexOf(state.min);
    state.min = MIN_STEPS[(i + 1) % MIN_STEPS.length];
    try { localStorage.setItem(MIN_KEY, String(state.min)); } catch { /* session only */ }
    paintMin();
    repaint();
  });
  paintMin();

  /* ---- one row ----
   *
   * Reads as a sentence: a dot for the side, the coin, what happened to whom, the size and the
   * price it happened at. The dot is GREEN for a short being liquidated - forced buying, price
   * pushed up - and red for a long, which is the convention every flow channel uses and the
   * opposite of what "short = red" would suggest, so it is spelled out in the words as well as
   * the colour rather than left to the dot alone.
   */
  const rowEl = (p) => {
    const big = p.usd >= 1_000_000;
    const row = el('div', `fl-row ${p.side === 'short' ? 'up' : 'down'}${big ? ' big' : ''}`);
    row.appendChild(el('span', 'fl-dot'));
    row.appendChild(el('span', 'fl-coin', coinOf(p.symbol)));
    row.appendChild(el('span', 'fl-what', `Liquidated ${p.side === 'short' ? 'Short' : 'Long'}`));
    row.appendChild(el('span', 'fl-size', money(p.usd)));
    row.appendChild(el('span', 'fl-at', 'at'));
    row.appendChild(el('span', 'fl-price', priceText(p.price)));
    row.appendChild(el('span', 'fl-time', hhmm(p.ts)));
    return row;
  };

  function repaint() {
    const shown = state.rows.filter((p) => p.usd >= state.min);
    state.list.textContent = '';
    if (!shown.length) {
      state.list.appendChild(state.empty);
      return;
    }
    // newest first: a feed is read from the top, and the eye should not have to travel to find now
    for (let i = shown.length - 1; i >= 0; i--) state.list.appendChild(rowEl(shown[i]));
  }

  function add(batch) {
    if (!Array.isArray(batch) || !batch.length) return;
    let added = 0;
    for (const p of batch) {
      if (!p || !Number.isFinite(p.usd)) continue;
      const k = keyOf(p);
      if (state.seen.has(k)) continue;
      state.seen.add(k);
      state.rows.push(p);
      added++;
    }
    if (!added) return;
    state.rows.sort((a, b) => a.ts - b.ts);
    if (state.rows.length > KEEP) {
      for (const gone of state.rows.splice(0, state.rows.length - KEEP)) state.seen.delete(keyOf(gone));
    }
    repaint();
  }

  const src = new EventSource('/api/flows');
  state.src = src;
  src.addEventListener('symbols', (ev) => {
    let list2 = [];
    try { list2 = JSON.parse(ev.data); } catch { return; }
    status.textContent = `${list2.length} markets`;
    status.classList.add('on');
  });
  src.onmessage = (ev) => {
    let batch;
    try { batch = JSON.parse(ev.data); } catch { return; }
    add(batch);
  };
  src.onerror = () => {
    status.textContent = 'reconnecting';
    status.classList.remove('on');
  };
}
