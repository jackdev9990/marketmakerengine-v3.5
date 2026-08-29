/* REKT: liquidation bubbles.
 *
 * A liquidation is not a trade someone chose to make - it is a position being closed for them,
 * at whatever price the book offers. That is why it gets its own mark rather than joining the
 * big-trade circles: a $2M forced sell and a $2M deliberate sell mean opposite things about who
 * is in trouble.
 *
 * Which side is which, and it inverts twice, so it is written out rather than left to a colour:
 * a LONG being liquidated is sold into the book, which pushes price DOWN. So long liquidations
 * are drawn in the sell colour even though a long is a bullish position.
 *
 * Radius follows the square root of notional, so AREA carries size. Linear radius makes a $2M
 * print look forty times a $50k one and everything between them look identical.
 */

import { PALETTE, short, full, markerPath, deviceRatio, snapTo } from './draw.js';
import { withAlpha } from './tpo-render.js';

/**
 * @param {{ts:number,price:number,usd:number,side:string}[]} list
 * @param {object} geom  { yOf, xOfTime, barsW, clipTop, clipBottom }
 * @param {object} cfg   flattened rekt settings
 */

export function drawRekt(ctx, list, geom, cfg) {
  /* A liquidation's label is a plate with two numbers on it, parked beside a small shape - which
     makes the plate's edges and both baselines the only straight lines in the mark, and the only
     parts of it that can be exactly right. */
  const rdpr = deviceRatio(geom);
  const rSnap = (v) => (geom && geom.crisp === false ? v : snapTo(v, rdpr));
  const drawnLabels = [];
  if (!cfg.show || !list || !list.length) return null;

  const visible = [];
  /* AUTO-SIZE IS TAKEN OVER THE WHOLE FEED, not over what is on screen.
   *
   * Normalised against the visible slice, every bubble resized whenever the view moved: zoom into
   * a quiet ten minutes and its largest $80k print swelled to the size the day's $4M cascade had
   * a second earlier. Size is the whole message of these marks, so it has to mean the same thing
   * at every zoom - and the loaded feed is the population it is measured against. */
  let feedMax = 0;
  for (const r of list) {
    if (cfg.hideBelowUsd && r.usd < cfg.hideBelowUsd) continue;
    if (r.usd > feedMax) feedMax = r.usd;
  }
  for (const r of list) {
    if (cfg.hideBelowUsd && r.usd < cfg.hideBelowUsd) continue;
    /* xOfPrint refuses a timestamp that falls in a hole in the data; xOfTime clamps it into the
       bar before the hole, which would stack an outage's prints into a column at the seam. */
    const x = (geom.xOfPrint || geom.xOfTime)(r.ts);
    if (!Number.isFinite(x)) continue;
    /* WHERE A LIQUIDATION IS DRAWN.
     *
     * Its own price, always, unless it lies outside the candle that contains it - and then only
     * as far as that candle's edge.
     *
     * The venue reports a forced close at the price the position was closed at, which can sit
     * outside the traded range: the exchange triggers within a percentage of the stated
     * liquidation price, so a print can name a level the candle never reached. That is the case
     * "map to factual price" exists for, and it used to be implemented by snapping to the
     * candle's CLOSE - which threw away the price of every print, not just the off-market ones,
     * and stacked a whole minute of liquidations into one bubble at one level. On a 1-minute
     * chart that is the entire signal gone: which tick got hit is the thing being read.
     *
     * Clamping keeps every in-range print exactly where it happened and still pulls the
     * off-market ones onto the chart, at the edge they were closest to.
     *
     * Mapping is OPTIONAL, so a geometry that offers no bar lookup falls back to the print's own
     * price rather than throwing - an overlay that hard-crashes takes the liquidations off the
     * chart entirely, which reads as a dead feed rather than a missing convenience. */
    let price = r.price;
    if (cfg.mapToLastPrice) {
      const bar = geom.barAt ? geom.barAt(r.ts) : null;
      if (bar && Number.isFinite(bar.high) && Number.isFinite(bar.low)) {
        price = Math.min(bar.high, Math.max(bar.low, price));
      } else if (geom.priceAt) {
        price = geom.priceAt(r.ts) ?? r.price;
      }
    }
    const y = geom.yOf(price);
    if (!Number.isFinite(y) || y < geom.clipTop - 40 || y > geom.clipBottom + 40) continue;
    visible.push({ ...r, x, y });
  }
  if (!visible.length) return null;

  const maxUsd = cfg.autoSize ? Math.max(1, feedMax) : cfg.maxRadiusUsd;

  // biggest last, so a cascade's headline print is not buried under the ones around it
  visible.sort((a, b) => a.usd - b.usd);

  ctx.textAlign = 'center';
  for (const r of visible) {
    const t = maxUsd > 0 ? Math.sqrt(Math.max(0, r.usd) / maxUsd) : 0;
    const radius = Math.max(2, Math.min(cfg.maxRadius, 2 + t * (cfg.maxRadius - 2)));
    const long = r.side === 'long';
    const colour = long ? cfg.longColor : cfg.shortColor;

    ctx.fillStyle = withAlpha(colour, (cfg.fillOpacity ?? 28) / 100);
    ctx.beginPath();
    // longs get forced DOWN and shorts get forced UP, so the triangle points that way
    markerPath(ctx, cfg.shape, r.x, r.y, radius, long ? 1 : -1);
    ctx.fill();
    /* The outline is solid whatever the fill is set to. At zero opacity a shape with no stroke is
       not a subtle marker, it is a missing one - and the fill control exists so these can sit
       behind the clusters, not so they can be turned off by accident. */
    ctx.strokeStyle = withAlpha(colour, 0.95);
    ctx.lineWidth = 1;
    ctx.stroke();

    if (geom.hits) {
      geom.hits.push({
        key: `liq|${r.ts}|${r.price}|${r.usd}`,
        x: r.x, y: r.y, r: Math.max(radius, 4), kind: 'liq',
        side: long ? 'long' : 'short', usd: r.usd, price: r.price, at: r.ts, fills: 0,
      });
    }

    if (!cfg.showValue) continue;
    /* A label per bubble was a wall of black boxes on a phone: a cascade prints dozens of
       liquidations in a few minutes, and every one of them carried a two-line caption over the
       candles. Only a bubble large enough to matter gets one, and never on top of the previous
       label - the bubbles themselves still show every print. */
    if (radius < 8) continue;
    if (drawnLabels.some((b) => Math.abs(b.x - r.x) < 60 && Math.abs(b.y - r.y) < 24)) continue;
    /* And not over a caption another overlay has already claimed - the level tags are boxed text
       at fixed heights, and a liquidation label printing through one is two labels lost. */
    if (geom.reserved && geom.reserved.some((b) => !(r.x - 70 > b.x1 || r.x + 8 < b.x0
      || r.y + 14 < b.y0 || r.y - 14 > b.y1))) continue;
    drawnLabels.push({ x: r.x, y: r.y });

    /* The label sits in a box to the LEFT of the bubble, two lines: size over price. Centring it
       inside the circle - which is what this did first - hides it the moment a print is small,
       and small is what most prints are. */
    const sizeText = cfg.shortNumbers ? short(r.usd) : full(r.usd, 0);
    const priceText = full(r.price, r.price >= 1000 ? 0 : 2);
    const fs = 10;
    ctx.font = `${fs}px ${cfg.font || PALETTE.mono}`;
    ctx.textAlign = 'right';

    const w = Math.max(ctx.measureText(sizeText).width, ctx.measureText(priceText).width);
    const bx = r.x - radius - 4;
    if (cfg.boxBehindText) {
      ctx.fillStyle = cfg.backgroundColor;
      const px0 = rSnap(bx - w - 4);
      const py0 = rSnap(r.y - fs - 2);
      ctx.fillRect(px0, py0, rSnap(bx + 4) - px0, rSnap(r.y + fs + 2) - py0);
    }
    ctx.fillStyle = cfg.textColor;
    ctx.fillText(sizeText, rSnap(bx), rSnap(r.y - 1));
    ctx.fillText(priceText, rSnap(bx), rSnap(r.y + fs - 1));
    ctx.textAlign = 'center';
  }
  ctx.textAlign = 'left';
  /* The size key speaks one language for every mark on this chart, so a liquidation states its
     scale in the shape drawSizeKeys already understands. Radius here runs from 2 to the panel's
     maximum with no separate cap, which is that builder's cfg with the two set equal. */
  return {
    scale: { lo: 0, hi: Math.max(1, maxUsd), basis: cfg.autoSize ? 'feed' : 'fixed' },
    cfg: {
      label: 'liquidations', sizeKey: cfg.sizeKey, shape: cfg.shape, font: cfg.font,
      minRadius: 2, maxRadius: cfg.maxRadius, hardCap: cfg.maxRadius,
      fillOpacity: cfg.fillOpacity, bodyBuy: cfg.longColor, borderBuy: cfg.longColor,
    },
  };
}

/* -------------------------------------------------------------- settings map */

export function buildRektConfig(cfg, font) {
  return {
    font,
    show: cfg('rekt.show'),
    mapToLastPrice: cfg('rekt.mapToLastPrice'),
    shape: cfg('rekt.shape'),
    fillOpacity: cfg('rekt.fillOpacity'),
    autoSize: cfg('rekt.circleAutoSize'),
    sizeKey: cfg('rekt.sizeKey'),
    maxRadius: cfg('rekt.maxCircleRadius'),
    maxRadiusUsd: cfg('rekt.maxRadiusUsd'),
    hideBelowUsd: cfg('rekt.hideOrdersLessThan'),
    showValue: cfg('rekt.showOrderVolumeAndPrice'),
    shortNumbers: cfg('rekt.shortNumbers'),
    boxBehindText: cfg('rekt.boxBehindText'),
    /* Untouched colours follow the theme - see the note in bigtrades.js. A black plate with white
       text is right on the dark appearances and is two strangers on the white one. */
    backgroundColor: cfg('rekt.backgroundColor') === '#111111'
      ? PALETTE.panel : cfg('rekt.backgroundColor'),
    textColor: cfg('rekt.textColor') === '#ffffff' ? PALETTE.ink : cfg('rekt.textColor'),
    longColor: cfg('colors.rektLong'),
    shortColor: cfg('colors.rektShort'),
  };
}
