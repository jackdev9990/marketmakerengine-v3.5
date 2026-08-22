/* The Liquidation Map - the HyperDiscipline heatmap, ported 1:1, as a full view.
 *
 * This was a floating window drawing bars out of the right edge; the owner's verdict was "very
 * far off - copy it 1:1", and the reference is his own HyperDiscipline build, whose canvas code
 * this file now follows line for line. The look that build settled on, in its own words: clean
 * flat horizontal lines, red longs below and green shorts above, thickness and opacity by
 * notional - the old Hyperdash style, not the CoinGlass glow. It hand-rolled the canvas for one
 * reason that still holds: liquidation levels sit 30-90% away from price, and no chart library
 * will scale its price axis to show them, so the axis here fits the candles UNION the central
 * 96% of liq notional and both are always on screen.
 *
 * And it is a VIEW now, not a window: it takes the new-tab stage the way Flows does, so the map
 * fills the panel and earns real split-screen - chart on one side, the map on the other. What
 * the reference could not do, this keeps from the first port: click any level and the drill-in
 * shows WHOSE it is, straight through to the wallet inspector.
 */

import { lucide } from './icons.js';
/* THE CHART'S OWN CANDLE, not a second implementation of one. This drew its own wick-and-body with
   its own two colours, which is why it never looked like the chart the owner spends his day in -
   different proportions, different palette, no candle MODE at all. drawCandle is what app.js calls
   for every bar it paints, and PALETTE is module state that app.js has already applied the user's
   theme to, so importing them here means this pane inherits both by construction. */
import { drawCandle, PALETTE } from './draw.js';
import { openLiqLevel, profileCanvas } from './liqmap-panel.js';
import { openWallet } from './wallet-window.js';

const REFRESH_MS = 20_000;

/* The reference's exact constants. */
const PRICE_AXIS_W = 62;
const TIME_AXIS_H = 22;
const TOP_PAD = 10;
const RED = '#ff7a8a';    // long liqs, below the mark
const GREEN = '#4ade80';  // short liqs, above

const DAY = 86_400_000;
const TF_OPTS = [
  { id: '5m', res: '5m', lookbackMs: 1.5 * DAY },
  { id: '15m', res: '15m', lookbackMs: 4 * DAY },
  { id: '1h', res: '1h', lookbackMs: 12 * DAY },
  { id: '4h', res: '4h', lookbackMs: 45 * DAY },
  { id: '1d', res: '1d', lookbackMs: 240 * DAY },
];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const clampN = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

const fmtUsd = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B`
  : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}k`);

const fmtPx = (n) => {
  if (!Number.isFinite(n)) return '--';
  const dp = n >= 1000 ? 0 : n >= 1 ? 2 : 5;
  return n.toLocaleString('en-US', { maximumFractionDigits: dp });
};

function hexA(hex, a) {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtAxisDate(ms) {
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/* The reference's price fit: candles UNION the central 96% of liq notional (2% of notional
   trimmed off each tail, so one far-out whale cannot flatten the map) UNION the mark, 4% pad. */
/* A liquidation price this far from the mark is not a liquidation price.
 *
 * Hyperliquid reports a `liquidationPx` per position and some of them are nonsense - BTC's map
 * carries a bucket at 163 BILLION against a mark of 77,000. One row like that is enough to defeat
 * a trim-by-weight, because the trim walks in from the ends by notional and a garbage row can
 * carry real notional. It set the top of the axis, the whole map was drawn into the bottom
 * fortieth of the canvas, and the price path flattened into a single white line - which is exactly
 * what a chart looks like when its scale has been hijacked by one bad number.
 *
 * Twenty times either way is far past any real liquidation and nowhere near 2,000,000x. */
const SANE_MULT = 20;
export function saneBuckets(buckets, mark) {
  if (!Number.isFinite(mark) || mark <= 0) return buckets;
  return buckets.filter((b) => Number.isFinite(b.price) && b.price > mark / SANE_MULT && b.price < mark * SANE_MULT);
}

/* How far from the mark the DEFAULT view reaches. The levels genuinely run to -64%/+78% on BTC, and
 * showing all of it means price moves a couple of pixels - the band has to be readable first and
 * complete second, because the far tail is what the cumulative panel is for. Stretch and pan reach
 * the rest, and Reset comes back here.
 *
 * TIGHTENED from 0.28. At plus and minus twenty-eight per cent the price action occupied about a
 * third of the pane and the candles were a thin ribbon through the middle - which is what "not the
 * same chart" meant. Fifteen puts the candles across roughly two thirds of it while still carrying
 * the dense part of the ladder above and below, and the floor below never crops the candles
 * whatever this is set to. */
const DEFAULT_AWAY = 0.15;

function fitPriceRange(candles, buckets, mark) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of candles) {
    if (c.l < lo) lo = c.l;
    if (c.h > hi) hi = c.h;
  }
  const rows = saneBuckets(buckets, mark)
    .map((b) => ({ price: b.price, n: (b.longNotional || 0) + (b.shortNotional || 0) }))
    .filter((b) => Number.isFinite(b.price) && b.n > 0)
    .sort((a, b) => a.price - b.price);
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (total > 0) {
    /* A tenth from each end rather than a fiftieth. At 2% the band still reached -90%/+175%,
       because the notional really is spread that wide; the trim has to be strong enough to
       describe where the WEIGHT is. */
    const lim = total * 0.10;
    let acc = 0;
    let loIdx = 0;
    let hiIdx = rows.length - 1;
    for (let i = 0; i < rows.length; i++) { acc += rows[i].n; if (acc >= lim) { loIdx = i; break; } }
    acc = 0;
    for (let i = rows.length - 1; i >= 0; i--) { acc += rows[i].n; if (acc >= lim) { hiIdx = i; break; } }
    lo = Math.min(lo, rows[loIdx].price);
    hi = Math.max(hi, rows[hiIdx].price);
  }
  if (Number.isFinite(mark) && mark > 0) {
    lo = Math.min(lo, mark);
    hi = Math.max(hi, mark);
    /* Never open wider than the default reach - but never crop the candles either. The price
       action is the thing the levels are read AGAINST; a band that hides it is not a chart. */
    let cLo = Infinity;
    let cHi = -Infinity;
    for (const c of candles) { if (c.l < cLo) cLo = c.l; if (c.h > cHi) cHi = c.h; }
    const capLo = Math.min(mark * (1 - DEFAULT_AWAY), Number.isFinite(cLo) ? cLo : Infinity);
    const capHi = Math.max(mark * (1 + DEFAULT_AWAY), Number.isFinite(cHi) ? cHi : -Infinity);
    lo = Math.max(lo, capLo);
    hi = Math.min(hi, capHi);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi) return null;
  const pad = (hi - lo) * 0.04;
  return [Math.max(0, lo - pad), hi + pad];
}

/* ------------------------------------------------------------------ state */

let st = null; // the whole live view; null when closed

/* One map per mount - see the note in flows-view. `st` stays for the single-tab path that every
   handler in this module already closes over; the set is what lets a caller with no handle sweep,
   and what will let the grid hold two maps at once. */
const live = new Set();

export function closeLiqmapView() {
  for (const inst of [...live]) inst.destroy();
  if (!st) return;
  clearInterval(st.timer);
  st.ro?.disconnect();
  st.root.remove();
  st = null;
}

export function renderLiqmap(host, handlers = {}) {
  closeLiqmapView();
  const root = el('div', 'lv-root');
  host.appendChild(root);

  st = {
    root,
    coin: handlers.coin ? String(handlers.coin).toUpperCase() : (st?.coin || 'BTC'),
    coins: [],
    m: null,
    candles: [],
    mode: 'wall',   // 'wall' (the live map) | 'heat' (the archive as time x price)
    history: null,  // { snapshots } once loaded for the current coin
    heatView: null, // { i0, i1 } visible snapshot-index window; null = everything
    tf: '1h',
    view: null,        // { t0, t1 } ms, null = full
    priceZoom: 1,
    priceOff: 0,
    hover: null,
    drag: null,
    priceDrag: null,
    geom: null,
    timer: 0,
    /* null = not read yet; { empty: true } = read and there are none. The panel says different
       things for those two and must be able to tell them apart. */
    stops: null,
    ro: null,
  };

  /* ---- head: back, name, coin search + pills, tracked count ---- */
  const head = el('div', 'lv-head');
  if (handlers.onBack) {
    const back = el('button', 'newtab-back');
    back.type = 'button';
    back.appendChild(lucide('chevronLeft', 14));
    back.appendChild(el('span', null, 'Back'));
    back.addEventListener('click', () => { closeLiqmapView(); handlers.onBack(); });
    head.appendChild(back);
  }
  const title = el('div', 'lv-title');
  title.appendChild(el('span', 'lv-name', 'Liquidation Map'));
  const status = el('span', 'lv-status', '');
  /* ONE place decides what this says. It was set only inside loadMap, so switching tabs left the
     other tab's sentence sitting over the panel until the next twenty-second refresh. */
  const syncStatus = () => {
    status.textContent = st.mode === 'stops'
      ? (st.stops && !st.stops.empty
        ? `Hyperliquid - ${st.stops.walletCount} account${st.stops.walletCount === 1 ? '' : 's'} with resting stops`
        : 'Hyperliquid - resting stops')
      : (st.m ? `Hyperliquid - ${st.m.whaleCount} accounts tracked` : '');
  };
  title.appendChild(status);
  head.appendChild(title);

  const wrap = el('span', 'im-searchwrap lv-search');
  wrap.appendChild(lucide('search', 14));
  const inp = el('input', 'search im-search');
  inp.placeholder = 'Coin';
  wrap.appendChild(inp);
  head.appendChild(wrap);
  const pillrow = el('span', 'lv-pills');
  head.appendChild(pillrow);
  root.appendChild(head);

  /* ---- body: the map canvas with its overlays, and the wallet board beside it ---- */
  const body = el('div', 'lv-body');
  const stage = el('div', 'lv-stage');
  const cv = document.createElement('canvas');
  cv.className = 'lv-canvas';
  stage.appendChild(cv);

  /* Wall or Heatmap: the live map answers "where are the walls NOW"; the heat view answers
     "which walls did price walk into" - the archive the server has been writing every five
     minutes since the sweep began, drawn as time x price. */
  const moderow = el('div', 'lv-moderow');
  /* The words follow the owner's, and the reference's. The liquidation chart he asks for by name
     - levels drawn across the plot with price on top - is what HyperDiscipline called the HEATMAP,
     so that is what the tab says. The other view is the recorded sweep played back over time,
     which is a history, and calling THAT the heatmap is what sent him to the wrong tab. */
  /* STOPS is the third: where traders have said they will get out, against the other two, which
     say where the venue will do it for them. The reference carries it as a sibling tab and it is
     the same question asked one step earlier, so it sits beside them rather than in a window. */
  for (const m of [['wall', 'Heatmap'], ['heat', 'History'], ['stops', 'Stops']]) {
    const b = el('button', 'lv-tf' + (st.mode === m[0] ? ' on' : ''), m[1]);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (st.mode === m[0]) return;
      st.mode = m[0];
      for (const x of moderow.children) x.classList.toggle('on', x.textContent === m[1]);
      tfrow.hidden = st.mode === 'heat';
      if (st.mode === 'heat' && !st.history) loadHistory();
      if (st.mode === 'stops' && !st.stops) loadStops();
      render();
      paintSide();
      syncStatus();
    });
    moderow.appendChild(b);
  }
  /* ONE ROW HOLDS BOTH. They were positioned independently, the mode tabs at left:8 and the
     timeframes at a hard-coded left:138 - which is the width two mode tabs happened to occupy. A
     third tab overflowed under the timeframe pills, and because the pills sit on top they SWALLOWED
     the click: the Stops tab rendered perfectly and could not be pressed. A flex row with a gap
     cannot develop that problem again whatever either group grows to hold. */
  const toprow = el('div', 'lv-toprow');
  toprow.appendChild(moderow);
  stage.appendChild(toprow);

  // timeframe row, top-left on the plot - the reference's own placement
  const tfrow = el('div', 'lv-tfrow');
  for (const o of TF_OPTS) {
    const b = el('button', 'lv-tf' + (o.id === st.tf ? ' on' : ''), o.id);
    b.type = 'button';
    b.addEventListener('click', () => {
      st.tf = o.id;
      st.view = null;
      st.priceZoom = 1;
      st.priceOff = 0;
      for (const x of tfrow.children) x.classList.toggle('on', x === b);
      loadCandles();
    });
    tfrow.appendChild(b);
  }
  toprow.appendChild(tfrow);

  const reset = el('button', 'lv-reset', 'Reset');
  reset.type = 'button';
  reset.hidden = true;
  reset.addEventListener('click', () => {
    st.view = null;
    st.priceZoom = 1;
    st.priceOff = 0;
    st.heatView = null;
    render();
  });
  stage.appendChild(reset);

  const card = el('div', 'lv-card');
  card.hidden = true;
  stage.appendChild(card);

  body.appendChild(stage);

  const side = el('div', 'lv-side');
  body.appendChild(side);
  root.appendChild(body);

  /* ------------------------------------------------------------- painting */

  /* Hyperliquid's HIP-3 builder dexes namespace their assets - the S&P index arrives as
     "xyz:SP500", crude as "xyz:CL". The prefix names the dex that lists it, which is not what a
     chip is for, so the ticker shows and the full id stays on the control for anyone who needs
     it. Same rule the reference build used. */
  const dispTicker = (c) => (c && String(c).includes(':') ? String(c).split(':').slice(1).join(':') : c);

  const paintPills = (needle) => {
    pillrow.innerHTML = '';
    const q = (needle || '').trim().toUpperCase();
    const list = st.coins.filter((c) => !q || c.includes(q));
    for (const c of [st.coin, ...list.filter((c2) => c2 !== st.coin)].slice(0, 12)) {
      const b = el('button', 'ip-pill' + (c === st.coin ? ' on' : ''), dispTicker(c));
      if (c !== dispTicker(c)) b.title = c;
      b.addEventListener('click', () => {
        st.coin = c;
        st.view = null;
        st.priceZoom = 1;
        st.priceOff = 0;
        st.history = null;
        st.heatCache = null;
        st.stops = null;
        loadMap();
        loadCandles();
        if (st.mode === 'heat') loadHistory();
        if (st.mode === 'stops') loadStops();
        paintPills(inp.value);
      });
      pillrow.appendChild(b);
    }
  };
  inp.addEventListener('input', () => paintPills(inp.value));
  /* Enter commits the first match - a search you can only click out of is half a control. */
  inp.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const q = inp.value.trim().toUpperCase();
    const hit = st.coins.find((c) => c === q) || st.coins.find((c) => c.includes(q));
    if (!hit) return;
    st.coin = hit;
    st.view = null;
    st.priceZoom = 1;
    st.priceOff = 0;
    st.history = null;
    st.heatCache = null;
    st.stops = null;
    inp.value = '';
    loadMap();
    loadCandles();
    if (st.mode === 'heat') loadHistory();
    if (st.mode === 'stops') loadStops();
    paintPills('');
  });

  /* THE SIDE PANEL, PORTED FROM LiqSidePanel.jsx.
   *
   * What stood here was ours, not the reference's: a cumulative profile, a Totals row and one
   * merged "Largest positions" list. HyperDiscipline's panel is a different object and the owner
   * asked for that one - the total, then ONE split bar carrying the long/short share, then the two
   * sides as SEPARATE ranked lists. The split bar is the point: two stacked bars make you compare
   * lengths, one divided bar shows the balance in a single glance, which is the question.
   *
   * The rows are its rows too: what they hold and where it goes, in white, over the wallet in
   * small grey; the notional and a tinted distance chip on the right. Five a side, the rest behind
   * a toggle, because a ranked list nobody scrolls is a list of five. */
  const LIQ_PREVIEW = 5;
  const dispCoin = (c) => (c && String(c).includes(':') ? String(c).split(':').slice(1).join(':') : c || '');
  const szText = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
  const pxText = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 1 ? v.toFixed(2) : v.toPrecision(5));

  const liqList = (rows, mark, coin) => {
    const wrap = el('div', 'lvs-list');
    if (!rows.length) {
      wrap.appendChild(el('div', 'lvs-none', 'No tracked liquidations on this side.'));
      return wrap;
    }
    let expanded = false;
    const paint = () => {
      wrap.innerHTML = '';
      for (const r of (expanded ? rows : rows.slice(0, LIQ_PREVIEW))) {
        const row = el('button', 'lvs-row');
        row.type = 'button';
        row.title = 'Open wallet inspector';
        row.addEventListener('click', () => openWallet(r.address));

        const left = el('span', 'lvs-left');
        const sz = r.liqPx ? r.notional / r.liqPx : null;
        const lead = el('span', 'lvs-sz');
        lead.appendChild(el('span', null, sz != null ? `${szText(sz)} ${dispCoin(coin)}` : '--'));
        lead.appendChild(el('span', 'lvs-at', sz != null ? ` @ ${pxText(r.liqPx)}` : ''));
        left.appendChild(lead);
        left.appendChild(el('span', 'lvs-addr', `${r.address.slice(0, 6)}…${r.address.slice(-4)}`));
        row.appendChild(left);

        const right = el('span', 'lvs-right');
        right.appendChild(el('span', 'lvs-usd', fmtUsd(r.notional)));
        if (Number.isFinite(mark) && mark > 0) {
          const away = ((r.liqPx - mark) / mark) * 100;
          right.appendChild(el('span', `lvs-away ${r.side}`,
            `${away >= 0 ? '+' : ''}${away.toFixed(Math.abs(away) >= 10 ? 0 : 1)}%`));
        }
        row.appendChild(right);
        wrap.appendChild(row);
      }
      if (rows.length > LIQ_PREVIEW) {
        const more = el('button', 'lvs-more', expanded ? 'Show less' : `Show ${rows.length - LIQ_PREVIEW} more`);
        more.type = 'button';
        more.addEventListener('click', () => { expanded = !expanded; paint(); });
        wrap.appendChild(more);
      }
    };
    paint();
    return wrap;
  };

  /* The stop list. Same row as the liquidation list - what it holds and where it goes over the
     wallet, notional and distance on the right - because it is the same act of reading, and two
     lists that answer the same shape of question should not need to be learned twice. The size
     comes from the order itself rather than being divided out of a notional, which is the one real
     difference: a stop states its own size. */
  const stopList = (rows, mark, coin) => {
    const wrap = el('div', 'lvs-list');
    if (!rows.length) {
      wrap.appendChild(el('div', 'lvs-none', 'No tracked stops on this side.'));
      return wrap;
    }
    let expanded = false;
    const paint = () => {
      wrap.innerHTML = '';
      for (const r of (expanded ? rows : rows.slice(0, LIQ_PREVIEW))) {
        const row = el('button', 'lvs-row');
        row.type = 'button';
        row.title = 'Open wallet inspector';
        row.addEventListener('click', () => openWallet(r.address));

        const left = el('span', 'lvs-left');
        const lead = el('span', 'lvs-sz');
        lead.appendChild(el('span', null, `${szText(r.sz)} ${dispCoin(coin)}`));
        lead.appendChild(el('span', 'lvs-at', ` @ ${pxText(r.triggerPx)}`));
        left.appendChild(lead);
        left.appendChild(el('span', 'lvs-addr', `${r.address.slice(0, 6)}…${r.address.slice(-4)}`));
        row.appendChild(left);

        const right = el('span', 'lvs-right');
        right.appendChild(el('span', 'lvs-usd', fmtUsd(r.notional)));
        if (Number.isFinite(mark) && mark > 0) {
          const away = ((r.triggerPx - mark) / mark) * 100;
          /* The chip's tint follows the DIRECTION, matching the bars and the totals above: a sell
             stop is the red side, a buy stop the green one, on every element. */
          right.appendChild(el('span', `lvs-away ${r.side === 'sell' ? 'down' : 'up'}`,
            `${away >= 0 ? '+' : ''}${away.toFixed(Math.abs(away) >= 10 ? 0 : 1)}%`));
        }
        row.appendChild(right);
        wrap.appendChild(row);
      }
      if (rows.length > LIQ_PREVIEW) {
        const more = el('button', 'lvs-more', expanded ? 'Show less' : `Show ${rows.length - LIQ_PREVIEW} more`);
        more.type = 'button';
        more.addEventListener('click', () => { expanded = !expanded; paint(); });
        wrap.appendChild(more);
      }
    };
    paint();
    return wrap;
  };

  const paintStopsSide = () => {
    const m = st.stops;
    if (!m) {
      side.appendChild(el('div', 'lvs-msg', 'Reading resting stops…'));
      return;
    }
    const buyUsd = m.buy?.notional || 0;
    const sellUsd = m.sell?.notional || 0;
    if (!buyUsd && !sellUsd) {
      side.appendChild(el('div', 'lvs-msg',
        `No resting stops tracked on ${dispCoin(st.coin)} yet.`));
      side.appendChild(el('div', 'lm-note',
        'Stops are read from the accounts the sweep is already visiting, and only from those '
        + 'holding a position. They are a far thinner dataset than liquidations - most coins carry '
        + 'a handful and a full pass of the board takes about twelve minutes.'));
      return;
    }

    side.appendChild(el('div', 'lvs-section first', 'Total Stop Orders'));
    const totalUsd = buyUsd + sellUsd || 1;
    const sideRow = (label, arrow, tot, cls) => {
      const wrap = el('div', 'lvs-trow');
      const top = el('div', 'lvs-tline');
      const name = el('span', `lvs-tname ${cls}`);
      name.appendChild(el('span', 'lvs-arrow', arrow));
      name.appendChild(el('span', null, label));
      top.appendChild(name);
      const amt = tot.sz || 0;
      top.appendChild(el('span', 'lvs-tsize',
        `${amt >= 1000 ? Math.round(amt).toLocaleString('en-US') : amt.toFixed(2)} ${dispCoin(st.coin)}`));
      wrap.appendChild(top);
      const sub = el('div', 'lvs-tsub');
      sub.appendChild(el('span', null, `${tot.orders} order${tot.orders === 1 ? '' : 's'}`));
      sub.appendChild(el('span', 'lvs-tusd', fmtUsd(tot.notional || 0)));
      wrap.appendChild(sub);
      const bar = el('div', 'lvs-tbar');
      const fill = el('div', `lvs-tfill ${cls}`);
      fill.style.width = `${Math.max(2, ((tot.notional || 0) / totalUsd) * 100)}%`;
      bar.appendChild(fill);
      wrap.appendChild(bar);
      return wrap;
    };
    /* Buy stops arm ABOVE and sell stops BELOW, so the arrows point the way price has to travel to
       reach them - the same reading as the Longs/Shorts rows on the other tab. */
    side.appendChild(sideRow('Buy Stops', '↗', m.buy || { orders: 0, sz: 0, notional: 0 }, 'up'));
    side.appendChild(sideRow('Sell Stops', '↘', m.sell || { orders: 0, sz: 0, notional: 0 }, 'down'));

    const bySize = (a, b) => (Number(b.notional) || 0) - (Number(a.notional) || 0);
    const mk = st.m?.mark ?? m.mark;
    side.appendChild(el('div', 'lvs-section', 'Top Buy Stops'));
    side.appendChild(stopList([...(m.topBuy || [])].sort(bySize), mk, st.coin));
    side.appendChild(el('div', 'lvs-section', 'Top Sell Stops'));
    side.appendChild(stopList([...(m.topSell || [])].sort(bySize), mk, st.coin));

    side.appendChild(el('div', 'lm-note',
      'A sell stop sits below price and fires as forced selling; a buy stop sits above and fires as '
      + 'forced buying. Take-profit orders are excluded - they rest on the opposite side and would '
      + 'cancel the picture out.'));
  };

  /* WHICH MAP THE CANVAS IS SHOWING - asked in one place, because three separate readers of it
   * disagreeing is precisely how a hover card ends up describing the other tab's data.
   *
   * STOPS reuse this canvas whole: same price axis, same candles, same bars from the wall. They are
   * the same KIND of thing drawn from a different source - resting size at a price that fires
   * without anyone deciding to send it - so only the bucket source changes, and the sides map onto
   * the liq map's colours by meaning rather than by convention. A SELL stop arms below the mark and
   * is forced selling, which is what a long liquidation is, so it takes the long side's red; a BUY
   * stop arms above and is forced buying, the short side's green. Anything else would paint the
   * same event two colours on two tabs. */
  const activeMap = () => (st.mode === 'stops' ? st.stops : st.m);
  const activeBuckets = () => {
    const m = activeMap();
    if (st.mode !== 'stops') return m?.buckets || [];
    return (m?.buckets || []).map((b) => ({
      price: b.price,
      longNotional: b.sellNotional || 0,
      shortNotional: b.buyNotional || 0,
      count: b.count,
    }));
  };

  const paintSide = () => {
    side.innerHTML = '';
    if (st.mode === 'stops') return paintStopsSide();
    const m = st.m;
    if (!m) {
      side.appendChild(el('div', 'lvs-msg', `No liquidation map for ${dispCoin(st.coin)} yet - the index is still building this market.`));
      return;
    }
    let longUsd = 0;
    let shortUsd = 0;
    for (const b of m.buckets) {
      longUsd += b.longNotional;
      shortUsd += b.shortNotional;
    }

    /* TWO ROWS, NOT ONE DIVIDED BAR.
     *
     * The single split bar was HyperDiscipline's own arrangement and it is not what the reference
     * he is comparing against does. Hyperdash gives each side a row of its own: an arrow and the
     * side name, the size in COIN on the right, the count of liquidations underneath on the left
     * and the dollar value underneath on the right, then a bar carrying that side's share. A split
     * bar answers "which side is bigger"; two rows answer "how much, how many, and how far" -
     * which is three questions, and they are the ones being asked. */
    side.appendChild(el('div', 'lvs-section first', 'Total Liquidations'));
    const totalUsd = longUsd + shortUsd || 1;
    const sideRow = (label, arrow, usdVal, rows, cls) => {
      const wrap = el('div', 'lvs-trow');
      const top = el('div', 'lvs-tline');
      const name = el('span', `lvs-tname ${cls}`);
      name.appendChild(el('span', 'lvs-arrow', arrow));
      name.appendChild(el('span', null, label));
      top.appendChild(name);
      const coinAmt = rows.reduce((n, r) => n + (r.liqPx > 0 ? r.notional / r.liqPx : 0), 0);
      top.appendChild(el('span', 'lvs-tsize', `${coinAmt >= 1000 ? Math.round(coinAmt).toLocaleString('en-US') : coinAmt.toFixed(2)} ${dispCoin(st.coin)}`));
      wrap.appendChild(top);
      const sub = el('div', 'lvs-tsub');
      sub.appendChild(el('span', null, `${rows.length} liquidation${rows.length === 1 ? '' : 's'}`));
      sub.appendChild(el('span', 'lvs-tusd', fmtUsd(usdVal)));
      wrap.appendChild(sub);
      const bar = el('div', 'lvs-tbar');
      const fill = el('div', `lvs-tfill ${cls}`);
      fill.style.width = `${Math.max(2, (usdVal / totalUsd) * 100)}%`;
      bar.appendChild(fill);
      wrap.appendChild(bar);
      return wrap;
    };
    side.appendChild(sideRow('Longs', '↗', longUsd, m.topLong || [], 'long'));
    side.appendChild(sideRow('Shorts', '↘', shortUsd, m.topShort || [], 'short'));

    const bySize = (a, b) => (Number(b.notional) || 0) - (Number(a.notional) || 0);
    side.appendChild(el('div', 'lvs-section', 'Top Long Liquidations'));
    side.appendChild(liqList([...(m.topLong || [])].sort(bySize), m.mark, st.coin));
    side.appendChild(el('div', 'lvs-section', 'Top Short Liquidations'));
    side.appendChild(liqList([...(m.topShort || [])].sort(bySize), m.mark, st.coin));

    side.appendChild(el('div', 'lm-note',
      'Longs liquidate below price as forced selling, shorts above as forced buying. '
      + 'Click a line on the map to see whose it is.'));
  };

  /* The stop map for this coin.
   *
   * A 404 is ORDINARY here in a way it is not for the liq map: stops are a far thinner dataset -
   * a few hundred orders across the whole board - and plenty of coins carry positions without a
   * single resting stop. So a miss sets an empty marker rather than leaving null, and the panel
   * says "none tracked" instead of "still loading", which are different claims and only one of
   * them is true. */
  const loadStops = async () => {
    if (!st) return;
    const coin = st.coin;
    try {
      const r = await fetch(`/api/stops?coin=${encodeURIComponent(coin)}`);
      const d = r.ok ? await r.json() : null;
      if (!st || st.coin !== coin) return;   // the coin changed while this was in flight
      st.stops = d && Array.isArray(d.buckets) ? d : { empty: true, buckets: [], topBuy: [], topSell: [] };
      render();
      paintSide();
      syncStatus();
    } catch {
      if (st && st.coin === coin) {
        st.stops = { empty: true, buckets: [], topBuy: [], topSell: [] };
        render();
        paintSide();
      }
    }
  };

  const loadHistory = async () => {
    if (!st) return;
    try {
      const r = await fetch(`/api/liqmap/history?coin=${encodeURIComponent(st.coin)}`
        + `&from=${new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)}`
        + `&to=${new Date().toISOString().slice(0, 10)}`);
      const d = r.ok ? await r.json() : null;
      if (!st) return;
      st.history = d && Array.isArray(d.snapshots) && d.snapshots.length ? d : null;
      st.heatCache = null;
      render();
    } catch {
      if (st) { st.history = null; render(); }
    }
  };

  /* The archive as a surface: x is snapshot time, y is price, ink is notional. Drawn once per
     data load into an offscreen canvas at grid resolution - one cell per snapshot-bucket - and
     blitted scaled, which keeps repaint free and the cells honestly blocky. Normalised against
     the 95th percentile so one whale cannot fade the whole field. */
  const renderHeat = (ctx, w, h) => {
    const snaps = st.history?.snapshots || [];
    if (!snaps.length) {
      ctx.fillStyle = 'rgba(154,160,178,0.9)';
      ctx.font = '12px Inter, system-ui';
      ctx.fillText(st.history === null ? 'No archive for this coin yet - the sweep writes one snapshot every five minutes.' : 'Loading the archive…', 16, 28);
      return;
    }
    const plotW = w - PRICE_AXIS_W;
    const plotH = h - TIME_AXIS_H - TOP_PAD;
    // price band: union of central-96%-by-notional across snapshots, plus every mark
    let lo = Infinity;
    let hi = -Infinity;
    const vals = [];
    for (const sn of snaps) {
      if (Number.isFinite(sn.mark) && sn.mark > 0) { lo = Math.min(lo, sn.mark); hi = Math.max(hi, sn.mark); }
      for (const b of sn.buckets) vals.push(b[1] + b[2]);
    }
    vals.sort((a, b) => a - b);
    const p95 = vals[Math.floor(vals.length * 0.95)] || 1;
    /* PASS THE MARK. Without it the sanity filter and the band cap in fitPriceRange both sit out -
       they are guarded on a finite mark - so the heatmap inherited the raw spread that the wall
       view had just been fixed for, and its price path flattened into the same white line. The
       newest snapshot's mark is the right one to measure against. */
    let hMark = null;
    for (let i = snaps.length - 1; i >= 0 && hMark == null; i--) {
      if (Number.isFinite(snaps[i].mark) && snaps[i].mark > 0) hMark = snaps[i].mark;
    }
    const fit = fitPriceRange([], snaps.flatMap((sn) => sn.buckets.map((b) => ({ price: b[0], longNotional: b[1], shortNotional: b[2] }))), hMark);
    if (fit) { lo = fit[0]; hi = fit[1]; }
    /* The mark's own path is the story line through the field, so every point of it stays on
       screen even where price ran past the capped band. */
    for (const sn of snaps) {
      if (!Number.isFinite(sn.mark) || sn.mark <= 0) continue;
      if (sn.mark < lo) lo = sn.mark;
      if (sn.mark > hi) hi = sn.mark;
    }
    if (!Number.isFinite(lo) || lo >= hi) return;
    const i0 = st.heatView ? st.heatView.i0 : 0;
    const i1 = st.heatView ? st.heatView.i1 : snaps.length - 1;
    const t0 = snaps[Math.max(0, Math.floor(i0))].t;
    const t1 = snaps[Math.min(snaps.length - 1, Math.ceil(i1))].t || t0 + 1;
    const yOf = (pr) => TOP_PAD + (1 - (pr - lo) / (hi - lo)) * plotH;
    const xOf = (ms) => ((ms - t0) / Math.max(1, t1 - t0)) * plotW;

    if (st.heatCache && (st.heatCache.lo !== lo || st.heatCache.hi !== hi)) st.heatCache = null;
    if (!st.heatCache) {
      const off = document.createElement('canvas');
      off.width = Math.max(2, snaps.length);
      // one row per bucketSize step across the band
      const step = snaps[0].bucketSize || (hi - lo) / 200;
      const rows = Math.max(2, Math.min(600, Math.round((hi - lo) / step)));
      off.height = rows;
      const octx = off.getContext('2d');
      for (let i = 0; i < snaps.length; i++) {
        for (const b of snaps[i].buckets) {
          const v = (b[1] + b[2]) / p95;
          if (v <= 0) continue;
          const ri = Math.round((1 - (b[0] - lo) / (hi - lo)) * (rows - 1));
          if (ri < 0 || ri >= rows) continue;
          /* two-stop ramp in the house's own inks: OI blue into POC amber for the loudest */
          const a = Math.min(1, 0.12 + v * 0.7);
          octx.fillStyle = v > 0.85 ? `rgba(245,196,81,${Math.min(1, a)})` : `rgba(63,127,212,${a})`;
          octx.fillRect(i, ri, 1, 1);
        }
      }
      st.heatCache = { off, lo, hi, t0, t1 };
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(st.heatCache.off,
      i0, 0, Math.max(1, i1 - i0), st.heatCache.off.height,
      0, TOP_PAD, plotW, plotH);

    // the mark's path through the field - the story line
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let started = false;
    for (const sn of snaps) {
      if (!Number.isFinite(sn.mark) || sn.mark <= 0) continue;
      const x = xOf(sn.t);
      const y = yOf(sn.mark);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // axes in the same grammar as the wall view
    ctx.font = '10px Inter, system-ui';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (let i = 0; i <= 6; i++) {
      const pr = hi - ((hi - lo) * i) / 6;
      const y = TOP_PAD + (plotH * i) / 6;
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(154,160,178,0.9)';
      ctx.fillText(fmtPx(pr), plotW + 7, y);
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 5; i++) {
      const ms = t0 + ((t1 - t0) * i) / 5;
      const dte = new Date(ms);
      const lbl = `${String(dte.getUTCHours()).padStart(2, '0')}:${String(dte.getUTCMinutes()).padStart(2, '0')}`;
      ctx.fillText(lbl, Math.min(Math.max(xOf(ms), 20), plotW - 20), h - TIME_AXIS_H / 2);
    }
    // hover readout: level + sides at the pointed snapshot
    if (st.hover && st.hover.x <= plotW) {
      const si = Math.max(0, Math.min(snaps.length - 1, Math.round(i0 + (st.hover.x / plotW) * Math.max(1, i1 - i0))));
      const sn = snaps[si];
      const pr = lo + (1 - (st.hover.y - TOP_PAD) / plotH) * (hi - lo);
      let best = null;
      for (const b of sn.buckets) if (!best || Math.abs(b[0] - pr) < Math.abs(best[0] - pr)) best = b;
      if (best && Math.abs(yOf(best[0]) - st.hover.y) < 14) {
        const dte = new Date(sn.t);
        const when = `${String(dte.getUTCHours()).padStart(2, '0')}:${String(dte.getUTCMinutes()).padStart(2, '0')}`;
        const text = `$${fmtPx(best[0])}  L ${fmtUsd(best[1])}  S ${fmtUsd(best[2])}  ·  ${when}`;
        ctx.font = '600 11px Inter, system-ui';
        const tw = ctx.measureText(text).width;
        const bx = Math.min(st.hover.x + 12, plotW - tw - 16);
        ctx.fillStyle = 'rgba(20,24,34,0.92)';
        ctx.fillRect(bx - 6, st.hover.y - 24, tw + 12, 18);
        ctx.fillStyle = '#e4e1e9';
        ctx.textAlign = 'left';
        ctx.fillText(text, bx, st.hover.y - 15);
      }
    }
  };

  /* The render, following the reference top to bottom: heat lines, price on top, mark,
     axes, crosshair. */
  /* ONE REDRAW PER FRAME.
   *
   * render() was called straight from pointermove, which fires far faster than the screen
   * refreshes - so a drag queued several full redraws per frame and the browser painted whichever
   * finished, which reads as lag and stutter rather than as motion. The chart engine next door has
   * always done this; the map was the one surface still drawing synchronously. */
  let rafId = 0;
  const schedule = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => { rafId = 0; renderNow(); });
  };

  const renderNow = () => {
    if (!st) return;
    const r = stage.getBoundingClientRect();
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    /* ONLY WHEN IT CHANGED.
     *
     * Assigning to canvas.width reallocates the backing store and clears it - even when the value
     * is identical. This ran on every render, and render ran on every pointermove, so dragging
     * threw away and rebuilt a full-size buffer a hundred times a second. That is most of what
     * "I can't move around much, it has glitches" was. */
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (cv.width !== cw || cv.height !== ch) {
      cv.width = cw;
      cv.height = ch;
      cv.style.width = w + 'px';
      cv.style.height = h + 'px';
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (st.mode === 'heat') {
      reset.hidden = !st.heatView;
      renderHeat(ctx, w, h);
      return;
    }
    reset.hidden = !(st.view || st.priceZoom !== 1 || st.priceOff !== 0);

    const m = activeMap();
    const buckets = activeBuckets();
    /* The mark comes from the LIQ map even in stops mode: both are built from the same sweep on the
       same tick, and a coin can carry positions with no stops, so st.stops alone can be null while
       the price context is perfectly well known. */
    const mark = st.m?.mark ?? m?.mark;
    const auto = fitPriceRange(st.candles, buckets, mark);
    if (!auto) {
      st.geom = null;
      return;
    }
    // the user's stretch and pan, applied around the auto band's centre
    const c0 = (auto[0] + auto[1]) / 2;
    const half0 = (auto[1] - auto[0]) / 2 || 1;
    const half = half0 / st.priceZoom;
    const cMid = c0 + st.priceOff * half0;
    const loP = cMid - half;
    const hiP = cMid + half;

    const plotLeft = 0;
    const plotRight = w - PRICE_AXIS_W;
    const plotTop = TOP_PAD;
    const plotBottom = h - TIME_AXIS_H;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    const span = hiP - loP || 1;
    const yOf = (p) => plotTop + (1 - (p - loP) / span) * plotH;
    const t0f = st.candles.length ? st.candles[0].t : 0;
    const t1f = st.candles.length ? st.candles[st.candles.length - 1].t : 1;
    const vt0 = st.view ? st.view.t0 : t0f;
    const vt1 = st.view ? st.view.t1 : t1f;
    const tSpan = (vt1 - vt0) || 1;
    const xOf = (ms) => plotLeft + ((ms - vt0) / tSpan) * plotW;

    st.geom = { plotLeft, plotRight, plotTop, plotBottom, plotW, plotH, yOf, loP, hiP, span, t0f, t1f, vt0, vt1 };

    /* 1) BARS FROM THE WALL, LENGTH BY SIZE.
     *
     * This has been both ways and the owner has now been explicit twice: "there shouldn't be
     * horizontal rays, they should be proportionate to what the size of the liquidation is...
     * like volume candles from the wall from the right side."
     *
     * Worth recording honestly, because it will come up again: HyperDiscipline's own source draws
     * FULL-WIDTH lines with opacity carrying the size (LiqHeatmapChart.jsx, `fillRect(plotLeft, y,
     * plotW, lw)`). I switched to that on a "make it HyperDiscipline" instruction and it was the
     * wrong read - what he remembers wanting and what that file does are not the same thing, and
     * the instruction that counts is the specific one. Bars anchored at the right wall, length by
     * notional, sqrt-scaled so an ordinary level is still visible beside a whale.
     *
     * Notional is max(long, short) rather than their sum, and the scale is the largest level ON
     * SCREEN - a bucket is nearly always one-sided, and scaling to something off-screen would
     * flatten everything in view. */
    const rows = buckets
      .map((b) => ({
        price: b.price,
        notional: Math.max(b.longNotional || 0, b.shortNotional || 0),
        isLong: (b.longNotional || 0) >= (b.shortNotional || 0),
        b,
      }))
      .filter((x) => Number.isFinite(x.price) && x.notional > 0 && x.price >= loP && x.price <= hiP)
      .sort((a2, b2) => a2.price - b2.price);
    const maxN = rows.reduce((mx, x) => Math.max(mx, x.notional), 0) || 1;
    /* THICKER, AND LINEAR.
     *
     * Measured against the reference: its bars are chunky and a handful of them run right across
     * the plot while the rest stay short. Ours were thin and sqrt-scaled, which is the opposite
     * argument - sqrt lifts every small level toward the middle so a hundred ordinary bars all
     * look similar and the two that matter do not stand out. Linear against the largest ON SCREEN
     * lets the clusters dominate, which is the whole reading: where is the wall.
     *
     * A floor keeps the ordinary ones visible rather than invisible, and the row height grows
     * with the space available instead of being capped at nine pixels. */
    const barH = Math.max(4, Math.min(14, Math.floor(plotH / Math.max(18, rows.length * 1.25))));
    for (const x of rows) {
      const y = Math.round(yOf(x.price));
      const frac = x.notional / maxN;
      const w = Math.max(3, frac * plotW * 0.92);
      ctx.fillStyle = hexA(x.isLong ? RED : GREEN, 0.55 + 0.4 * frac);
      ctx.fillRect(plotRight - w, y - barH / 2, w, barH);
    }

    // 2) price on top - a line when the candle range is a sliver of the band, candles otherwise
    if (st.candles.length > 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotLeft, plotTop, plotW, plotH);
      ctx.clip();
      let cLo = Infinity;
      let cHi = -Infinity;
      for (const c of st.candles) {
        if (c.l < cLo) cLo = c.l;
        if (c.h > cHi) cHi = c.h;
      }
      /* CANDLES, ALWAYS, and the chart's own.
       *
       * There used to be a line here whenever the price range covered less than a fifth of the
       * band, which is most of the time on a liquidation map - so the pane the owner compared
       * against his BTCUSD chart was usually not showing candles at all. The real chart has no such
       * mode; when its bars get narrow it draws HL, and it draws it through the same function. That
       * rule is copied exactly rather than approximated, so the two panes agree at every width. */
      const cellW = plotW / Math.max(1, st.candles.length);
      const bodyW = Math.max(1, cellW * 0.62);
      const cfg = {
        candleMode: cellW < 3 ? 'HL' : 'Color Candle',
        candleBodyOpacity: 100,
        candleBorderWidth: 1,
        directionCandleThick: false,
        slimBody: false,
        candleGutterW: 0,
      };
      for (const c of st.candles) {
        const cx = xOf(c.t);
        /* drawCandle takes the CELL, not the centre: x is its left edge and w its width. */
        drawCandle(ctx, { open: c.o, high: c.h, low: c.l, close: c.c },
          { x: cx - bodyW / 2, w: bodyW, yOf }, cfg);
      }
      ctx.restore();
    }

    /* 2b) WHERE PRICE HAS BEEN: the visible high and low, tagged where they happened.
     *
     * "Some things on the chart that show the price, bottom and lows when you zoom in and out, to
     * make it more clear and easy to know where price was." Zoomed out, a candle body is a pixel
     * and the extremes are unreadable - the axis says what range is on screen but not WHEN it was
     * touched. Two small tags, at the bar that made each. */
    if (st.candles.length > 1) {
      let hiC = null;
      let loC = null;
      for (const c of st.candles) {
        const x = xOf(c.t);
        if (x < plotLeft - 2 || x > plotRight + 2) continue;
        if (!hiC || c.h > hiC.h) hiC = c;
        if (!loC || c.l < loC.l) loC = c;
      }
      ctx.font = '600 10px Inter, system-ui';
      ctx.textBaseline = 'middle';
      const tag = (c, price, above) => {
        if (!c || !Number.isFinite(price)) return;
        const y = yOf(price);
        if (y < plotTop || y > plotBottom) return;
        const txt = fmtPx(price);
        const tw = ctx.measureText(txt).width;
        let x = xOf(c.t);
        x = Math.max(plotLeft + 4, Math.min(plotRight - tw - 14, x));
        ctx.fillStyle = 'rgba(154,160,178,0.85)';
        ctx.textAlign = 'left';
        /* A small elbow pointing at the bar, the reference's own mark. */
        ctx.fillText(above ? '⌐' : '└', x, y + (above ? -7 : 7));
        ctx.fillText(txt, x + 9, y + (above ? -7 : 7));
      };
      tag(hiC, hiC ? hiC.h : NaN, true);
      tag(loC, loC ? loC.l : NaN, false);
      ctx.textBaseline = 'alphabetic';
    }

    /* 2c) The OHLC line, in the reference's own order and grammar. */
    if (st.candles.length) {
      const last = st.candles[st.candles.length - 1];
      const chg = last.c - last.o;
      const pct = last.o ? (chg / last.o) * 100 : 0;
      ctx.font = '10px Inter, system-ui';
      ctx.textAlign = 'left';
      let x = plotLeft + 8;
      /* BELOW the control row, not through it. The mode tabs and timeframe pills are DOM sitting
         over this canvas, so drawing the legend at the top pad put it straight underneath them -
         "Heatmap History" and the OHLC in the same pixels. The reference puts its legend on the
         line under the controls, which is also the only place it fits. */
      const legendY = TOP_PAD + 34;
      const put = (t, col) => { ctx.fillStyle = col; ctx.fillText(t, x, legendY); x += ctx.measureText(t).width + 5; };
      put(`${dispTicker(st.coin)}/USD`, 'rgba(154,160,178,0.9)');
      put(`· ${st.tf.toUpperCase()} · Hyperliquid`, 'rgba(154,160,178,0.55)');
      const up = chg >= 0;
      put(`O${fmtPx(last.o)}`, 'rgba(154,160,178,0.9)');
      put(`H${fmtPx(last.h)}`, 'rgba(154,160,178,0.9)');
      put(`L${fmtPx(last.l)}`, 'rgba(154,160,178,0.9)');
      put(`C${fmtPx(last.c)}`, up ? GREEN : RED);
      put(`${up ? '+' : ''}${chg.toFixed(2)} (${up ? '+' : ''}${pct.toFixed(2)}%)`, up ? GREEN : RED);
    }

    // 3) the mark, dashed, with its tag on the price axis
    if (Number.isFinite(mark) && mark >= loP && mark <= hiP) {
      const y = yOf(mark);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      roundRect(ctx, plotRight + 2, y - 9, PRICE_AXIS_W - 4, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '600 10px Inter, system-ui';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtPx(mark), plotRight + 7, y + 0.5);
    }

    // 4) axes: six whisper rows with prices, five dates
    ctx.font = '10px Inter, system-ui';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    /* ROUND NUMBERS, like every chart. This stepped the band into six equal slices and printed
       wherever they landed - 100,329 / 92,564 / 84,799 - which is arithmetically fine and reads as
       a debug axis: nothing to anchor on, and the labels move as you pan because they are tied to
       the viewport rather than to the price. A 1/2/2.5/5 step lands on prices somebody would say
       out loud, and holds still while the band moves under it. */
    const rawStep = span / 6;
    const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const f = rawStep / pow;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
    const first = Math.ceil(loP / step) * step;
    for (let p = first; p <= hiP; p += step) {
      const y = yOf(p);
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      /* Suppressed by PIXELS, not by price. Half a step is a distance in dollars that has nothing
         to do with whether two labels touch - at a 5,000 step it hid 75,000 for a mark at 77,123,
         two thousand dollars and forty pixels away. What matters is whether the ink overlaps. */
      if (!(Number.isFinite(mark) && Math.abs(y - yOf(mark)) < 14)) {
        const ly = Math.max(plotTop + 6, Math.min(plotBottom - 2, y));
        ctx.fillStyle = 'rgba(154,160,178,0.9)';
        ctx.fillText(fmtPx(p), plotRight + 7, ly + 0.5);
      }
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(154,160,178,0.9)';
    const TT = 5;
    for (let i = 0; i <= TT; i++) {
      const ms = vt0 + (tSpan * i) / TT;
      ctx.fillText(fmtAxisDate(ms), Math.min(Math.max(xOf(ms), 24), plotRight - 24), plotBottom + TIME_AXIS_H / 2 + 1);
    }

    // 5) crosshair + price tag under the pointer
    if (st.hover && st.hover.x <= plotRight && st.hover.y >= plotTop && st.hover.y <= plotBottom) {
      const y = st.hover.y;
      const p = loP + (1 - (y - plotTop) / plotH) * span;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(st.hover.x, plotTop);
      ctx.lineTo(st.hover.x, plotBottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      roundRect(ctx, plotRight + 2, y - 9, PRICE_AXIS_W - 4, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#e4e1e9';
      ctx.font = '600 10px Inter, system-ui';
      ctx.textAlign = 'left';
      ctx.fillText(fmtPx(p), plotRight + 7, y + 0.5);
    }
  };


  /* Every existing caller keeps calling render(); it just no longer paints synchronously. */
  const render = schedule;

  /* Nearest bucket to a y pixel. Hover snaps within 18px so the card only speaks near a line;
     a click passes Infinity - anywhere in the band drills into the closest level. */
  const nearestBucket = (y, tol = 18) => {
    const g = st.geom;
    const buckets = activeBuckets();
    if (!g || !buckets.length) return null;
    let best = null;
    let bestD = Infinity;
    for (const b of buckets) {
      if (!Number.isFinite(b.price)) continue;
      const d = Math.abs(g.yOf(b.price) - y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best && bestD < tol ? best : null;
  };

  const paintCard = () => {
    if (st.mode === 'heat') { card.hidden = true; return; } // the heat view draws its own readout
    const hv = st.hover;
    const b = hv ? nearestBucket(hv.y) : null;
    if (!b) { card.hidden = true; return; }
    /* THE REFERENCE'S OWN CARD, word for word: a price RANGE on the first line - the bucket is a
       band, not a price, and saying "$73,800" for a band that runs to $73,900 is a small lie - and
       then the dominant side named in full on the second: "Long Liquidations: $27.28M". Ours read
       "$73,845  Long 27.28M · Short 0", which is the same numbers arranged as a debug print. */
    card.innerHTML = '';
    const width = activeMap()?.bucketSize || 0;
    card.appendChild(el('div', 'lv-card-px',
      width > 0 ? `Price: $${fmtPx(b.price)} - $${fmtPx(b.price + width)}` : `Price: $${fmtPx(b.price)}`));
    const isLong = (b.longNotional || 0) >= (b.shortNotional || 0);
    const total = isLong ? b.longNotional : b.shortNotional;
    const line = el('div', 'lv-card-n');
    /* The card names what this tab is showing. On the stops tab the same red band is a resting sell
       stop, not a long liquidation, and calling it the latter would be the one place the two
       datasets are confusable. */
    const what = st.mode === 'stops'
      ? `${isLong ? 'Sell' : 'Buy'} Stops`
      : `${isLong ? 'Long' : 'Short'} Liquidations`;
    line.appendChild(el('span', isLong ? 'long' : 'short', `${what}: ${fmtUsd(total)}`));
    card.appendChild(line);
    const left = hv.x > stage.clientWidth * 0.6;
    card.style.top = Math.max(6, hv.y - 28) + 'px';
    card.style.left = left ? '' : (hv.x + 12) + 'px';
    card.style.right = left ? (stage.clientWidth - hv.x + 12) + 'px' : '';
    card.hidden = false;
  };

  /* --------------------------------------------------------- interactions */

  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (st.mode === 'heat') {
      const snaps = st.history?.snapshots || [];
      if (snaps.length < 3) return;
      const r = cv.getBoundingClientRect();
      const plotW = r.width - PRICE_AXIS_W;
      const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / plotW));
      const i0 = st.heatView ? st.heatView.i0 : 0;
      const i1 = st.heatView ? st.heatView.i1 : snaps.length - 1;
      const cur = i0 + (i1 - i0) * frac;
      const span = Math.max(6, Math.min(snaps.length - 1, (i1 - i0) * (e.deltaY < 0 ? 0.82 : 1 / 0.82)));
      let n0 = cur - (cur - i0) * (span / (i1 - i0));
      let n1 = n0 + span;
      if (n0 < 0) { n0 = 0; n1 = span; }
      if (n1 > snaps.length - 1) { n1 = snaps.length - 1; n0 = n1 - span; }
      st.heatView = span >= snaps.length - 1.5 ? null : { i0: n0, i1: n1 };
      render();
      return;
    }
    const g = st.geom;
    if (!g) return;
    const r = cv.getBoundingClientRect();
    const cx = e.clientX - r.left;
    if (cx >= g.plotRight) {
      st.priceZoom = clampN(st.priceZoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 0.25, 12);
      render();
      return;
    }
    const full = g.t1f - g.t0f;
    if (full <= 0) return;
    const frac = clampN((cx - g.plotLeft) / g.plotW, 0, 1);
    const cursorT = g.vt0 + (g.vt1 - g.vt0) * frac;
    const nspan = clampN((g.vt1 - g.vt0) * (e.deltaY < 0 ? 0.82 : 1 / 0.82), full * 0.04, full);
    let nt0 = cursorT - (cursorT - g.vt0) * (nspan / (g.vt1 - g.vt0));
    let nt1 = nt0 + nspan;
    if (nt0 < g.t0f) { nt0 = g.t0f; nt1 = nt0 + nspan; }
    if (nt1 > g.t1f) { nt1 = g.t1f; nt0 = nt1 - nspan; }
    st.view = nspan >= full - 1 ? null : { t0: nt0, t1: nt1 };
    render();
  }, { passive: false });

  cv.addEventListener('pointerdown', (e) => {
    if (st.mode === 'heat') {
      if (!st.heatView) return;
      cv.setPointerCapture(e.pointerId);
      st.heatDrag = { x0: e.clientX, i0: st.heatView.i0, i1: st.heatView.i1 };
      return;
    }
    const g = st.geom;
    if (!g) return;
    const r = cv.getBoundingClientRect();
    const cx = e.clientX - r.left;
    cv.setPointerCapture(e.pointerId);
    if (cx >= g.plotRight) st.priceDrag = { startY: e.clientY, zoom: st.priceZoom };
    else st.drag = { startX: e.clientX, startY: e.clientY, vt0: g.vt0, vt1: g.vt1, off: st.priceOff, moved: false };
  });

  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect();
    st.hover = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (st.mode === 'heat') {
      const hd = st.heatDrag;
      if (hd) {
        const snaps = st.history?.snapshots || [];
        const plotW = r.width - PRICE_AXIS_W;
        const span = hd.i1 - hd.i0;
        const di = -((e.clientX - hd.x0) / Math.max(1, plotW)) * span;
        let n0 = Math.max(0, Math.min(snaps.length - 1 - span, hd.i0 + di));
        st.heatView = { i0: n0, i1: n0 + span };
      }
      cv.style.cursor = st.heatDrag ? 'grabbing' : 'crosshair';
      render();
      return;
    }
    const g = st.geom;
    const pd = st.priceDrag;
    if (pd) {
      st.priceZoom = clampN(pd.zoom * Math.exp(-(e.clientY - pd.startY) * 0.004), 0.25, 12);
      render();
      return;
    }
    const d = st.drag;
    if (d && g) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      const dspan = d.vt1 - d.vt0;
      const nt0 = clampN(d.vt0 - (dx / g.plotW) * dspan, g.t0f, Math.max(g.t0f, g.t1f - dspan));
      st.view = { t0: nt0, t1: nt0 + dspan };
      st.priceOff = clampN(d.off + (dy / g.plotH) * 1.5, -3, 3);
    }
    cv.style.cursor = st.priceDrag ? 'ns-resize'
      : st.drag ? 'grabbing'
        : (g && st.hover.x >= g.plotRight ? 'ns-resize' : 'crosshair');
    render();
    paintCard();
  });

  cv.addEventListener('pointerup', (e) => {
    if (st.heatDrag) { st.heatDrag = null; return; }
    const d = st.drag;
    const pd = st.priceDrag;
    st.drag = null;
    st.priceDrag = null;
    if (d && !d.moved && !pd) {
      const r = cv.getBoundingClientRect();
      const b = nearestBucket(e.clientY - r.top, Infinity);
      if (b && st.mode === 'stops') {
        const s = st.stops;
        /* Normalised onto the liquidation window's own field names, so one window serves both.
           A SELL stop is the red side there, the same way a long liquidation is - see activeMap. */
        if (s && !s.empty) {
          const conv = (rows, side) => (rows || []).map((r) => ({
            address: r.address, liqPx: r.triggerPx, notional: r.notional, side, leverage: 0,
          }));
          openLiqLevel(b, {
            coin: s.coin,
            bucketSize: s.bucketSize,
            mark: st.m?.mark ?? s.mark,
            topLong: conv(s.topSell, 'long'),
            topShort: conv(s.topBuy, 'short'),
          }, { kind: 'stops' });
        }
      } else if (b && st.m) openLiqLevel(b, st.m);
    }
    render();
  });

  cv.addEventListener('pointerleave', () => {
    st.hover = null;
    st.drag = null;
    st.priceDrag = null;
    card.hidden = true;
    render();
  });

  /* --------------------------------------------------------------- loads */

  const loadMap = async () => {
    if (!st) return;
    try {
      if (!st.coins.length) {
        const r0 = await fetch('/api/liqmap/coins');
        const c = await r0.json();
        st.coins = Array.isArray(c.coins) ? c.coins : [];
        paintPills(inp.value);
      }
      const r = await fetch(`/api/liqmap?coin=${encodeURIComponent(st.coin)}`);
      const m = r.ok ? await r.json() : null;
      if (!st) return;
      st.m = m && m.buckets ? m : null;
      /* The status line names what the ACTIVE tab is built from. On the stops tab, "3000 accounts
         tracked" would be describing the liq map's sample while the panel shows a dozen orders. */
      syncStatus();
      paintSide();
      render();
    } catch {
      if (st) { st.m = null; paintSide(); render(); }
    }
  };

  const loadCandles = async () => {
    if (!st) return;
    const opt = TF_OPTS.find((o) => o.id === st.tf) || TF_OPTS[2];
    try {
      const r = await fetch(`/api/hl/candles?coin=${encodeURIComponent(st.coin)}&interval=${opt.res}&lookbackMs=${opt.lookbackMs}`);
      const d = r.ok ? await r.json() : null;
      if (!st) return;
      st.candles = Array.isArray(d?.candles) ? d.candles : [];
      render();
    } catch {
      if (st) { st.candles = []; render(); }
    }
  };

  st.ro = new ResizeObserver(() => render());
  st.ro.observe(stage);
  st.timer = setInterval(() => {
    loadMap();
    /* the archive grows one snapshot per five minutes; a minute-ish refresh is plenty */
    if (st && st.mode === 'heat' && Date.now() - (st.historyAt || 0) > 60_000) {
      st.historyAt = Date.now();
      loadHistory();
    }
    /* Stops change when the sweep next visits the account holding them, which is a twelve-minute
       cycle - so they refresh with the map rather than on a cadence of their own, and only while
       the tab that shows them is up. */
    if (st && st.mode === 'stops') loadStops();
  }, REFRESH_MS);
  paintPills('');
  loadMap();
  loadCandles();
}
