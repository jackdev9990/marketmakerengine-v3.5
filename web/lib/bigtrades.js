/* Big trades: circles on the chart, sized by notional.
 *
 * Three sources, three panels, one renderer:
 *
 *   limit   individual large fills against resting orders   (from the day's archive)
 *   market  consecutive fills merged into one aggressive order (same archive, one pass)
 *   live    the streaming tape, drawn as a flow beside the forming bar
 *
 * TWO RULES, and most of what follows is a consequence of them.
 *
 * 1. A PRINT IS DRAWN WHERE IT HAPPENED. Its centre is exactly (time, price) - the same x the
 *    candle at that instant stands on, the same y the price axis reads. Nothing may move it: not
 *    an offset from the candle, not a neighbour it overlaps, not a buy-sell split. This renderer
 *    used to do all three, and the result was a print captioned "2.00M at 77,285" sitting 110
 *    pixels away from 77,285 - a mark whose entire job is to say WHERE, saying the wrong where.
 *    Captions declutter; the circles never move. Exocharts is the same, and its own setting names
 *    say so: Smart Overlap is `text_smart`, a TEXT control. Reading it as a bubble control is
 *    what stacked the bubbles into a column.
 *
 * 2. WHAT IS DRAWN MAY NOT DEPEND ON THE VIEW. The size mapping and the auto-filter were both
 *    computed from whatever happened to be on screen, so zooming resized every circle and made a
 *    third of them appear and disappear - the chart looked like it was rewriting the past. Both
 *    read the whole day now (`Day`), or absolute dollars (`Fixed`), and the view-relative
 *    behaviour survives as an option rather than as the only way it works.
 *
 * The mapping itself is area-proportional: radius follows the square root of notional, so a $2M
 * print reads as twice a $500k one rather than four times it.
 */

import { PALETTE, short, full, markerPath, deviceRatio, snapTo } from './draw.js';
import { withAlpha } from './tpo-render.js';

/* One builder, shared with the liquidation markers - see draw.js. The local copy sized every
 * shape from the radius at face value, so a square reached into its corners at r*1.41 and covered
 * a third more area than the circle it replaced: switching shape made every print look bigger,
 * which on a chart whose entire message is size is not a cosmetic difference. */
const shapePath = (ctx, shape, x, y, r) => markerPath(ctx, shape, x, y, r);

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

/**
 * Dollars to radius.
 *
 * `scale.lo` is the notional drawn at the minimum radius and `scale.hi` the one drawn at the
 * maximum; between them it follows sqrt, above it the hard cap. The scale is data rather than a
 * closure so the size key can print the very numbers the circles were drawn from.
 */
export function radiusOf(usd, scale, cfg) {
  const span = scale.hi - scale.lo;
  const t = span > 0 ? Math.sqrt(clamp01((usd - scale.lo) / span)) : 0;
  const r = cfg.minRadius + t * (cfg.maxRadius - cfg.minRadius);
  return Math.max(cfg.minRadius, Math.min(cfg.hardCap, r));
}

/* The day's population, memoised on the array it was computed from.
 *
 * The value filters and the percentile auto-filter both read the WHOLE day, and a day is up to
 * eight thousand prints per panel. Recomputing that every frame - and a pan is sixty frames a
 * second - would cost more than the rest of the overlay put together, so it is cached against the
 * trades array itself: a new array means a new day, a new symbol or a reload, which is exactly
 * when it has to be recomputed. */
const poolCache = new WeakMap();

function poolFor(trades, cfg) {
  const sig = `${cfg.filterBelow}|${cfg.filterAbove}|${cfg.sensitivity}`;
  const hit = poolCache.get(trades);
  if (hit && hit.sig === sig) return hit;

  let pool = trades;
  if (cfg.filterBelow || cfg.filterAbove) {
    pool = pool.filter((t) => (!cfg.filterBelow || t.usd >= cfg.filterBelow)
      && (!cfg.filterAbove || t.usd <= cfg.filterAbove));
  }
  /* The primary auto-filter. The reference documents it as "1 -> few trades, 50 -> lot of
   * trades", so it is a share of the distribution rather than an absolute size: keep the top
   * `sensitivity` percent. That is what makes one setting work on a quiet altcoin and on BTC
   * without being touched - and it is taken over the DAY, so panning and zooming cannot change
   * which prints qualify. Taken over the visible slice, as it was, zooming into a quiet hour
   * promoted noise into the top decile and zooming out demoted it again. */
  if (cfg.sensitivity > 0 && cfg.sensitivity < 100 && pool.length > 4) {
    const sorted = pool.map((t) => t.usd).sort((a, b) => b - a);
    const keep = Math.max(1, Math.round((sorted.length * cfg.sensitivity) / 100));
    const floor = sorted[keep - 1];
    pool = pool.filter((t) => t.usd >= floor);
  }
  const dayMax = pool.reduce((m, t) => Math.max(m, t.usd), 0);
  const out = { sig, pool, dayMax };
  poolCache.set(trades, out);
  return out;
}

/* A SETTING THAT WAS NEVER TOUCHED SHOULD FOLLOW THE THEME.
 *
 * The caption plate defaults to #111111 and its text to a pale grey, which are the right two
 * colours on the dark appearances and the wrong two on the light ones: on Win32's white ground the
 * captions were black boxes among white level tags, and the moment the plate lightened the pale
 * text would have vanished into it. A colour still at its factory value is not a choice anybody
 * made, so it resolves against the palette instead; a colour somebody actually picked is theirs
 * and is used exactly as picked.
 */
const untouched = (value, factory, themed) => (value === factory ? themed : value);

/** Which dollars sit at the smallest and the largest circle, for the basis the panel chose. */
export function scaleFor(cfg, dayMax, visibleMax) {
  if (cfg.sizeBasis === 'Fixed (USD)') {
    const lo = Math.max(0, cfg.sizeMinUsd);
    const hi = Math.max(lo + 1, cfg.sizeMaxUsd);
    return { lo, hi, basis: 'Fixed (USD)' };
  }
  const hi = cfg.sizeBasis === 'Visible' ? visibleMax : dayMax;
  return { lo: 0, hi: Math.max(1, hi), basis: cfg.sizeBasis || 'Day' };
}

/**
 * @param {{t:number,p:number,usd:number,side:string,n?:number}[]} trades  the whole day
 * @param {object} geom  { yOf, xOfTime, xOfPrint, barsW, clipTop, clipBottom }
 * @param {object} cfg   one panel's flattened settings
 * @returns {{scale:object, drawn:number, cfg:object}|null}  what the size key needs to state it
 */
export function drawBigTrades(ctx, trades, geom, cfg) {
  const btDpr = geom && geom.crisp === false ? 0 : deviceRatio(geom);
  if (!cfg.show || !trades || !trades.length) return null;
  /* xOfPrint refuses the gaps in the archive; xOfTime clamps into the bar before one. A recorder
     gap is not a quiet hour - drawing a print at the seam claims it happened at a time it did
     not, and a seam collects every print of an outage into one column that never occurred. */
  const xOf = geom.xOfPrint || geom.xOfTime;
  const { pool, dayMax } = poolFor(trades, cfg);
  if (!pool.length) return null;

  /* WHERE THE BARS ACTUALLY ARE. barsW is their WIDTH; they start after the CPL gutter, which can
     be a third of the plot. Measuring the right-hand edge as barsW alone cut every print in the
     last third of the chart the moment that column was switched on, and put the size key in the
     middle of the candles. */
  const left = geom.left || 0;
  const right = left + geom.barsW;

  const visible = [];
  let visibleMax = 0;
  for (const t of pool) {
    const x = xOf(t.t);
    if (!Number.isFinite(x) || x < left - 40 || x > right + 40) continue;
    const y = geom.yOf(t.p) + cfg.nudgePx;
    if (!Number.isFinite(y) || y < geom.clipTop - 40 || y > geom.clipBottom + 40) continue;
    visible.push({ ...t, x, y });
    if (t.usd > visibleMax) visibleMax = t.usd;
  }
  if (!visible.length) return null;

  const scale = scaleFor(cfg, dayMax, visibleMax);

  /* Sorting decides what ends up on top when two prints share a level. */
  if (cfg.sorting === 'Largest On Top') visible.sort((a, b) => a.usd - b.usd);
  else if (cfg.sorting === 'First On Top') visible.sort((a, b) => b.t - a.t);
  else visible.sort((a, b) => a.t - b.t);

  const labels = [];
  ctx.textAlign = 'center';

  for (const t of visible) {
    const r = radiusOf(t.usd, scale, cfg);
    const buy = t.side === 'buy';
    /* The one horizontal liberty the reference takes, and it is off by default here: a couple of
       pixels apart so a buy and a sell at the same instant and level read as two marks. */
    const x = t.x + (buy ? cfg.splitHorizontally : -cfg.splitHorizontally);
    const y = t.y;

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
      ctx.lineTo(right, y);
      ctx.stroke();
    }

    if (cfg.showText && r >= cfg.hideTextBelowRadius) {
      drawLabel(ctx, t, x, y, r, buy, cfg, labels, btDpr, geom, left);
    }
    /* WHAT IS UNDER THE CURSOR. The caption is the headline - size and price - and there is more
       to a print than that: the second it happened, and how many fills a reconstructed order was
       built from. Collected where the mark is drawn, so the readout can never disagree with the
       circle about where the circle is. */
    /* Bounded: a chart with the auto-filter off can put thousands of prints on screen, and one
       object per print per frame is a garbage-collection load during a pan for a readout only one
       of them will ever use. The cap is far above any configuration worth pointing at. */
    if (geom.hits && geom.hits.length < 4000) {
      geom.hits.push({
        key: `${cfg.label}|${t.t}|${t.p}|${t.usd}`,
        x, y, r: Math.max(r, 4), kind: cfg.label || 'big',
        side: buy ? 'buy' : 'sell', usd: t.usd, price: t.p, at: t.t, fills: t.n || 0,
      });
    }
  }
  ctx.textAlign = 'left';
  return { scale, drawn: visible.length, cfg };
}

/** The caption. It is the only thing here allowed to move, and it moves only itself. */
function drawLabel(ctx, t, x, y, r, buy, cfg, labels, bdpr = 0, geom = null, left = 0) {
  /* Same as the liquidation caption next door: the plate and the baselines are the straight parts
     of a mark that is otherwise a circle, so they are the parts worth getting exactly right. */
  const bSnap = (v) => (bdpr > 0 ? snapTo(v, bdpr) : v);
  const sizeText = cfg.shortNumbers ? short(t.usd) : full(t.usd, 0);
  const priceText = full(t.p, t.p >= 1000 ? 0 : 2);
  const lines = cfg.labelContent === 'Size' ? [sizeText]
    : cfg.labelContent === 'Price' ? [priceText]
      : cfg.labelContent === 'Size + Time'
        ? [sizeText, new Date(t.t).toISOString().slice(11, 19)]
        : [sizeText, priceText];

  const fs = Math.max(8, Math.min(cfg.textMaxSize, 10));
  ctx.font = `${fs}px ${cfg.font || PALETTE.mono}`;
  let w = 0;
  for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
  const h = fs * lines.length + 4;
  const pad = cfg.smartOverlapDistance;

  /* Where the caption sits relative to its own circle. Left is the reference's placement and the
     default; the others exist because a print near an edge has no room on that side. Every one of
     them is measured from the circle - the circle is never measured from the caption. */
  let bx = x - r - 4;
  if (cfg.labelPlace === 'Right') bx = x + r + 4 + w;
  else if (cfg.labelPlace === 'Inside' || cfg.labelPlace === 'Above') bx = x + w / 2;
  const by = cfg.labelPlace === 'Above' ? y - r - h - 2 : y - fs - 2;
  // a caption that would print off the left edge flips to the other side of its own circle
  if (bx - w - 6 < left) bx = x + r + 4 + w;

  const box = { x0: bx - w - 6, y0: by - 2, x1: bx + 2, y1: by + h + 2 };
  if (cfg.smartOverlap) {
    const hits = (b) => !(box.x1 + pad < b.x0 || box.x0 - pad > b.x1
      || box.y1 + pad < b.y0 || box.y0 - pad > b.y1);
    // its own captions, and every box the overlays drawn before it reserved
    if (labels.some(hits)) return;
    if (geom && geom.reserved && geom.reserved.some(hits)) return;
  }
  labels.push(box);
  if (geom && geom.reserved) geom.reserved.push(box);

  ctx.textAlign = 'right';
  if (cfg.boxBehindText) {
    ctx.fillStyle = cfg.backgroundColor;
    ctx.fillRect(bSnap(box.x0), bSnap(box.y0), bSnap(box.x1) - bSnap(box.x0), bSnap(box.y1) - bSnap(box.y0));
  }
  ctx.fillStyle = buy ? cfg.textBuy : cfg.textSell;
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], bSnap(bx), bSnap(by + fs * (i + 1) - 1));
  ctx.textAlign = 'center';
}

/**
 * The size key: what a circle of a given size is worth.
 *
 * An absolute scale is only readable if the scale is stated somewhere, which is why every tool
 * that sizes a mark by value prints one. Three circles - the top of the range, a quarter of it,
 * a sixteenth - at the radii the prints themselves are drawn at, in the bottom-right of the bar
 * area, which is the corner nothing else claims.
 *
 * @param {{scale:object, cfg:object}[]} keys  what drawBigTrades returned, one per panel
 */
export function drawSizeKeys(ctx, geom, keys) {
  const on = (keys || []).filter((k) => k && k.cfg.sizeKey);
  if (!on.length) return;
  /* Not on a phone. The key is three circles and four numbers wide; on a 320-point plot that is a
     quarter of the chart spent explaining the chart. The setting stays honest - it is drawn the
     moment there is room for it. */
  if (geom.barsW < 380) return;
  const fs = 10;
  /* Bottom-right of the bar area, stacked upward if both archive panels ask for a key. A row per
     panel: three circles left to right, smallest first, each with its worth under it, and the
     basis named at the end - a key that does not say WHICH scale it states is half a key. */
  let foot = geom.clipBottom - 8;

  for (const k of on) {
    const { scale, cfg } = k;
    const steps = [0.0625, 0.25, 1].map((f) => scale.lo + (scale.hi - scale.lo) * f);
    const rs = steps.map((usd) => radiusOf(usd, scale, cfg));
    const rMax = Math.max(...rs);
    ctx.font = `${fs}px ${cfg.font || PALETTE.mono}`;

    const gap = 10;
    const cellW = steps.map((usd, i) => Math.max(rs[i] * 2, ctx.measureText(short(usd)).width));
    const basisName = scale.basis === 'Fixed (USD)' ? 'fixed' : scale.basis.toLowerCase();
    const basis = cfg.label ? `${cfg.label} / ${basisName}` : basisName;
    const basisW = ctx.measureText(basis).width;
    const rowW = cellW.reduce((a, b) => a + b, 0) + gap * cellW.length + basisW;
    let x = (geom.left || 0) + geom.barsW - 12 - rowW;
    if (x < (geom.left || 0) + 8) x = (geom.left || 0) + 8;
    const cy = foot - fs - 4 - rMax;

    for (let i = 0; i < steps.length; i++) {
      const cx = x + cellW[i] / 2;
      ctx.fillStyle = withAlpha(cfg.bodyBuy, (cfg.fillOpacity ?? 28) / 100);
      ctx.strokeStyle = withAlpha(cfg.borderBuy, 0.7);
      ctx.lineWidth = 1;
      shapePath(ctx, cfg.shape, cx, cy, rs[i]);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.fillText(short(steps[i]), cx, foot);
      x += cellW[i] + gap;
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText(basis, x, cy + fs * 0.35);
    foot = cy - rMax - 10;
  }
}

/**
 * Every fill at the same MILLISECOND, as one sweep - the reference's own Aggregated-Market
 * grouping ("Grouping is done at the millisecond"), now also the server's, done here over the
 * live buffer so the flow and the archive panels count the same orders from the same tape.
 * `windowMs` is accepted and ignored: the reference's millisecond is exact, and a window was
 * the one thing standing between this panel and one-to-one.
 *
 * @param {{t:number,p:number,usd:number,side:string}[]} trades  oldest first
 */
export function mergeFills(trades) {
  const out = [];
  let acc = null;
  for (const t of trades) {
    if (acc && acc.t === t.t) {
      // volume-weighted, so a merged sweep reports where it actually filled on average
      acc.p = (acc.p * acc.usd + t.p * t.usd) / (acc.usd + t.usd || 1);
      acc.usd += t.usd;
      acc.n++;
    } else {
      if (acc) out.push(acc);
      acc = { t: t.t, p: t.p, usd: t.usd, side: t.side, n: 1 };
    }
  }
  if (acc) out.push(acc);
  return out;
}

/**
 * The readout for the mark under the cursor.
 *
 * A caption states size and price because those two are worth the ink on every print. The rest -
 * the second it happened, how many fills a reconstructed order was built from, which side it hit -
 * is worth showing for ONE print at a time, which is what a pointer is for.
 */
export function drawMarkTip(ctx, geom, hit, font) {
  if (!hit) return;
  const fs = 11;
  const head = hit.kind === 'liq'
    ? `${hit.side === 'long' ? 'LONG' : 'SHORT'} LIQUIDATED`
    : `${String(hit.kind).toUpperCase()} ${hit.side === 'buy' ? 'BUY' : 'SELL'}`;
  const lines = [
    head,
    `${short(hit.usd)} at ${full(hit.price, hit.price >= 1000 ? 0 : 2)}`,
    `${new Date(hit.at).toISOString().slice(11, 19)} UTC${hit.fills > 1 ? `, ${hit.fills} fills` : ''}`,
  ];
  /* The face named on the line that sets it, like the other four in this file: verify:type reads
     a line at a time, and a font assembled from a variable declared ten lines up is one it cannot
     follow. Same face as before - the caller s, falling back to the mono. */
  ctx.font = `${fs}px ${font || PALETTE.mono}`;
  ctx.textAlign = 'left';
  let w = 0;
  for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
  const bw = w + 16;
  const bh = fs * lines.length + 14;
  /* Above and right of the mark, and inside the pane: a readout that leaves the window is a
     readout for whoever is not looking. */
  let bx = hit.x + hit.r + 8;
  let by = hit.y - hit.r - bh - 6;
  const paneLeft = geom.left || 0;
  if (bx + bw > paneLeft + geom.barsW) bx = Math.max(paneLeft + 2, hit.x - hit.r - 8 - bw);
  if (by < geom.clipTop + 2) by = Math.min(geom.clipBottom - bh - 2, hit.y + hit.r + 8);

  const tone = hit.kind === 'liq'
    ? (hit.side === 'long' ? PALETTE.sell : PALETTE.buy)
    : (hit.side === 'buy' ? PALETTE.buy : PALETTE.sell);
  /* PALETTE.panel, not the chart's own background: on the light appearances a plate the colour of
     the ground it sits on is not a plate, and the readout read as three lines floating over the
     candles. The panel colour is one step off the ground in every theme, which is what makes it
     legible in all of them - and the border in the side's colour is what ties it to its mark. */
  ctx.fillStyle = withAlpha(PALETTE.panel, 0.97);
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = withAlpha(tone, 0.9);
  ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
  ctx.fillStyle = tone;
  ctx.fillText(lines[0], bx + 8, by + fs + 4);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(lines[1], bx + 8, by + fs * 2 + 5);
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText(lines[2], bx + 8, by + fs * 3 + 6);
}

/**
 * Live flow: the streaming tape as a moving column of prints beside the forming bar.
 *
 * Position here is not time-on-the-x-axis, it is ORDER of arrival: each print steps one place
 * along the flow, so the newest sits at the anchor and older ones march away. That is why the
 * panel calls it Steps/s rather than a timeframe - the chart's own time scale does not apply.
 * The PRICE is still exact; only x is a queue rather than a clock.
 *
 * @param {object[]} trades  newest last
 * @param {number} nowMs     the clock this frame was drawn at, passed in so the renderer stays pure
 */
export function drawLiveFlow(ctx, trades, geom, cfg, flow, nowMs) {
  if (!cfg.show || !trades || !trades.length) return;

  const dir = flow.flowDirection === 'Left To Right' ? 1 : -1;
  /* THE LANE. With `keepOffCandles` the flow is confined to the empty space after the newest bar,
     which the chart widens to hold it - so a queue position can never be mistaken for a time. The
     step is then scaled to fit the configured window into whatever that space actually is, which
     keeps the same number of SECONDS on screen rather than the same number of pixels. */
  const laneLo = Number.isFinite(geom.flowLo) ? geom.flowLo : (geom.left || 0) + geom.barsW;
  const laneHi = Number.isFinite(geom.flowHi) ? geom.flowHi : (geom.left || 0) + geom.barsW;
  const lane = flow.keepOffCandles && laneHi - laneLo > 24;
  const laneW = Math.max(20, laneHi - laneLo);
  const width = Math.max(20, flow.drawWindowWidth);
  const anchorX = lane
    ? (dir < 0 ? laneHi - 2 : laneLo + 2)
    : (flow.anchorToLast
      ? Math.min((geom.left || 0) + geom.barsW - 2, geom.lastBarX + flow.anchorPaddingLeft)
      : (geom.left || 0) + geom.barsW - flow.drawWindowPaddingRight);
  const laneFit = lane ? Math.min(1, laneW / width) : 1;

  /* THE TAPE IS FILLS; THE PANEL IS ORDERS.
   *
   * The archive panel beside this one merges consecutive same-side fills inside a short window
   * into the one aggressive order they actually were, and the live flow did not - so the two
   * panels were counting different things, and a dollar floor that means "a big order" on one
   * meant "one slice of a big order" on the other. On BTCUSD a single fill is a few hundred
   * dollars: the same $50k floor left the archive panel busy and the live flow permanently
   * empty. Same rule, same window, same volume-weighted price. */
  const merged = cfg.mergeFills === false ? trades : mergeFills(trades, cfg.mergeWindowMs);
  const filtered = merged.filter((t) =>
    (!cfg.filterBelow || t.usd >= cfg.filterBelow) && (!cfg.filterAbove || t.usd <= cfg.filterAbove));
  if (!filtered.length) return;

  /* The flow's own buffer is its day: a few hundred prints, replaced continuously. There is no
     wider population to normalise against, so Day and Visible are the same thing here - and a
     Fixed scale still means what it says. */
  const bufferMax = filtered.reduce((m, t) => Math.max(m, t.usd), 1);
  const scale = scaleFor(cfg, bufferMax, bufferMax);
  const stepPx = (1 + flow.stepSpacing) * laneFit;

  for (let i = filtered.length - 1; i >= 0; i--) {
    const t = filtered[i];
    const age = flow.timeFlow ? Math.max(0, (nowMs - t.t) / 1000) * flow.flowSpeed : (filtered.length - 1 - i);
    const x = anchorX + dir * age * stepPx;
    // Skip rather than stop: the buffer is bounded, and one out-of-order print from a reconnect
    // must not blank the whole flow.
    if (dir < 0 && x < anchorX - width) continue;
    if (dir > 0 && x > anchorX + width) continue;
    if (lane && (x < laneLo || x > laneHi)) continue;
    if (x < (geom.left || 0) - 20 || x > (lane ? laneHi : (geom.left || 0) + geom.barsW) + 20) continue;

    const r = radiusOf(t.usd, scale, cfg);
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
    /* What the panel is called where a person reads it - the size key names the scale it states,
       and "market day" is the whole caption. */
    label: group === 'btLimit' ? 'limit' : group === 'btMarket' ? 'market' : 'live',
    show: g('show'),
    shape: has('shape') ? g('shape') : 'Circle',
    minRadius: g('minRadius'),
    maxRadius: g('maxRadius'),
    hardCap: g('hardCap'),
    sensitivity: has('sensitivity') ? g('sensitivity') : 0,
    /* The three ways dollars become a radius. Day is the default: steady under zoom and pan, and
       it retunes itself for a symbol whose prints are a hundredth of BTC's. */
    sizeBasis: has('sizeBasis') ? g('sizeBasis') : 'Day',
    sizeMinUsd: has('sizeMinUsd') ? g('sizeMinUsd') : 0,
    sizeMaxUsd: has('sizeMaxUsd') ? g('sizeMaxUsd') : 2_000_000,
    sizeKey: has('sizeKey') ? g('sizeKey') : false,
    sorting: has('sorting') ? g('sorting') : 'Last On Top',
    filterBelow: g('filterBelow'),
    filterAbove: g('filterAbove'),
    look3d: g('look3d'),
    fillOpacity: has('fillOpacity') ? g('fillOpacity') : 28,
    shortNumbers: has('shortNumbers') ? g('shortNumbers') : true,
    boxBehindText: has('boxBehindText') ? g('boxBehindText') : true,
    backgroundColor: untouched(has('backgroundColor') ? g('backgroundColor') : '#111111',
      '#111111', PALETTE.panel),
    body: g('body'), bodyBuy: g('bodyBuy'), bodySell: g('bodySell'),
    border: g('border'), borderBuy: g('borderBuy'), borderSell: g('borderSell'), borderWidth: g('borderWidth'),
    line: has('line') ? g('line') : false,
    lineBuy: has('lineBuy') ? g('lineBuy') : '#000000',
    lineSell: has('lineSell') ? g('lineSell') : '#000000',
    lineWidth: has('lineWidth') ? g('lineWidth') : 1,
    showText: g('showText'),
    textBuy: untouched(g('textBuy'), '#d7dee8', PALETTE.ink),
    textSell: untouched(g('textSell'), '#d7dee8', PALETTE.ink),
    textMaxSize: g('textMaxSize'),
    labelContent: has('labelContent') ? g('labelContent') : 'Size + Price',
    labelPlace: has('labelPlace') ? g('labelPlace') : 'Left',
    hideTextBelowRadius: g('hideTextBelowRadius'),
    smartOverlap: g('smartOverlap'),
    smartOverlapDistance: g('smartOverlapDistance'),
    textPadding: g('textPadding'),
    behindCandles: has('behindCandles') ? g('behindCandles') : false,
    /* A LITERAL pixel nudge, and zero by default. It used to be a percentage of the RADIUS, so
       the vertical error grew with the size of the print and moved whenever the scale moved: the
       biggest prints - the ones being looked for - ended up furthest from their own price. */
    nudgePx: has('nudgePx') ? g('nudgePx') : 0,
    splitHorizontally: has('splitHorizontally') ? g('splitHorizontally') : 0,
    mergeWindowMs: has('mergeWindowMs') ? g('mergeWindowMs') : 100,
    mergeFills: has('mergeFills') ? g('mergeFills') : true,
  };
}

/** The Live II panel: how the flow moves, rather than what it looks like. */
export function buildFlowConfig(cfg) {
  return {
    behindCpr: cfg('btFlow.behindCpr'),
    keepOffCandles: cfg('btFlow.keepOffCandles'),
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
