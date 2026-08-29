/* RESTING LIMIT ORDERS, ON THE CHART - drawn the way the reference terminal draws them.
 *
 * The owner showed the picture to match: a depth histogram hanging off the price axis. Every
 * resting level is a solid bar anchored at the right edge of the chart, running LEFT, and its
 * LENGTH is its size. Asks above price, bids below, in two solid colours. That is the whole
 * grammar - a wall at 79,500 is simply a long bar at 79,500, and it stays visible however far
 * the chart is zoomed out, which is what this view is for: seeing the limit orders parked a long
 * way from price while reading a bigger timeframe.
 *
 * The first version of this file drew fixed-length LINES across the chart and said size with
 * opacity and thickness. That reads at the touch and fails at a glance: brightness is not a
 * quantity anyone can compare across a screen, and length is. So size is length now, and the
 * only thing opacity does is sit the layer under the candles.
 *
 * This is a different picture to the two the app already draws from a book, and the difference is
 * worth naming because all three are easy to confuse.
 *
 *   The DOM column   answers "what is the ladder RIGHT NOW", in its own scale, beside the chart.
 *   The heatmap      answers "where has size rested OVER TIME", as a price x time grid.
 *   These bars       answer "where is size resting relative to the price I am watching" - on the
 *                    chart's own axis, so a level lines up with the candles that will hit it.
 *
 * HONESTY, same two boundaries the DOM column carries:
 *   - The book is LIVE and has no archive, so nothing here can be rewound. During a replay, or on
 *     a chart wound back to an earlier day, these do not draw at all rather than painting today's
 *     book over last Tuesday - which would be showing the future in the most direct way there is.
 *   - The venue publishes a bounded ladder. Nothing is drawn beyond its edge, because an empty
 *     stretch of chart means "no large orders here" and it must not also mean "not told".
 */
import { PALETTE, short } from './draw.js';
import { withAlpha } from './tpo-render.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/* Bin sizes offered, as a multiple of the chart's tick. Auto keeps the count of drawn rows sane
   on a wide view without the user having to think about it. */
export const BINS = ['Auto', 'Chart tick', 'x2', 'x5', 'x10', 'x25', 'x50', 'x100'];

function binOf(mode, tick, priceSpan) {
  if (mode === 'Chart tick') return tick;
  if (mode !== 'Auto') {
    const m = parseInt(String(mode).slice(1), 10);
    return tick * (Number.isFinite(m) ? m : 1);
  }
  /* Auto: about three hundred bins across whatever price range is on screen, rounded to a whole
     number of ticks. Fewer and a wall loses its shape; more and neighbouring levels land on the
     same pixel row anyway, which costs work and buys nothing. */
  const want = priceSpan / 300;
  return Math.max(tick, Math.round(want / tick) * tick);
}

/**
 * @param {{b:[number,number][], a:[number,number][], lo:number|null, hi:number|null}} book
 * @param {object} geom  { yOf, tick, left, barsW, clipTop, clipBottom, dpr, priceLo, priceHi }
 * @param {object} cfg   flattened dbook.* settings
 * @returns {number} how many levels were drawn - the legend says so, so a threshold that hides
 *                   everything reads as a threshold rather than as a broken feed.
 */
export function drawBookLines(ctx, book, geom, cfg) {
  if (!cfg.show || !book) return 0;
  const bids = book.b || [];
  const asks = book.a || [];
  if (!bids.length && !asks.length) return 0;

  const { yOf, left, barsW, clipTop, clipBottom, priceLo, priceHi } = geom;
  /* WHOLE DEVICE PIXELS. On a display at 125% or 150% - the common Windows setting - rounding in
     CSS space still lands between two physical pixels, and a histogram of one-to-three-pixel
     rows drawn across pixel boundaries is a smear. Snapping happens in the units the screen has. */
  const dpr = geom.dpr || 1;
  const snap = (v) => Math.round(v * dpr) / dpr;
  const span = Math.max(1e-9, priceHi - priceLo);
  const bin = binOf(cfg.bin, geom.tick, span);
  const mid = bids.length && asks.length ? (bids[0][0] + asks[0][0]) / 2
    : (bids[0]?.[0] ?? asks[0]?.[0] ?? 0);

  /* Only what is on screen, and only what is inside the requested distance from price. Binning
     the whole thousand-level book to draw the forty rows the chart can show is work thrown away
     on every frame the book updates, which is ten a second. */
  const reach = cfg.rangePercent > 0 ? mid * (cfg.rangePercent / 100) : Infinity;
  const rows = new Map();   // binPrice -> { bid, ask }
  const take = (levels, key) => {
    for (let i = 0; i < levels.length; i++) {
      const p = levels[i][0];
      if (p < priceLo || p > priceHi) continue;
      if (Math.abs(p - mid) > reach) continue;
      const b = Math.floor(p / bin) * bin;
      let r = rows.get(b);
      if (!r) { r = { bid: 0, ask: 0 }; rows.set(b, r); }
      r[key] += levels[i][1];
    }
  };
  take(bids, 'bid');
  take(asks, 'ask');
  if (!rows.size) return 0;

  /* THE SCALE IS THE LARGEST ROW ON SCREEN. This view is read as "where are the walls", so the
     wall itself is the unit and everything else is measured against it - which also means the
     bars rescale as the chart is zoomed, exactly as the reference tool's do. */
  let max = 0;
  const flat = [];
  for (const [price, r] of rows) {
    const size = Math.max(r.bid, r.ask);
    if (size <= 0) continue;
    flat.push({ price, size, isBid: r.bid >= r.ask });
    if (size > max) max = size;
  }
  if (!max) return 0;

  const floor = max * (cfg.minPercent / 100);
  const kept = flat.filter((r) => r.size >= floor)
    .sort((x, y) => y.size - x.size)
    .slice(0, Math.max(1, cfg.maxLines));
  if (!kept.length) return 0;

  /* How much of the chart the biggest bar may take. A quarter of the pane is a wall you cannot
     miss; the ordinary book is a fringe against the axis, which is the reference look. */
  const x1 = left + barsW;
  const maxBarW = Math.max(8, barsW * clamp(cfg.barWidth, 2, 60) / 100);
  const alpha = clamp(cfg.opacity / 100, 0.05, 1);

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, clipTop, barsW, clipBottom - clipTop);
  ctx.clip();

  for (const r of kept) {
    /* The row occupies its bin's own strip of price, so at a fine zoom the bars tile into a
       profile and at a coarse zoom each is a crisp one-pixel line - LENGTH carries the size
       either way. A one-device-pixel gap keeps adjacent rows from fusing into a slab. */
    const yTopRaw = yOf(r.price + bin);
    const yBotRaw = yOf(r.price);
    const yTop = snap(Math.min(yTopRaw, yBotRaw));
    const h = Math.max(1 / dpr, snap(Math.abs(yBotRaw - yTopRaw)) - (Math.abs(yBotRaw - yTopRaw) >= 3 ? 1 / dpr : 0));
    if (yTop + h < clipTop || yTop > clipBottom) continue;
    /* LINEAR, not square-rooted: the whole point of this drawing is that a wall ten times the
       ordinary level is ten times as long. The floor keeps the one-lot fringe visible as dots
       against the axis rather than vanishing. */
    const w = Math.max(2 / dpr, snap((r.size / max) * maxBarW));
    ctx.fillStyle = withAlpha(r.isBid ? cfg.bidColor : cfg.askColor, alpha);
    ctx.fillRect(snap(x1 - w), yTop, w, h);
  }

  /* Labels only on the walls. A number beside every bar is the grey wash the threshold exists to
     prevent, arriving by another route. */
  if (cfg.showLabels) {
    const top = [...kept].slice(0, Math.max(0, cfg.labelCount));
    ctx.font = `10px ${PALETTE.uiNum}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    /* Two walls a few dollars apart print two labels on the same pixels, and the pair is less
       readable than either alone. Taken biggest first, a label that would land on one already
       placed is simply not drawn - its bar is still there, and the number it would have carried
       is the smaller of the two. */
    const placed = [];
    for (const r of top) {
      const y = Math.round(yOf(r.price + bin / 2)) + 0.5;
      if (y < clipTop + 6 || y > clipBottom - 6) continue;
      if (placed.some((py) => Math.abs(py - y) < 14)) continue;
      placed.push(y);
      const label = short(r.size);
      const w = ctx.measureText(label).width + 8;
      const bw = snap((r.size / max) * maxBarW);
      ctx.fillStyle = withAlpha(PALETTE.bg, 0.8);
      ctx.fillRect(x1 - bw - w - 6, y - 7, w, 14);
      ctx.fillStyle = r.isBid ? cfg.bidColor : cfg.askColor;
      ctx.fillText(label, x1 - bw - 10, y);
    }
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
  }
  ctx.restore();
  return kept.length;
}
