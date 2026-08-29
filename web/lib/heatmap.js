/* The order book heatmap: resting limit orders, drawn against time.
 *
 * WHAT THIS DRAWS, and why it is a picture rather than a chart. Every few seconds the venue's
 * whole ladder is summed into price bins; each bin becomes one cell, coloured by how much size is
 * resting there. A limit order that sits at 76,000 for six hours paints the same cell over and
 * over and comes out as a horizontal LINE six hours long. The moment it is filled or pulled the
 * cell goes empty and the line STOPS. That ending is the whole point of the indicator - it is the
 * difference between a level somebody defended and a level somebody advertised - and it is a
 * property of the recording, not of the painter, so it is asserted in tools/verify-depth.mjs
 * against a book made to change on purpose.
 *
 * THREE THINGS THIS FILE GOT WRONG BEFORE, all of them visible:
 *
 *  1. THE MAP WAS NOT IN TIME. Columns were laid out one per snapshot across the full width of the
 *     chart, so twenty minutes of book was stretched over three days of candles and every line sat
 *     under a bar that had nothing to do with it. It now positions every column by its OWN
 *     timestamp, through the chart's own xOfTime, which is what makes a wall line up with the
 *     candles that eventually hit it.
 *  2. THERE WAS NO PAST. The ring holds twenty minutes and died with the tab. Depth is now
 *     journalled server-side (src/live/depthJournal.ts) and this asks for the window it is
 *     showing, so the map reaches back as far as the recording does.
 *  3. IT PAINTED PER CELL. A quarter of a million fillRects is not a frame budget. The field is
 *     built once into an ImageData, cached against the viewport, and blitted; only new data or a
 *     changed view rebuilds it.
 *
 * Bybit only, because it is the only venue here that publishes a ladder deep enough to record.
 *
 * This is a no-build plain-JS client module (like draw.js/panes.js): NO TypeScript annotations.
 */

import { PALETTE, short } from './draw.js';

/* The live ring: two-second detail for the last twenty minutes, which is where two-second detail
 * is worth having. Everything older comes from the journal at its own cadence. */
const RING_MAX = 600;
/* Never ask for a column narrower than this many CSS pixels - past it, columns are finer than the
 * eye and the payload is spent on nothing. */
const MIN_COL_PX = 2;
const MAX_COLS = 1200;
const MAX_ROWS = 900;
/* A pan should not fire a request per pixel. Requests wait for the motion to stop. */
const FETCH_DEBOUNCE_MS = 180;
const FETCH_MIN_GAP_MS = 400;

const state = {
  symbol: '',
  key: '',
  src: null,
  connected: false,
  ring: [],
  ringV: 0,
  hist: null,
  histKey: '',
  want: null,
  histAt: 0,
  histTimer: 0,
  histV: 0,
  frozen: false,
  fetching: false,
  imgKey: '',
  imgMeta: null,
};

/* ---------------------------------------------------------------- the live tail */

function syncStream(symbol, live, step) {
  /* The tail is asked for the step the JOURNAL is using, because the two are drawn into the same
     field and a tail binned at a different width paints its columns a different height - a seam
     at the live edge, which is the one place anyone is looking. Zero means the server picks, for
     an instrument with nothing recorded yet. */
  const key = live ? `bybit|${symbol}|${step || 0}` : '';
  if (key === state.key) return;
  state.key = key;
  if (state.src) { state.src.close(); state.src = null; }
  state.ring = [];
  state.ringV++;
  state.connected = false;
  if (!live) return;
  state.symbol = symbol;

  /* The step the LIVE ring is binned at is the server's business - it bins the same ladder the
     journal records, and the renderer re-bins whatever arrives. Naming a step here would only let
     the tail disagree with the history it sits next to. */
  const q = new URLSearchParams({ venue: 'bybit', symbol, step: String(step || 0), range: '0.02' });
  try {
    state.src = new EventSource('/api/liquidity?' + q);
  } catch (e) { return; }
  const take = (raw, seed) => {
    try {
      const snaps = JSON.parse(raw);
      if (!Array.isArray(snaps)) return;
      if (seed) state.ring = [];
      for (const s of snaps) if (s && s.bins) state.ring.push(s);
      if (state.ring.length > RING_MAX) state.ring.splice(0, state.ring.length - RING_MAX);
      state.ringV++;
      state.connected = true;
    } catch (e) { /* a bad frame is one lost column */ }
  };
  state.src.addEventListener('seed', (ev) => take(ev.data, true));
  state.src.onmessage = (ev) => take(ev.data, false);
  state.src.onerror = () => { state.connected = false; };
}

/* ---------------------------------------------------------------- the past */

/* A DEBOUNCE THAT CANNOT STARVE, and the first one could.
 *
 * It cleared its own timer every time the wanted window changed, which on a live chart is every
 * frame - the right edge follows the tape, so the requested `to` moves continuously and the timer
 * was cancelled before it ever fired. On a quiet local chart it landed between frames and looked
 * fine; on production, with the tape running, the map showed "no recorded depth" forever while
 * both server routes answered curl perfectly. The window is a MOVING TARGET, so the pending fire
 * is kept and the target is updated under it.
 *
 * The window is also quantised before it becomes a key. Rounded to the second, a chart at the
 * live edge asks for something new every second for ever; rounded to a few columns' worth of
 * time, it asks when the picture would actually change, and the live ring covers the seconds in
 * between. */
function wantKey(symbol, from, to, priceLo, priceHi, cols, rows) {
  const tGrid = Math.max(2000, ((to - from) / cols) * 4);
  const pGrid = Math.max(1e-9, ((priceHi - priceLo) / rows) * 4);
  return [
    symbol,
    Math.floor(from / tGrid), Math.ceil(to / tGrid),
    Math.floor(priceLo / pGrid), Math.ceil(priceHi / pGrid),
    cols, rows,
  ].join('|');
}

function requestHistory(symbol, from, to, priceLo, priceHi, cols, rows) {
  if (state.frozen) return;                 // seeded by the render check; the network is not the subject
  const key = wantKey(symbol, from, to, priceLo, priceHi, cols, rows);
  if (key === state.histKey) return;
  state.want = { symbol, from, to, priceLo, priceHi, cols, rows, key };
  if (state.histTimer) return;              // a fire is already pending; it will read the latest
  state.histTimer = setTimeout(() => {
    state.histTimer = 0;
    const w = state.want;
    if (!w || w.key === state.histKey) return;
    const since = Date.now() - state.histAt;
    if (state.fetching || since < FETCH_MIN_GAP_MS) {
      /* Not now - but this must come back, or the starvation is simply slower. */
      state.histTimer = setTimeout(() => { state.histTimer = 0; requestHistory(
        w.symbol, w.from, w.to, w.priceLo, w.priceHi, w.cols, w.rows,
      ); }, Math.max(50, FETCH_MIN_GAP_MS - since));
      return;
    }
    state.fetching = true;
    state.histAt = Date.now();
    const q = new URLSearchParams({
      venue: 'bybit', symbol: w.symbol,
      from: String(Math.round(w.from)), to: String(Math.round(w.to)),
      lo: String(w.priceLo), hi: String(w.priceHi),
      cols: String(w.cols), rows: String(w.rows),
    });
    fetch('/api/liquidity/history?' + q)
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        state.fetching = false;
        if (!h || !h.grid) return;
        /* base64 -> Uint16. The field is column-major, row 0 at priceLo. */
        const bin = atob(h.grid);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        h.field = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
        state.hist = h;
        state.histKey = w.key;
        state.histV++;
      })
      .catch(() => { state.fetching = false; });
  }, FETCH_DEBOUNCE_MS);
}

/* ---------------------------------------------------------------- colour */

/* Bookmap's own family, and the one every reference terminal lands on: a cold floor that reads as
 * "something is here", through blue and teal and green, to a hot crest for the walls. ONE ramp for
 * both sides, because which book a level belongs to is written in whether it sits above or below
 * price - colouring it as well spends the whole gradient saying what position already says, and
 * leaves nothing to say SIZE with, which is the only question this picture answers. */
/* THE FLOOR IS NEARLY INVISIBLE ON PURPOSE, and that is measured rather than chosen. Fifteen
 * minutes of real Bybit book: the median bin holds 2,600 contracts and the 99.9th percentile
 * holds 4.3 million - a spread of sixteen hundred to one. Anything that gives the bottom of that
 * range a readable alpha turns the two thirds of the map nearest price into a solid field, which
 * is what the first cut of this looked like. The ground carries a hint, the walls carry the eye. */
const THERMAL = [
  [0.00, 20, 42, 104, 0.10],
  [0.18, 24, 84, 165, 0.26],
  [0.36, 18, 130, 172, 0.44],
  [0.54, 22, 162, 134, 0.62],
  [0.72, 96, 188, 78, 0.78],
  [0.88, 216, 198, 62, 0.92],
  [1.00, 255, 238, 178, 1.00],
];
const MONO = [
  [0.00, 110, 122, 145, 0.08],
  [0.40, 155, 168, 190, 0.30],
  [0.72, 205, 214, 230, 0.58],
  [1.00, 255, 255, 255, 0.92],
];

function rampAt(t, stops) {
  const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
  for (let i = 1; i < stops.length; i++) {
    if (u <= stops[i][0]) {
      const a = stops[i - 1];
      const b = stops[i];
      const f = (u - a[0]) / (b[0] - a[0] || 1);
      return [
        Math.round(a[1] + (b[1] - a[1]) * f),
        Math.round(a[2] + (b[2] - a[2]) * f),
        Math.round(a[3] + (b[3] - a[3]) * f),
        a[4] + (b[4] - a[4]) * f,
      ];
    }
  }
  const l = stops[stops.length - 1];
  return [l[1], l[2], l[3], l[4]];
}

/* ---------------------------------------------------------------- the field */

/* Sizes travel quantised - q = round(ln(size)/ln(base)) + off - so a histogram over q IS a
 * histogram over size, and the percentile that sets the scale costs one pass and no sort. */
const Q_MIN = 1;
const Q_SPAN = 1600;

function percentileQ(counts, total, pct) {
  let seen = 0;
  const want = total * pct;
  for (let i = 0; i < Q_SPAN; i++) {
    seen += counts[i];
    if (seen >= want) return i + Q_MIN;
  }
  return Q_MIN;
}

let canvas = null;
let cctx = null;

/**
 * Build the whole map as one image: the journal under, the live tail over, colour applied once.
 * Cached against the viewport and the data version, so a crosshair move costs a blit.
 */
function buildImage(g, win, cols, rows, opts) {
  if (!canvas) {
    canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    cctx = canvas ? canvas.getContext('2d', { willReadFrequently: true }) : null;
  }
  if (!cctx) return null;
  if (canvas.width !== cols || canvas.height !== rows) {
    canvas.width = cols;
    canvas.height = rows;
  }
  const img = cctx.createImageData(cols, rows);
  const field = new Uint16Array(cols * rows);

  const h = state.hist;
  const base = h && h.base ? h.base : 1.06;
  const off = h && h.off ? h.off : 512;
  const lnBase = Math.log(base);
  const decode = (q) => (q > 0 ? Math.pow(base, q - off) : 0);
  const encode = (v) => (v > 0 ? Math.max(1, Math.round(Math.log(v) / lnBase) + off) : 0);

  const span = win.to - win.from;
  const colOf = (ts) => Math.floor(((ts - win.from) / span) * cols);
  const rowOf = (price) => Math.floor(((price - g.priceLo) / (g.priceHi - g.priceLo)) * rows);

  /* ---- the journal, resampled from the grid the server built to the grid being drawn ---- */
  if (h && h.field && h.cols > 0 && h.rows > 0 && h.to > h.from) {
    const hRowStep = (h.priceHi - h.priceLo) / h.rows;
    /* Which drawn row reads which recorded row, worked out once instead of per column. */
    const rowMap = new Int32Array(rows);
    for (let r = 0; r < rows; r++) {
      const price = g.priceLo + ((r + 0.5) / rows) * (g.priceHi - g.priceLo);
      const hr = Math.floor((price - h.priceLo) / hRowStep);
      rowMap[r] = hr >= 0 && hr < h.rows ? hr : -1;
    }
    for (let c = 0; c < cols; c++) {
      const ts = win.from + ((c + 0.5) / cols) * span;
      const hc = Math.floor(((ts - h.from) / (h.to - h.from)) * h.cols);
      if (hc < 0 || hc >= h.cols) continue;
      if (!h.ts[hc]) continue;              // a hole in the recording stays a hole
      const src = hc * h.rows;
      const dst = c * rows;
      for (let r = 0; r < rows; r++) {
        const hr = rowMap[r];
        if (hr < 0) continue;
        field[dst + r] = h.field[src + hr];
      }
    }
  }

  /* ---- the live tail, which REPLACES the journal for the minutes it covers ----
   *
   * The two describe the same book at different resolutions, and merging them by taking the
   * larger would leave a wall on the map for a few seconds after it was pulled - the one thing
   * this indicator must never do. So a column the ring reaches is cleared first. */
  let liveFrom = Infinity;
  if (opts.live && state.ring.length) {
    const touched = new Set();
    for (const s of state.ring) {
      const c = colOf(s.ts);
      if (c < 0 || c >= cols) continue;
      if (s.ts < liveFrom) liveFrom = s.ts;
      if (!touched.has(c)) {
        touched.add(c);
        field.fill(0, c * rows, c * rows + rows);
      }
      const dst = c * rows;
      const step = s.step > 0 ? s.step : 0;
      for (const b of s.bins) {
        const size = (b[1] || 0) + (b[2] || 0);
        if (size <= 0) continue;
        const q = encode(size);
        const r0 = rowOf(b[0]);
        const r1 = step > 0 ? rowOf(b[0] + step - 1e-9) : r0;
        for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) {
          if (q > field[dst + r]) field[dst + r] = q;
        }
      }
    }
  }

  /* ---- the scale, then one lookup table, then the pixels ---- */
  const counts = new Uint32Array(Q_SPAN);
  let total = 0;
  let qMax = 0;
  for (let i = 0; i < field.length; i++) {
    const q = field[i];
    if (!q) continue;
    total++;
    if (q > qMax) qMax = q;
    const b = q - Q_MIN;
    if (b >= 0 && b < Q_SPAN) counts[b]++;
  }
  if (!total) return { img: null, scale: 0, max: 0, cells: 0 };

  /* THE CUT-OFFS ARE SHARES OF THE BOOK, not fractions of the biggest thing in it.
   *
   * Both earlier attempts measured against a maximum and both were unstable for the same reason:
   * how much of the map lights up then depends on whether one enormous wall happens to be on
   * screen. With a whale present, one per cent of it is a high floor and the map is sparse; ten
   * minutes later the whale is gone, the same one per cent is a low floor, and the identical book
   * paints a wash. That was the difference between the local shot and the first production one -
   * not a rendering change, a different afternoon.
   *
   * A percentile has no such dependence. "Show the biggest 25%" draws a quarter of the resting
   * cells whatever regime the book is in, which is what makes this read as lines on a dark ground
   * at every zoom, and it is also the control in the plainest words available: how much of the
   * book do you want to see, and how much of it should be at full heat. */
  const lo = decode(percentileQ(counts, total, 1 - opts.showTop));
  const hiRaw = decode(percentileQ(counts, total, 1 - opts.hotTop));
  const hi = Math.max(lo * 1.05, hiRaw);
  const scale = decode(qMax);

  const stops = opts.scheme === 'Mono' ? MONO : THERMAL;
  const lut = new Uint32Array(Q_MIN + Q_SPAN + 1);
  const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  /* Graded in LOG space between the two cut-offs, because that is the space the sizes live in.
     A linear grade puts a level twice the cut-off and a level twenty times it within a few per
     cent of each other at the top of the ramp; a log grade spends the gradient where the eye can
     use it. */
  const lnSpan = Math.log(hi / lo);
  for (let q = Q_MIN; q < Q_MIN + Q_SPAN && q <= qMax; q++) {
    const v = decode(q);
    if (v < lo) continue;                    // under the lower cut-off is not drawn at all
    const t = lnSpan > 0 ? Math.log(v / lo) / lnSpan : 1;
    const c = rampAt(t, stops);
    const a = Math.round(Math.max(0, Math.min(1, c[3] * opts.opacity)) * 255);
    lut[q] = littleEndian
      ? ((a << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0
      : ((c[0] << 24) | (c[1] << 16) | (c[2] << 8) | a) >>> 0;
  }

  const out = new Uint32Array(img.data.buffer);
  let painted = 0;
  for (let c = 0; c < cols; c++) {
    const src = c * rows;
    for (let r = 0; r < rows; r++) {
      const q = field[src + r];
      if (!q) continue;
      const v = lut[q];
      if (!v) continue;
      /* ImageData runs top-down; row 0 is priceLo, which is the BOTTOM of the pane. */
      out[(rows - 1 - r) * cols + c] = v;
      painted++;
    }
  }
  cctx.putImageData(img, 0, 0);
  return { img: canvas, scale, lo, hi, max: decode(qMax), cells: painted, liveFrom, data: img.data, cols, rows };
}

/* ---------------------------------------------------------------- render */

export function render(ctx, g) {
  const liq = g.liq || { show: false };
  const live = !!g.liveDay;
  syncStream(g.symbol, live && !!liq.show, state.hist ? state.hist.fileStep : 0);
  if (!liq.show) return;

  const { barsW, priceH, priceLo, priceHi } = g;
  if (!(priceHi > priceLo) || !(barsW > 0) || !(priceH > 0)) return;

  const left = g.left || 0;
  /* The window this pane is SHOWING, read off the chart's own inverse rather than off the bars, so
     a half-scrolled edge asks for the half it is actually drawing. */
  const from = g.timeOfX(left);
  const to = g.timeOfX(left + barsW);
  if (!Number.isFinite(from) || !Number.isFinite(to) || !(to > from)) return;

  const dpr = g.dpr || 1;
  const cols = Math.max(2, Math.min(MAX_COLS, Math.floor(barsW / MIN_COL_PX)));
  const rows = Math.max(2, Math.min(MAX_ROWS, Math.floor(priceH * dpr)));
  requestHistory(g.symbol, from, to, priceLo, priceHi, cols, rows);

  /* Hot can never be a bigger share than shown, or the top of the ramp sits below its own floor
     and every drawn cell is solid. */
  const showTop = Math.min(1, Math.max(0.005, (liq.showTopPct == null ? 15 : liq.showTopPct) / 100));
  const opts = {
    showTop,
    hotTop: Math.min(showTop, Math.max(0.001, (liq.hotTopPct == null ? 1 : liq.hotTopPct) / 100)),
    opacity: liq.opacity == null ? 0.75 : liq.opacity,
    scheme: liq.scheme || 'Thermal',
    live,
  };

  /* THE IMAGE IS DRAWN AGAINST THE WINDOW IT WAS BUILT FOR, not the one on screen now. A pan
     between two fetches then MOVES the existing map with the candles instead of stretching it,
     which is the difference between a picture that slides and one that breathes. */
  const win = { from, to };
  const key = [
    state.histV, state.ringV, cols, rows,
    Math.round(from / 1000), Math.round(to / 1000),
    priceLo.toFixed(2), priceHi.toFixed(2),
    opts.showTop, opts.hotTop, opts.opacity, opts.scheme, live ? 1 : 0,
  ].join('|');
  if (key !== state.imgKey) {
    state.imgMeta = buildImage(g, win, cols, rows, opts);
    state.imgKey = key;
  }
  const built = state.imgMeta;

  if (built && built.img) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, barsW, priceH);
    ctx.clip();
    /* Drawn in chunks, because time-to-x is only linear WITHIN a run of evenly spaced bars. Where
       the archive has a hole the chart closes it up, and one stretched blit would smear the map
       across a gap that never happened. Each chunk is placed by the chart's own mapping, so on a
       contiguous day they meet seamlessly and across a hole they do not cross it. */
    const CHUNKS = 16;
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < CHUNKS; i++) {
      const c0 = Math.floor((i * cols) / CHUNKS);
      const c1 = Math.floor(((i + 1) * cols) / CHUNKS);
      if (c1 <= c0) continue;
      const t0 = win.from + (c0 / cols) * (win.to - win.from);
      const t1 = win.from + (c1 / cols) * (win.to - win.from);
      const x0 = g.xOfTime(t0);
      const x1 = g.xOfTime(t1);
      if (!Number.isFinite(x0) || !Number.isFinite(x1) || !(x1 > x0)) continue;
      ctx.drawImage(built.img, c0, 0, c1 - c0, rows, x0, 0, x1 - x0, priceH);
    }
    ctx.imageSmoothingEnabled = smooth;
    ctx.restore();
  }

  drawLegend(ctx, g, built, opts);
}

/* The scale, and one honest line about what is on the map. */
function drawLegend(ctx, g, built, opts) {
  const priceH = g.priceH;
  const left = g.left || 0;
  const lw = 8;
  const lx = left + 3;
  const ly = 16;
  const lh = Math.max(40, priceH - 34);
  const stops = opts.scheme === 'Mono' ? MONO : THERMAL;

  ctx.save();
  const lg = ctx.createLinearGradient(0, ly + lh, 0, ly);
  for (let k = 0; k <= 10; k++) {
    const c = rampAt(k / 10, stops);
    lg.addColorStop(k / 10, 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (c[3] * opts.opacity).toFixed(3) + ')');
  }
  ctx.fillStyle = lg;
  ctx.fillRect(lx, ly, lw, lh);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(lx + 0.5, ly - 0.5, lw, lh + 1);

  /* The two numbers the cut-offs actually mean, in the book's own units. A slider that says 25%
     and nothing else is a slider nobody can set deliberately. */
  /* The two sizes the cut-offs landed on, in the book's own units. A slider that says 25% and
     nothing else is a slider nobody can set deliberately. */
  if (built && built.hi > 0) {
    ctx.font = '8px ' + PALETTE.mono;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText(short(built.hi), lx + lw + 3, ly + 8);
    ctx.fillText(short(built.lo), lx + lw + 3, ly + lh);
  }

  /* The line naming what is on the map is worth a row of pixels on a desktop and is noise on a
     phone, where it lands on the scroll controls and gets clipped by the rail. The scale bar
     stays either way - that one is how a colour is read. */
  if (g.barsW >= 420) {
    ctx.font = '9px ' + PALETTE.mono;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.textAlign = 'left';
    ctx.fillText(noteFor(built, opts), left + 14, priceH - 5);
  }
  ctx.restore();
}

function noteFor(built, opts) {
  const h = state.hist;
  /* A share under one per cent is a real setting, and rounding it to the nearest whole number
     printed "hot 0%" or "hot 1%" for four different values of it. */
  const pct = (v) => (v * 100 < 1 ? (v * 100).toFixed(1) : String(Math.round(v * 100)));
  const cut = `top ${pct(opts.showTop)}%, hot ${pct(opts.hotTop)}%`;
  if (!built || !built.img) {
    return state.connected
      ? `${state.symbol} order book - recording, nothing for this window yet`
      : `${state.symbol} order book - no recorded depth for this window`;
  }
  const bins = h && h.fileStep ? `$${h.fileStep}/bin` : '';
  const seen = h ? `${h.filled} snapshots` : '';
  return [state.symbol, bins, seen, cut].filter(Boolean).join('  ');
}

export function status() {
  return {
    symbol: state.symbol,
    connected: state.connected,
    snapshots: state.ring.length,
    history: state.hist ? { from: state.hist.from, to: state.hist.to, filled: state.hist.filled } : null,
  };
}

/* A seam for the render check: the ring and the history normally arrive over the network, and the
 * thing worth testing is the FIELD - which cell a size lands in, what colour it comes out at,
 * whether a pulled order leaves a hole. Named so it cannot be mistaken for part of the interface. */
export function __seed(seed) {
  /* Frozen by default: a render check is about the FIELD, not the network. The one check that is
     about the network - that a chart which never stops moving still gets a fetch away - asks for
     it thawed. */
  state.frozen = seed.frozen !== false;
  state.ring = seed.ring || [];
  state.hist = seed.hist || null;
  state.histKey = seed.hist ? 'seeded' : '';
  state.want = null;
  state.symbol = seed.symbol || 'BTCUSD';
  state.key = 'bybit|' + state.symbol;
  state.connected = true;
  state.ringV++;
  state.histV++;
  state.imgKey = '';
}

/** What the last frame actually painted, for the render check. */
export function __lastField() {
  return state.imgMeta;
}
