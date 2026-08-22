/* RESTING LIMIT ORDERS, ON THE CHART.
 *
 * The owner's description, verbatim: "lines underneath, to see where the resting limit orders are
 * sitting, and it always constantly updates."
 *
 * This is a different picture to the two the app already draws from a book, and the difference is
 * worth naming because all three are easy to confuse.
 *
 *   The DOM column   answers "what is the ladder RIGHT NOW", in its own scale, beside the chart.
 *   The heatmap      answers "where has size rested OVER TIME", as a price x time grid.
 *   These lines      answer "where is size resting relative to the price I am watching" - on the
 *                    chart's own axis, so a level lines up with the candles that will hit it.
 *
 * A book has hundreds of levels and nearly all of them are noise: one or two lots parked a tick
 * apart, gone before the next candle. Drawing all of them is a grey wash, so this draws the ones
 * that are actually large relative to what else is out there, and draws them at an intensity that
 * says how large. That threshold is the whole design - the useful reading is "there is a wall at
 * 79,500", never "there are four hundred levels".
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

/** How far along the chart a level's line runs. */
export const EXTENTS = ['Full width', 'Right half', 'Right quarter', 'Right edge only'];
export const WEIGHTS = ['By size', 'Uniform'];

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
 * @param {object} geom  { yOf, tick, left, barsW, clipTop, clipBottom, priceLo, priceHi }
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

  /* THE SCALE IS THE LARGEST ROW ON SCREEN, and that is the right reference here rather than the
     decayed quantile the DOM column uses. The column is read as a shape and wants ordinary depth
     to set its widths; this is read as "where are the walls", so the wall itself is the unit and
     everything else is measured against it. */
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

  /* Where the line starts. Full width is the honest default - a resting order exists at that
     price for the whole time the chart is showing - but a wall of full-width lines competes with
     the candles, so the shorter extents park them against the axis where price is heading. */
  const frac = cfg.extend === 'Right half' ? 0.5
    : cfg.extend === 'Right quarter' ? 0.25
      : cfg.extend === 'Right edge only' ? 0.08 : 1;
  const x1 = left + barsW;
  const x0 = x1 - barsW * frac;

  const alphaMax = clamp(cfg.opacity / 100, 0.02, 1);
  const bySize = cfg.weight === 'By size';
  const font = PALETTE.uiNum;

  /* Smallest first, so the walls are drawn last and nothing overlaps a wall's label. */
  const order = [...kept].sort((a, b) => a.size - b.size);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, clipTop, barsW, clipBottom - clipTop);
  ctx.clip();

  for (const r of order) {
    const y = Math.round(yOf(r.price + bin / 2)) + 0.5;
    if (y < clipTop || y > clipBottom) continue;
    const k = r.size / max;
    /* A square root rather than a straight ratio: resting size is heavily skewed - one wall and a
       hundred ordinary levels - and on a linear scale everything but the wall renders at an alpha
       nobody can see. */
    const a = alphaMax * (0.18 + 0.82 * Math.sqrt(k));
    const col = r.isBid ? cfg.bidColor : cfg.askColor;
    ctx.strokeStyle = withAlpha(col, a);
    ctx.lineWidth = bySize ? clamp(1 + Math.round(k * (cfg.maxThickness - 1)), 1, cfg.maxThickness) : 1;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
  }

  /* Labels only on the walls. A number beside every line is the grey wash the threshold exists to
     prevent, arriving by another route. */
  if (cfg.showLabels) {
    const top = [...kept].sort((a, b) => b.size - a.size).slice(0, Math.max(0, cfg.labelCount));
    ctx.font = `10px ${font}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    /* Two walls a few dollars apart print two labels on the same pixels, and the pair is less
       readable than either alone. Taken biggest first, a label that would land on one already
       placed is simply not drawn - its line is still there, and the number it would have carried
       is the smaller of the two. */
    const placed = [];
    for (const r of top) {
      const y = Math.round(yOf(r.price + bin / 2)) + 0.5;
      if (y < clipTop + 6 || y > clipBottom - 6) continue;
      if (placed.some((py) => Math.abs(py - y) < 14)) continue;
      placed.push(y);
      const label = short(r.size);
      const w = ctx.measureText(label).width + 8;
      ctx.fillStyle = withAlpha(PALETTE.bg, 0.75);
      ctx.fillRect(x1 - w - 4, y - 7, w, 14);
      ctx.fillStyle = r.isBid ? cfg.bidColor : cfg.askColor;
      ctx.fillText(label, x1 - 8, y);
    }
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
  }
  ctx.restore();
  return kept.length;
}
