/* Big trades: circles on the chart, sized by notional.
 *
 * Three sources, three panels, one renderer:
 *
 *   limit   individual large fills against resting orders   (from the day's archive)
 *   market  consecutive fills merged into one aggressive order (same archive, one pass)
 *   live    the streaming tape, drawn as a flow beside the forming bar
 *
 * The size mapping is the part worth getting right. A linear radius makes a $2M print look 40x a
 * $50k one and everything in between look identical, so radius follows the square root of
 * notional: area, not radius, carries the size. Auto-scale normalises against the largest print
 * currently on screen, which is what keeps a quiet hour readable and a violent one honest.
 */

import { PALETTE, short, full, markerPath } from './draw.js';
import { withAlpha } from './tpo-render.js';

/** Radius from notional. Area-proportional, clamped between the min radius and the hard cap. */
function radiusOf(usd, maxUsd, cfg) {
  const t = maxUsd > 0 ? Math.sqrt(Math.max(0, usd) / maxUsd) : 0;
  const r = cfg.minRadius + t * (cfg.maxRadius - cfg.minRadius);
  return Math.max(cfg.minRadius, Math.min(cfg.hardCap, r));
}

/* One builder, shared with the liquidation markers - see draw.js. The local copy sized every
 * shape from the radius at face value, so a square reached into its corners at r*1.41 and covered
 * a third more area than the circle it replaced: switching shape made every print look bigger,
 * which on a chart whose entire message is size is not a cosmetic difference. */
const shapePath = (ctx, shape, x, y, r) => markerPath(ctx, shape, x, y, r);

/**
 * @param {{t:number,p:number,usd:number,side:string,n?:number}[]} trades
 * @param {object} geom  { yOf, xOfTime, barsW, clipTop, clipBottom }
 * @param {object} cfg   one panel's flattened settings
 */
export function drawBigTrades(ctx, trades, geom, cfg) {
  if (!cfg.show || !trades || !trades.length) return;

  const visible = [];
  for (const t of trades) {
    if (cfg.filterBelow && t.usd < cfg.filterBelow) continue;
    if (cfg.filterAbove && t.usd > cfg.filterAbove) continue;
    const x = geom.xOfTime(t.t);
    if (!Number.isFinite(x) || x < -40 || x > geom.barsW + 40) continue;
    visible.push({ ...t, x });
  }
  if (!visible.length) return;

  /* Primary auto-filter. The reference documents this as "1 -> few trades, 50 -> lot of trades",
   * and 0 to disable, so it is a share of the distribution rather than an absolute size: keep the
   * top `sensitivity` percent of what is on screen. That is what makes one setting work on a quiet
   * altcoin and on BTC without touching it - an absolute threshold never does. */
  if (cfg.sensitivity > 0 && cfg.sensitivity < 100 && visible.length > 4) {
    const sorted = visible.map((t) => t.usd).sort((a, b) => b - a);
    const keep = Math.max(1, Math.round((sorted.length * cfg.sensitivity) / 100));
    const floor = sorted[keep - 1];
    for (let i = visible.length - 1; i >= 0; i--) if (visible[i].usd < floor) visible.splice(i, 1);
  }

  const maxUsd = cfg.autoScale
    ? visible.reduce((m, t) => Math.max(m, t.usd), 1)
    : Math.max(1, cfg.filterBelow * 20);

  /* Sorting decides what ends up on top when two prints share a level. */
  if (cfg.sorting === 'Largest On Top') visible.sort((a, b) => a.usd - b.usd);
  else if (cfg.sorting === 'First On Top') visible.sort((a, b) => b.t - a.t);
  else visible.sort((a, b) => a.t - b.t);

  const placed = [];
  const drawnLabels = [];
  ctx.textAlign = 'center';

  for (const t of visible) {
    const r = radiusOf(t.usd, maxUsd, cfg);
    const buy = t.side === 'buy';
    let x = t.x + (buy ? cfg.splitHorizontally : -cfg.splitHorizontally);
    let y = geom.yOf(t.p) + (cfg.offsetPct / 100) * r;
    if (y < geom.clipTop - r || y > geom.clipBottom + r) continue;

    /* Smart overlap: nudge rather than stack, so two prints never hide each other entirely. */
    if (cfg.smartOverlap) {
      let guard = 0;
      while (guard++ < 12 && placed.some((p) => Math.hypot(p.x - x, p.y - y) < (p.r + r) - cfg.smartOverlapDistance)) {
        y += (r + cfg.smartOverlapDistance) * (buy ? 1 : -1) * 0.6;
      }
    }
    placed.push({ x, y, r });

    if (cfg.body) {
      const base = buy ? cfg.bodyBuy : cfg.bodySell;
      if (cfg.look3d) {
        // a light top-left and a darker bottom-right read as a sphere without a gradient stop list
        const g = ctx.createRadialGradient
          ? ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r)
          : null;
        if (g) {
          g.addColorStop(0, withAlpha(base, 0.95));
          g.addColorStop(1, withAlpha(base, 0.45));
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = withAlpha(base, 0.75);
        }
      } else {
        /* The Rekt recipe: the body is a WASH at the configured opacity, and the solid outline
           below carries the shape. A solid 75% disc was a different species of marker from the
           liquidation bubbles beside it, and the owner asked for one template, correctly. */
        ctx.fillStyle = withAlpha(base, (cfg.fillOpacity ?? 28) / 100);
      }
      shapePath(ctx, cfg.shape, x, y, r);
      ctx.fill();
    }

    if (cfg.border) {
      ctx.strokeStyle = buy ? cfg.borderBuy : cfg.borderSell;
      ctx.lineWidth = cfg.borderWidth;
      shapePath(ctx, cfg.shape, x, y, r);
      ctx.stroke();
    }

    if (cfg.line) {
      ctx.strokeStyle = withAlpha(buy ? cfg.lineBuy : cfg.lineSell, 0.5);
      ctx.lineWidth = cfg.lineWidth;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(geom.barsW, y);
      ctx.stroke();
    }

    if (cfg.showText && r >= cfg.hideTextBelowRadius) {
      /* The label is Rekt's, verbatim: size over price, 10px, right-aligned in a box to the
         LEFT of the bubble, and never on top of a neighbour's label. Centring text inside the
         circle hid it the moment a print was small, and small is what most prints are. */
      if (!drawnLabels.some((b) => Math.abs(b.x - x) < 60 && Math.abs(b.y - y) < 24)) {
        drawnLabels.push({ x, y });
        const sizeText = cfg.shortNumbers ? short(t.usd) : full(t.usd, 0);
        const priceText = full(t.p, t.p >= 1000 ? 0 : 2);
        const fs = 10;
        ctx.font = `${fs}px ${cfg.font || PALETTE.mono}`;
        ctx.textAlign = 'right';
        const w = Math.max(ctx.measureText(sizeText).width, ctx.measureText(priceText).width);
        const bx = x - r - 4;
        if (cfg.boxBehindText) {
          ctx.fillStyle = cfg.backgroundColor;
          ctx.fillRect(bx - w - 4, y - fs - 2, w + 8, fs * 2 + 4);
        }
        ctx.fillStyle = buy ? cfg.textBuy : cfg.textSell;
        ctx.fillText(sizeText, bx, y - 1);
        ctx.fillText(priceText, bx, y + fs - 1);
        ctx.textAlign = 'center';
      }
    }
  }
  ctx.textAlign = 'left';
}

/**
 * Live flow: the streaming tape as a moving column of prints beside the forming bar.
 *
 * Position here is not time-on-the-x-axis, it is ORDER of arrival: each print steps one place
 * along the flow, so the newest sits at the anchor and older ones march away. That is why the
 * panel calls it Steps/s rather than a timeframe - the chart's own time scale does not apply.
 *
 * @param {object[]} trades  newest last
 * @param {number} nowMs     the clock this frame was drawn at, passed in so the renderer stays pure
 */
export function drawLiveFlow(ctx, trades, geom, cfg, flow, nowMs) {
  if (!cfg.show || !trades || !trades.length) return;

  const anchorX = flow.anchorToLast
    ? Math.min(geom.barsW - 2, geom.lastBarX + flow.anchorPaddingLeft)
    : geom.barsW - flow.drawWindowPaddingRight;
  const dir = flow.flowDirection === 'Left To Right' ? 1 : -1;
  const width = Math.max(20, flow.drawWindowWidth);

  const filtered = trades.filter((t) =>
    (!cfg.filterBelow || t.usd >= cfg.filterBelow) && (!cfg.filterAbove || t.usd <= cfg.filterAbove));
  if (!filtered.length) return;

  const maxUsd = cfg.autoScale ? filtered.reduce((m, t) => Math.max(m, t.usd), 1) : Math.max(1, cfg.filterBelow * 20);
  const stepPx = 1 + flow.stepSpacing;

  for (let i = filtered.length - 1; i >= 0; i--) {
    const t = filtered[i];
    const age = flow.timeFlow ? Math.max(0, (nowMs - t.t) / 1000) * flow.flowSpeed : (filtered.length - 1 - i);
    const x = anchorX + dir * age * stepPx;
    // Skip rather than stop: the buffer is bounded, and one out-of-order print from a reconnect
    // must not blank the whole flow.
    if (dir < 0 && x < anchorX - width) continue;
    if (dir > 0 && x > anchorX + width) continue;
    if (x < -20 || x > geom.barsW + 20) continue;

    const r = radiusOf(t.usd, maxUsd, cfg);
    const y = geom.yOf(t.p);
    if (!Number.isFinite(y) || y < geom.clipTop - r || y > geom.clipBottom + r) continue;
    const buy = t.side === 'buy';

    if (cfg.body) {
      ctx.fillStyle = withAlpha(buy ? cfg.bodyBuy : cfg.bodySell, cfg.look3d ? 0.85 : 0.7);
      shapePath(ctx, 'Circle', x, y, r);
      ctx.fill();
    }
    if (cfg.border) {
      ctx.strokeStyle = buy ? cfg.borderBuy : cfg.borderSell;
      ctx.lineWidth = cfg.borderWidth;
      shapePath(ctx, 'Circle', x, y, r);
      ctx.stroke();
    }
    if (cfg.line) {
      ctx.strokeStyle = withAlpha(buy ? cfg.lineBuy : cfg.lineSell, 0.35);
      ctx.lineWidth = cfg.lineWidth;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(anchorX, y);
      ctx.stroke();
    }
    if (cfg.showText && r >= cfg.hideTextBelowRadius) {
      const size = Math.max(7, Math.min(cfg.textMaxSize, r));
      ctx.font = `${size}px ${cfg.font || PALETTE.mono}`;
      ctx.fillStyle = buy ? cfg.textBuy : cfg.textSell;
      ctx.textAlign = 'center';
      ctx.fillText(short(t.usd), x, y + size * 0.35);
      ctx.textAlign = 'left';
    }
  }
}

/* -------------------------------------------------------------- settings map */

/** One panel's settings, flattened. `live` panels have no shape or offset controls. */
export function buildBigTradeConfig(cfg, group, font) {
  const g = (k) => cfg(`${group}.${k}`);
  const has = (k) => cfg(`${group}.${k}`) !== undefined;
  return {
    font,
    show: g('show'),
    shape: has('shape') ? g('shape') : 'Circle',
    minRadius: g('minRadius'),
    maxRadius: g('maxRadius'),
    hardCap: g('hardCap'),
    sensitivity: has('sensitivity') ? g('sensitivity') : 0,
    autoScale: g('autoScale'),
    sorting: has('sorting') ? g('sorting') : 'Last On Top',
    filterBelow: g('filterBelow'),
    filterAbove: g('filterAbove'),
    look3d: g('look3d'),
    fillOpacity: has('fillOpacity') ? g('fillOpacity') : 28,
    shortNumbers: has('shortNumbers') ? g('shortNumbers') : true,
    boxBehindText: has('boxBehindText') ? g('boxBehindText') : true,
    backgroundColor: has('backgroundColor') ? g('backgroundColor') : '#111111',
    body: g('body'), bodyBuy: g('bodyBuy'), bodySell: g('bodySell'),
    border: g('border'), borderBuy: g('borderBuy'), borderSell: g('borderSell'), borderWidth: g('borderWidth'),
    line: has('line') ? g('line') : false,
    lineBuy: has('lineBuy') ? g('lineBuy') : '#000000',
    lineSell: has('lineSell') ? g('lineSell') : '#000000',
    lineWidth: has('lineWidth') ? g('lineWidth') : 1,
    showText: g('showText'), textBuy: g('textBuy'), textSell: g('textSell'), textMaxSize: g('textMaxSize'),
    hideTextBelowRadius: g('hideTextBelowRadius'),
    smartOverlap: g('smartOverlap'),
    smartOverlapDistance: g('smartOverlapDistance'),
    textPadding: g('textPadding'),
    behindCandles: has('behindCandles') ? g('behindCandles') : false,
    offsetPct: has('offsetPct') ? g('offsetPct') : 0,
    splitHorizontally: has('splitHorizontally') ? g('splitHorizontally') : 0,
    mergeWindowMs: has('mergeWindowMs') ? g('mergeWindowMs') : 100,
  };
}

/** The Live II panel: how the flow moves, rather than what it looks like. */
export function buildFlowConfig(cfg) {
  return {
    behindCpr: cfg('btFlow.behindCpr'),
    timeFlow: cfg('btFlow.timeFlow'),
    flowSpeed: cfg('btFlow.flowSpeed'),
    stepSpacing: cfg('btFlow.stepSpacing'),
    flowDirection: cfg('btFlow.flowDirection'),
    anchorToLast: cfg('btFlow.anchorToLast'),
    anchorPaddingLeft: cfg('btFlow.anchorPaddingLeft'),
    drawWindowWidth: cfg('btFlow.drawWindowWidth'),
    drawWindowPaddingRight: cfg('btFlow.drawWindowPaddingRight'),
  };
}
