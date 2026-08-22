/* THE FIXED-RANGE PROFILE: where volume traded between two moments.
 *
 * This is the engine and the painter. The drawing layer owns two anchors and a settings window;
 * everything about what the profile IS lives here, so there is one implementation and the tool,
 * the dialog and any future session profile all read the same maths.
 *
 * WHAT A PROFILE HAS TO GET RIGHT, AND WHAT THE OLD ONE GOT WRONG
 *
 *   1. THE ROW HEIGHT IS THE INSTRUMENT'S, NOT THE SCREEN'S.  The old build chose its row count
 *      from pixels - one row per seven pixels of range - so the same range over the same data
 *      drew a different profile at every zoom, and on a tall range it drew a hundred and thirty
 *      buckets over forty-five bars. Forty-five bars cannot fill a hundred and thirty rows
 *      evenly, so what came out was a sawtooth: noise with a value area drawn on it. The
 *      reference is explicit about this - "the tick size of that profile is based upon the tick
 *      size your chart is set at" - and it is the whole difference between a silhouette and
 *      static. Rows here are whole multiples of the chart's tick, aligned to the tick grid, and
 *      the only thing pixels decide is when to COARSEN by another whole tick so a row is never
 *      drawn thinner than it can be read.
 *
 *   2. THE PROFILE IS A SHAPE, SO IT MUST NOT COMPETE WITH PRICE.  Rows painted in the candle
 *      colours at full strength bury the candles they are drawn over. The reference gives every
 *      bar a gradient - dim at the origin, its colour at the tip - and gives everything outside
 *      the value area its own quieter colour rather than the same colour dimmed. Both are here,
 *      and both are the reason the thing reads as an instrument.
 *
 *   3. POC AND THE VALUE AREA ARE THE READING.  Not decoration on it. The POC row is painted in
 *      the POC colour and can carry a border across the full span; the value area is bright and
 *      everything outside it steps back; VAH and VAL can throw lines out across the range.
 *
 *   4. THE RANGE IS FIXED, SO THE ANSWER MUST NOT MOVE.  The anchors are two TIMESTAMPS. Their
 *      prices are deliberately ignored - the question is "where did volume trade between these
 *      two moments", and letting a sloppy vertical drag crop the profile silently answers a
 *      different one. The bars come from the whole loaded window, not the visible slice, so
 *      scrolling half the range off screen cannot halve the profile.
 *
 * WHAT THE VALUE AREA IS, once, because two tools here disagree on the default and both are
 * right: the price range containing N% of the profile's volume, grown from the POC by taking the
 * larger neighbour at each step. The reference defaults to 68% because it approximates one
 * standard deviation; TradingView defaults to 70%. Ours is 68, and it is a setting.
 */

import { PALETTE, short, full } from './draw.js';
import { aggregateCells, valueAreaOf } from './profile.js';

/* The reference's three profile bar types, in its own words. */
export const BAR_TYPES = ['Volume', 'Delta', 'Bid-Ask'];
export const PLACEMENTS = ['Left', 'Right'];

/* A row thinner than this cannot be read, and a stack of them is the sawtooth described above:
   the gap that separates rows is a whole pixel, so under about four the gaps eat the bars and
   what is left alternates light and heavy for no reason in the market. When the chosen layout
   would draw finer, rows coarsen by whole ticks until they clear it. */
const MIN_ROW_PX = 4;
/* A hard ceiling on buckets, so a pathological tick on a long range cannot spend a frame. */
const MAX_ROWS = 300;
/* The plot's top band, owned by the chart legend. */
const LEGEND_H = 50;

export const ROW_LAYOUTS = ['Number of rows', 'Ticks per row'];

export const DEFAULTS = {
  /* The reference's own default, and the quieter one: a profile in its own colour reads as a
     separate instrument sitting behind price, where a bid-ask split in the candle colours puts a
     second teal-and-red object on a teal-and-red chart. The split is one control away. */
  barType: 'Volume',
  placement: 'Left',
  widthPct: 38,
  vaPct: 68,
  rowsLayout: 'Number of rows',
  rows: 24,
  ticksPerRow: 1,
  gradient: true,
  rotateGradient: false,
  tipGradient: false,
  showPoc: true,
  pocBorder: true,
  pocFullSpan: false,
  rawPoc: false,
  showVa: true,
  vaLine: false,
  showStats: true,
  showOhlc: false,
};

/** Read one setting off a drawing, falling back to the default. Stored keys are `frvp`-prefixed. */
export function optOf(d, k) {
  const v = d['frvp' + k[0].toUpperCase() + k.slice(1)];
  return v === undefined || v === null ? DEFAULTS[k] : v;
}

/**
 * The row grid, in PRICE.
 *
 * TWO LAYOUTS, because the two reference tools disagree and the manual spells the disagreement
 * out: TradingView cuts the range into a fixed NUMBER OF ROWS (its default is 24), Exocharts
 * takes the row height straight from the chart's tick and the manual's own advice for matching
 * the two is "make sure that the rows layout setting is set on 'ticks per row'". Both are here
 * and both are honest; the default is the number of rows, because that is the profile everyone
 * recognises and because a tick grid over a long range is hundreds of rows of static.
 *
 * Whichever layout is chosen, ONE governor sits after it: a row is never drawn thinner than it
 * can be read. It can only ever make rows COARSER, so it cannot turn a legible profile into the
 * sawtooth it exists to prevent. It is also why the grid is returned as a STEP rather than a row
 * count - the same range over the same data gives the same rows at every zoom until the zoom
 * makes them unreadable, and then it gives a whole multiple of them, never a re-cut into
 * unrelated buckets.
 */
export function rowStepFor(g, d, lo, hi) {
  const span = Math.max(1e-9, hi - lo);
  const tick = Number(d.frvpTick) > 0 ? Number(d.frvpTick) : (g.tickSize > 0 ? g.tickSize : 1);
  const byTicks = optOf(d, 'rowsLayout') === 'Ticks per row';
  /* The tick is the quantum in both layouts: a row that is not a whole number of ticks straddles
     the grid the data itself sits on, which shows up as rows that alternate light and heavy for
     no reason in the market. */
  const want = byTicks
    ? tick * Math.max(1, Math.round(optOf(d, 'ticksPerRow')))
    : span / Math.max(4, Math.min(400, Math.round(optOf(d, 'rows'))));
  let step = Math.max(tick, Math.round(want / tick) * tick);

  const pxPerPrice = Math.abs(g.yOf(lo) - g.yOf(hi)) / span;
  if (pxPerPrice > 0) {
    const minStep = MIN_ROW_PX / pxPerPrice;
    if (step < minStep) step = tick * Math.ceil(minStep / tick);
  }
  if (span / step > MAX_ROWS) step = tick * Math.ceil(span / MAX_ROWS / tick);
  return step;
}

/**
 * Build the profile over `bars` on a price grid of `step`.
 *
 * `rows` runs HIGH to LOW, like every other profile in this codebase, so index 0 is the top of the
 * range. Each row carries the price of its LOW edge and its own bid/ask/delta/total.
 */
export function buildProfile(bars, step, vaPct) {
  const cells = aggregateCells(bars);
  if (!cells.length) return null;

  let lo = Infinity;
  let hi = -Infinity;
  for (const c of cells) {
    if (c.price < lo) lo = c.price;
    if (c.price > hi) hi = c.price;
  }
  const base = Math.floor(lo / step) * step;
  const n = Math.max(1, Math.floor((hi - base) / step) + 1);

  const buckets = Array.from({ length: n }, (_, i) => ({
    price: base + i * step,
    bidVol: 0, askVol: 0, trades: 0, delta: 0, total: 0,
  }));
  for (const c of cells) {
    const b = buckets[Math.min(n - 1, Math.max(0, Math.floor((c.price - base) / step)))];
    b.bidVol += c.bidVol;
    b.askVol += c.askVol;
    b.trades += c.trades || 0;
  }
  for (const b of buckets) {
    b.delta = b.askVol - b.bidVol;
    b.total = b.bidVol + b.askVol;
  }

  const rows = buckets.filter((b) => b.total > 0).reverse(); // high -> low
  if (!rows.length) return null;

  const va = valueAreaOf(rows, Math.max(0.05, Math.min(0.999, vaPct / 100)));
  /* The RAW poc is the busiest single tick, which on a coarse grid is a different price from the
     busiest row - the reference exposes both because they answer different questions: the row is
     where the market spent its time, the tick is where one price did the work. */
  const rawPoc = valueAreaOf(cells, 0.68).poc;

  let totalVolume = 0;
  let totalDelta = 0;
  let totalTrades = 0;
  let maxTotal = 0;
  let maxDelta = 0;
  for (const r of rows) {
    totalVolume += r.total;
    totalDelta += r.delta;
    totalTrades += r.trades;
    if (r.total > maxTotal) maxTotal = r.total;
    if (Math.abs(r.delta) > maxDelta) maxDelta = Math.abs(r.delta);
  }

  return {
    rows,
    step,
    lo: rows[rows.length - 1].price,
    hi: rows[0].price + step,
    poc: va.poc,
    vah: va.vah + step,        // the value area's OUTER edges, so a line on it bounds the rows
    val: va.val,
    rawPoc,
    maxTotal: Math.max(1, maxTotal),
    maxDelta: Math.max(1, maxDelta),
    totalVolume,
    totalDelta,
    totalTrades,
  };
}

/* ------------------------------------------------------------------ colour */

/* Outside the value area gets its OWN colour rather than the value area's colour dimmed. Two
   different greys read as two different states; one grey at two alphas reads as a mistake. */
const OUT_VA = '#5c6272';

function withAlpha(hex, a) {
  const h = String(hex || '#888').replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(s.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * The reference's bar fill: dim at the origin, the bar's colour at the tip.
 *
 * `rotate` runs it down the row instead of along it, and `tip` pushes the whole ramp into the last
 * third so the colour concentrates where the bar ends - which is exactly where the eye is reading
 * the shape from. Flat fills are the setting, not the default: a wall of flat rectangles in the
 * candle colours is most of what makes a home-made profile look home-made.
 */
function barPaint(ctx, col, x0, x1, y0, y1, a, o) {
  if (!o.gradient) return withAlpha(col, a);
  const g = o.rotateGradient
    ? ctx.createLinearGradient(0, y0, 0, y1)
    : ctx.createLinearGradient(x0, 0, x1, 0);
  if (o.tipGradient) {
    g.addColorStop(0, withAlpha(col, a * 0.12));
    g.addColorStop(0.6, withAlpha(col, a * 0.3));
    g.addColorStop(1, withAlpha(col, a));
  } else {
    g.addColorStop(0, withAlpha(col, a * 0.22));
    g.addColorStop(1, withAlpha(col, a));
  }
  return g;
}

/* ------------------------------------------------------------------- stats */

/**
 * The reading that makes the tool familiar: what traded in the range, which way, and where.
 *
 * Returned as label/value pairs rather than painted here, because the same numbers belong in a
 * tooltip and in the object tree eventually, and a function that returns a picture can only ever
 * be used to draw one.
 */
export function statsOf(vp, bars, dec) {
  const buy = (vp.totalVolume + vp.totalDelta) / 2;
  const sell = (vp.totalVolume - vp.totalDelta) / 2;
  const dPct = vp.totalVolume ? (vp.totalDelta / vp.totalVolume) * 100 : 0;
  const sgn = vp.totalDelta >= 0 ? '+' : '';
  return [
    ['Vol', short(vp.totalVolume), null],
    ['Delta', `${sgn}${short(vp.totalDelta)} (${sgn}${dPct.toFixed(1)}%)`, vp.totalDelta >= 0 ? 'buy' : 'sell'],
    ['Buy', short(buy), 'buy'],
    ['Sell', short(sell), 'sell'],
    ['Trades', short(vp.totalTrades), null],
    ['POC', full(vp.poc, dec), 'poc'],
    ['VAH', full(vp.vah, dec), null],
    ['VAL', full(vp.val, dec), null],
    ['Bars', String(bars.length), null],
  ];
}

/**
 * The statistics, seated on the range in the CHART'S OWN LEGEND GRAMMAR: dim label, bright value,
 * pairs running along a line, wrapping once.
 *
 * It used to be a bordered panel with nine rows in it, floating over the candles - a dashboard
 * card pasted onto a chart, and the single loudest thing about the old tool. A chart already has
 * a way of saying numbers over the plot, at the top left, and the profile says its numbers the
 * same way. Only a knockout sits behind the text, because text over candles has to be legible and
 * a knockout is not a panel.
 */
function drawStats(ctx, vp, bars, x0, wrapW, yTop, dec, locked) {
  const pairs = statsOf(vp, bars, dec);
  const LH = 13;
  const GAP = 12;
  ctx.font = `11px ${PALETTE.uiNum || PALETTE.ui}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  /* Lay out into as many lines as the space allows before painting anything, so the knockout can
     be sized to the text rather than to a guess. The width to wrap at is the RANGE'S, not the
     plot's: run across the whole chart and nine readings become a banner, which is the same
     mistake the bordered card was making from the other direction. */
  const avail = Math.max(120, wrapW);
  const lines = [[]];
  let w = 0;
  for (const p of pairs) {
    const pw = ctx.measureText(p[0]).width + 4 + ctx.measureText(p[1]).width;
    if (w && w + GAP + pw > avail) { lines.push([]); w = 0; }
    lines[lines.length - 1].push(p);
    w += (w ? GAP : 0) + pw;
  }

  /* Never above the chart's own legend. The plot's top three rows are the symbol, the OHLC line
     and the bar's readout; a profile whose range starts high would otherwise print its statistics
     straight through them. */
  const y0 = Math.max(LEGEND_H, yTop - lines.length * LH - 4);
  ctx.globalAlpha = (locked ? 0.65 : 1) * 0.82;
  ctx.fillStyle = PALETTE.bg;
  lines.forEach((line, li) => {
    let lw = 0;
    for (const p of line) lw += (lw ? GAP : 0) + ctx.measureText(p[0]).width + 4 + ctx.measureText(p[1]).width;
    ctx.fillRect(x0 - 3, y0 + li * LH, lw + 6, LH);
  });

  ctx.globalAlpha = locked ? 0.65 : 1;
  lines.forEach((line, li) => {
    let x = x0;
    const y = y0 + li * LH + 10;
    for (const [k, v, tone] of line) {
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.fillText(k, x, y);
      x += ctx.measureText(k).width + 4;
      ctx.fillStyle = tone === 'buy' ? PALETTE.buyHi
        : tone === 'sell' ? PALETTE.sellHi
          : tone === 'poc' ? PALETTE.poc : PALETTE.ink;
      ctx.fillText(v, x, y);
      x += ctx.measureText(v).width + GAP;
    }
  });
}

/* ------------------------------------------------------------------ paint */

/**
 * Paint one fixed-range profile.
 *
 * `pts` are the anchors already in screen space; `d` is the drawing; `g` is the chart geometry.
 * Returns nothing and leaves the context's alpha at the drawing's own.
 */
export function drawFrvp(ctx, d, pts, g, { hovered, selected } = {}) {
  const o = {
    barType: optOf(d, 'barType'),
    placement: optOf(d, 'placement'),
    widthPct: optOf(d, 'widthPct'),
    vaPct: optOf(d, 'vaPct'),
    gradient: optOf(d, 'gradient'),
    rotateGradient: optOf(d, 'rotateGradient'),
    tipGradient: optOf(d, 'tipGradient'),
    showPoc: optOf(d, 'showPoc'),
    pocBorder: optOf(d, 'pocBorder'),
    pocFullSpan: optOf(d, 'pocFullSpan'),
    rawPoc: optOf(d, 'rawPoc'),
    showVa: optOf(d, 'showVa'),
    vaLine: optOf(d, 'vaLine'),
    showStats: optOf(d, 'showStats'),
    showOhlc: optOf(d, 'showOhlc'),
  };
  const dim = d.locked ? 0.65 : 1;

  const t0 = Math.min(d.points[0].t, d.points[1].t);
  const t1 = Math.max(d.points[0].t, d.points[1].t);
  const bars = (g.allBars || g.bars || []).filter((b) => b.timeStart >= t0 && b.timeStart <= t1);

  const x0 = Math.min(pts[0].x, pts[1].x);
  const x1 = Math.max(pts[0].x, pts[1].x);
  const boxW = Math.max(2, x1 - x0);

  /* The range chrome shows only while the drawing is being WORKED ON - hovered, selected, or
     still empty. The reference leaves a finished profile standing alone on the chart, and it is
     right: permanent scaffolding around every profile is most of what reads as cheap. */
  if (hovered || selected || !bars.length) {
    ctx.globalAlpha = dim * 0.05;
    ctx.fillStyle = d.color || PALETTE.inkDim;
    ctx.fillRect(x0, 0, boxW, g.priceH);
    ctx.globalAlpha = dim * 0.7;
    ctx.strokeStyle = d.color || PALETTE.inkDim;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(Math.round(x0) + 0.5, 0);
    ctx.lineTo(Math.round(x0) + 0.5, g.priceH);
    ctx.moveTo(Math.round(x1) + 0.5, 0);
    ctx.lineTo(Math.round(x1) + 0.5, g.priceH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = dim;
  }
  if (!bars.length) return;

  /* Bar prices first, so the row grid can be chosen against the range it will actually cover. */
  let plo = Infinity;
  let phi = -Infinity;
  for (const b of bars) {
    if (b.low < plo) plo = b.low;
    if (b.high > phi) phi = b.high;
  }
  if (!Number.isFinite(plo) || !Number.isFinite(phi)) return;

  const step = rowStepFor(g, d, plo, phi);
  const vp = buildProfile(bars, step, o.vaPct);
  if (!vp) return;
  const poc = o.rawPoc && Number.isFinite(vp.rawPoc) ? vp.rawPoc : vp.poc;

  /* The PROFILE lives inside the visible part of its range: anchored at the raw boundary it was
     painted at negative x the moment that boundary scrolled off, so a fixed-range profile vanished
     exactly when you zoomed into its range. The dashed boundaries still mark the true range. */
  const vx0 = Math.max(0, x0);
  const vx1 = Math.min(g.plotW, x1);
  if (vx1 - vx0 < 2) return;
  /* Width is a share of the FULL selection, so two profiles stay comparable, clamped to what is
     on screen so one cannot swamp the plot when most of its range is scrolled away. */
  const maxW = Math.max(14, Math.min(vx1 - vx0, boxW * (Math.max(5, Math.min(100, o.widthPct)) / 100)));
  const right = o.placement === 'Right';
  const baseX = right ? vx1 : vx0;
  const dir = right ? -1 : 1;

  /* The range's own candle, drawn behind the rows: the reference's "show OHLC candle", which
     answers "did this range go up or down" without leaving the profile. */
  if (o.showOhlc) {
    const open = bars[0].open;
    const close = bars[bars.length - 1].close;
    const up = close >= open;
    const col = up ? PALETTE.candleUp : PALETTE.candleDown;
    const cx = Math.round(baseX + dir * (maxW + 9)) + 0.5;
    ctx.globalAlpha = dim * 0.75;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, Math.round(g.yOf(phi)) + 0.5);
    ctx.lineTo(cx, Math.round(g.yOf(plo)) + 0.5);
    ctx.stroke();
    const yo = g.yOf(open);
    const yc = g.yOf(close);
    ctx.fillStyle = withAlpha(col, 0.55);
    ctx.fillRect(cx - 3, Math.round(Math.min(yo, yc)), 7, Math.max(1, Math.abs(yc - yo)));
    ctx.strokeRect(cx - 3.5, Math.round(Math.min(yo, yc)) + 0.5, 7, Math.max(1, Math.abs(yc - yo)));
    ctx.globalAlpha = dim;
  }

  /* ---- rows ---- */
  const volCol = d.color || PALETTE.vwap;
  let pocY = null;
  let pocRow = null;

  for (const r of vp.rows) {
    const yT = Math.round(g.yOf(r.price + step));
    const yB = Math.round(g.yOf(r.price));
    if (yB < -2 || yT > g.priceH + 2) continue;
    /* A one-pixel gap is what makes a histogram read as ROWS rather than as a smeared area, and
       it is skipped only when the row cannot afford one. */
    const h = yB - yT;
    const rh = Math.max(1, h - (h >= 4 ? 1 : 0));
    const inVa = r.price + step / 2 <= vp.vah && r.price + step / 2 >= vp.val;
    const isPoc = poc >= r.price && poc < r.price + step;
    if (isPoc) { pocY = yT + rh / 2; pocRow = { yT, rh }; }

    /* The hierarchy, in three steps and no more: the value area at strength, outside it in its
       own quieter colour, the POC row tinted towards the POC colour. `showVa` off means one flat
       state - the reference's own behaviour when the value area is not being shown.
       The POC row is a MARK, not a highlighter: filled at the POC colour and full strength it is
       a neon slab across the chart, and the row that matters most ends up the one you cannot see
       past. The border is what names it; the fill only leans that way. */
    const strong = !o.showVa || inVa;
    const a = dim * (isPoc ? 0.5 : strong ? 0.6 : 0.46);

    if (o.barType === 'Delta') {
      const w = (Math.abs(r.delta) / vp.maxDelta) * maxW;
      const col = isPoc && o.showPoc ? PALETTE.poc : r.delta >= 0 ? PALETTE.buy : PALETTE.sell;
      ctx.fillStyle = barPaint(ctx, col, baseX, baseX + dir * w, yT, yT + rh, a, o);
      ctx.fillRect(baseX, yT, dir * w, rh);
    } else if (o.barType === 'Bid-Ask') {
      /* The row's full length is still total volume; the split inside it is the balance. A level
         with the same volume can be a fight or a queue, and only the sides say which. */
      const wTot = (r.total / vp.maxTotal) * maxW;
      const wA = r.total ? (r.askVol / r.total) * wTot : 0;
      const wB = wTot - wA;
      /* EACH SIDE RAMPS OVER ITS OWN LENGTH. One gradient stretched across both segments puts its
         bright end inside whichever side happens to sit at the tip, so the buy half read dark and
         the sell half read bright on every row regardless of what traded - a lighting artefact
         that an order-flow tool must not have, because the split is the reason to look. */
      const mid = baseX + dir * wA;
      ctx.fillStyle = barPaint(ctx, strong ? PALETTE.buy : OUT_VA, baseX, mid, yT, yT + rh, a, o);
      ctx.fillRect(baseX, yT, dir * wA, rh);
      ctx.fillStyle = barPaint(ctx, strong ? PALETTE.sell : OUT_VA, mid, baseX + dir * wTot, yT, yT + rh, a * (strong ? 1 : 0.8), o);
      ctx.fillRect(mid, yT, dir * wB, rh);
    } else {
      const w = (r.total / vp.maxTotal) * maxW;
      const col = isPoc && o.showPoc ? PALETTE.poc : strong ? volCol : OUT_VA;
      ctx.fillStyle = barPaint(ctx, col, baseX, baseX + dir * w, yT, yT + rh, a, o);
      ctx.fillRect(baseX, yT, dir * w, rh);
    }
  }
  ctx.globalAlpha = dim;

  /* ---- POC ---- */
  if (o.showPoc && pocRow) {
    const px1 = o.pocFullSpan ? (right ? vx0 : vx1) : baseX + dir * maxW;
    if (o.pocBorder) {
      ctx.strokeStyle = withAlpha(PALETTE.poc, 0.62);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(baseX, Math.round(pocRow.yT) + 0.5);
      ctx.lineTo(px1, Math.round(pocRow.yT) + 0.5);
      ctx.moveTo(baseX, Math.round(pocRow.yT + pocRow.rh) - 0.5);
      ctx.lineTo(px1, Math.round(pocRow.yT + pocRow.rh) - 0.5);
      ctx.stroke();
    } else if (pocY != null) {
      ctx.strokeStyle = PALETTE.poc;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(baseX, Math.round(pocY) + 0.5);
      ctx.lineTo(px1, Math.round(pocY) + 0.5);
      ctx.stroke();
    }
  }

  /* ---- value-area lines ---- */
  if (o.showVa && o.vaLine) {
    ctx.strokeStyle = withAlpha(PALETTE.inkDim, 0.5);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    for (const p of [vp.vah, vp.val]) {
      ctx.moveTo(vx0, Math.round(g.yOf(p)) + 0.5);
      ctx.lineTo(vx1, Math.round(g.yOf(p)) + 0.5);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /* Diagnostic: cheap, read-only, and the only way to answer "why is this profile shaped like
     that" from the field without a debugger. The grid it chose is the answer nine times in ten. */
  if (typeof window !== 'undefined') {
    window.__frvpDiag = {
      tick: g.tickSize, step, rows: vp.rows.length, bars: bars.length,
      lo: vp.lo, hi: vp.hi, poc, vah: vp.vah, val: vp.val, maxW, barType: o.barType,
    };
  }

  if (o.showStats) {
    const dec = Number.isFinite(g.priceDecimals) ? g.priceDecimals : 1;
    /* Seated on the side the profile is drawn from, so the reading and the shape it describes are
       the same object rather than two things that happen to share a range. */
    const wrapW = Math.max(250, Math.min(470, boxW));
    const sx = right ? Math.max(0, vx1 - wrapW - 2) : Math.min(vx0 + 2, Math.max(0, g.plotW - wrapW - 6));
    drawStats(ctx, vp, bars, sx, wrapW, Math.max(LEGEND_H, g.yOf(vp.hi)), dec, d.locked);
    ctx.globalAlpha = dim;
  }
}
