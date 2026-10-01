/* Indicator panes: delta bars / CVD, open interest, net longs-shorts, and the footprint bar
 * statistics strip. Each is a self-contained draw over a { y, h } band so panes can be reordered,
 * resized, collapsed or hidden without touching the others. */

import { PALETTE, short, full, PANE_FONT, inkFor, textW, lowColor, rampColor, washed, crispFont, strokeLonePoint } from './draw.js';

/* THE DEVICE GRID.
 *
 * These panes draw the same kinds of mark the footprint above them does - filled bars, horizontal
 * rules, small labels - and drew every one of them at a fractional coordinate. A bar whose two
 * edges land between pixels is resampled into a soft column, a rule at "+0.5" is a hairline only
 * at a ratio of exactly one, and a resampled baseline is the whole "it looks soft" report. All of
 * it goes through the chart's own still-frame flag, so nothing hardens mid-pan.
 *
 * `snap` puts a coordinate on a whole device pixel. `rule` returns the position and width for a
 * hairline that is one device pixel rather than one CSS pixel. Both fall back to the old
 * behaviour when the geometry does not carry a ratio, which is what the harnesses pass.
 */
function paneDpr(geom) {
  return geom && typeof geom === 'object' && geom.crisp !== false && geom.dpr > 0 ? geom.dpr : 0;
}
const paneSnap = (v, dpr) => (dpr > 0 ? Math.round(v * dpr) / dpr : v);
const paneRule = (v, dpr, w = 1) => {
  if (!(dpr > 0)) return { pos: Math.round(v) + (Math.round(w) % 2 ? 0.5 : 0), width: w };
  const wd = Math.max(1, Math.round(w * dpr));
  return { pos: (Math.round(v * dpr - wd / 2) + wd / 2) / dpr, width: wd / dpr };
};

/* The statistics strip keeps the COMPACT size while the rest of the pane chrome grows.
 *
 * It is a dense grid one value per bar wide, and at a phone's bar width the binding constraint is
 * how many characters fit rather than how tall they are: twelve-pixel type is twenty per cent
 * wider, which on a 27px bar is the difference between "1.2M" appearing and not. Two pixels of
 * legibility is a bad trade against the number vanishing entirely.
 *
 * The pane HEADERS, axis values and readouts do scale - those are read once, have room, and are
 * where "hard to read" actually bit. */
const CELL_FONT = 10;
import { hhmm } from './timefmt.js';
import { maxOf, minOf } from './extent.js';
import { sessionStartOf } from './session-time.js';

/* Where the pane's own buttons (close, up, down) begin: they are drawn by app.js at the right
   edge of the BAR area, three icons of 16px plus a chip behind them. Published here so the header
   text can stop short of them instead of printing underneath. */
const COARSE_UI = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
/* Where the pane's label has to stop, so it never runs under the buttons at the right edge.
 * A coarse pointer gets ONE button (close) rather than three, so it also gets the room back -
 * which is most of why the phone could not fit "Open Interest  Bybit BTCUSD" before. */
export const paneChromeLeft = (geom) =>
  (geom.barsW ?? geom.plotW) - (COARSE_UI ? 3 * 26 : 3 * 17) - 14;

/* Shorten a string until it fits `max` pixels in the current font, with an ellipsis. Widths come
 * from the shared measure cache: this runs per pane per frame, and the binary trim asks for the
 * same prefixes every time. */
function fitText(ctx, text, max) {
  if (max <= 0) return '';
  if (textW(ctx, text) <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textW(ctx, text.slice(0, mid) + '…') <= max) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo) + '…' : '';
}

/**
 * A pane's header: the rule across the top, the indicator's NAME, and its current value.
 *
 * The name is set in the interface face and the value in mono, which is the same split the chrome
 * uses: words are read, digits are scanned. Setting the name in mono too - which is what shipped -
 * turned every pane header into a line of console output, and five of them stacked down the left
 * edge is the single loudest "this is a prototype" signal on the screen.
 *
 * The name is also a NAME now rather than a description of its own settings. "DBars: CVD, Line:
 * Visible range, filled" states the contents of a dialog; "CVD" states what you are looking at,
 * and the dialog is one click away on the gear beside it.
 */

/* THE OWNER'S NUMERALS - the Apple Clock's typography, at his word ("clean iOS like the iOS Apple
 * clock app ... super clean simplified, professional"). The platform's own UI face - SF Pro on the
 * iPhone, Segoe UI Variable on Windows, Roboto on Android - and never the monospace: fixed-width
 * digits are a terminal's voice, and a pane of them reads as a console. Medium weights, one face,
 * nothing decorated. draw.js keeps Plex Sans Tabular for the dense canvases, where its baked-in
 * tabular figures keep columns still; the pane chrome reads at a size where the platform face is
 * the cleaner answer. */
const NUM_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", "Plex Sans Tabular", system-ui, sans-serif';

export function paneFrame(ctx, pane, geom, label, rightText) {
  /* Callers used to pass a bare width; the geometry object carries the same thing plus the bar
     area the buttons are aligned to. Both shapes are accepted so nothing old breaks. */
  const plotW = typeof geom === 'number' ? geom : geom.plotW;
  const limit = typeof geom === 'number' ? plotW : paneChromeLeft(geom);
  const pdpr = paneDpr(geom);
  ctx.strokeStyle = PALETTE.line;
  /* The rule that separates two panes runs the whole width of the chart, which makes it the
     longest single mark on screen and the one that shows a half-pixel offset most. */
  const sep = paneRule(pane.y, pdpr, 1);
  ctx.lineWidth = sep.width;
  ctx.beginPath();
  ctx.moveTo(0, sep.pos);
  /* to the wall when the geometry knows where the wall is - the windowed frame */
  ctx.lineTo(typeof geom === 'object' && geom.fullW ? geom.fullW : plotW, sep.pos);
  ctx.stroke();
  /* "Indicator label font size" was a DEAD control.
   *
   * app.js read the setting into a local, assigned it to ctx.font, and then drew no text with it -
   * the pane chrome only paints a gear and three stroked icons. The label and its value are drawn
   * HERE, and this hard-coded PANE_FONT, so the slider moved nothing.
   *
   * The size arrives on the geometry object, which already carries everything else this needs per
   * frame, and the baseline is derived from it rather than fixed at 12 - otherwise raising the
   * size just clips the descenders against the pane's top rule. */
  const labelPx = geom && geom.labelFont ? geom.labelFont : PANE_FONT;
  const baseY = paneSnap(pane.y + Math.round(labelPx * 1.15), pdpr);
  ctx.font = `600 ${crispFont(labelPx, pdpr)}px ${PALETTE.ui}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkDim;
  /* Start where the pane chrome's CHIP ends, not where the gear ends - the chip carries the
     pane's name at variable width ("OI" vs "Trade Count"), and 21 cleared only the gear. */
  const LABEL_X = (geom && geom.chipW && geom.chipW[pane.id]) ? Math.round(geom.chipW[pane.id]) + 6 : 21;
  /* On a phone the bar area is ~200px and a label like "DBars: CVD, Line: Visible range, filled"
     ran straight under the close button. The label yields first to its own width, then the
     right-hand text goes entirely: a truncated name beats a name with buttons printed on it. */
  const room = limit - LABEL_X - 6;
  const shown = fitText(ctx, label, room);
  ctx.fillText(shown, paneSnap(LABEL_X, pdpr), baseY);
  let end = LABEL_X + textW(ctx, shown) + 10;
  if (rightText) {
    /* The house numerals - the platform face, never the mono (see NUM_FONT above). */
    ctx.font = `600 ${crispFont(labelPx, pdpr)}px ${NUM_FONT}`;
    const rt = fitText(ctx, rightText, limit - end - 4);
    if (rt) {
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText(rt, paneSnap(end, pdpr), baseY);
      end += textW(ctx, rt) + 10;
    }
  }
  return end;
}

/* Pane scale numbers live IN THE AXIS GUTTER, beside the price labels - not inside the plot.
   geom.axisX is the wall's x; older callers that pass a bare width fall back beside the bars. */
const gutterXOf = (geom, plotW) => (typeof geom === 'object' && geom.axisX ? geom.axisX + 7 : plotW + 6);

/* THE RUNGS A PANE IS READ AT, in one place.
 *
 * The gutter numbers and the grid lines behind the series are the same readings, so they are the
 * same function. Two nearly-identical steppers is how a grid ends up a pixel off the number that
 * names it, and a scale you cannot trace from the line to the digit is a scale nobody uses. */
function rungValues(inner, lo, hi) {
  const span = hi - lo;
  if (!(span > 0) || inner.h < 72) return [];
  const raw = span / Math.max(1, Math.floor(inner.h / 34));
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= raw) || 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    out.push(Math.abs(v) < step / 1e6 ? 0 : v);
  }
  return out;
}

/* Intermediate scale readings between a pane's hi and lo, at nice numbers - the reference
   shows "500M / 0 / -20,000" down its gutter, not just the two extremes. Rungs keep 10px
   clear of the hi/lo prints; the caller has already painted those two. */
function gutterRungs(ctx, gx, inner, lo, hi, yOf, fmtFn, pdpr = 0) {
  for (const rung of rungValues(inner, lo, hi)) {
    const yy = yOf(rung);
    if (yy < inner.y + 19 || yy > inner.h + inner.y - 13) continue;
    /* A column of scale numbers is the definition of the case draw.js warns about: off the
       grid they are each resampled a slightly different way and the column looks like it is
       drifting against its own rungs. */
    ctx.fillText(fmtFn(rung), paneSnap(gx, pdpr), paneSnap(yy + 3, pdpr));
  }
}

/* The reference's `gridType`, verbatim. 'Dashed 1x1' is what every one of the twenty-five
   captured configurations carries, so it is also our default. */
const PANE_GRID_DASH = {
  Solid: [],
  Dotted: [1, 2],
  'Dashed 1x1': [1, 1],
  'Dashed 2x2': [2, 2],
  'Dashed 4x4': [4, 4],
};

/**
 * THE PANE'S OWN GRID - the reference's `DBars_ShowGrid`, and the loudest single difference
 * between this pane and a finished one.
 *
 * A series drawn in an empty black box has nothing to be read against: the eye can see the shape
 * but cannot say what any point on it IS without dragging a crosshair to it. The rules land
 * exactly on the rungs the gutter prints, which is the whole point of them.
 *
 * The ZERO rung is drawn separately and slightly stronger, because on a signed series it is not
 * one reading among several - it is the line the sign is read against.
 */
function paneRungGrid(ctx, geom, inner, lo, hi, yOf, opts = {}) {
  const pdpr = paneDpr(geom);
  const plotW = typeof geom === 'number' ? geom : geom.plotW;
  const dash = PANE_GRID_DASH[opts.gridType] || PANE_GRID_DASH['Dashed 1x1'];
  const rungs = rungValues(inner, lo, hi);
  if (!rungs.length) return;
  ctx.save();
  ctx.setLineDash(dash);
  for (const v of rungs) {
    if (v === 0) continue;                       // the zero rule is its own mark, below
    const r = paneRule(yOf(v), pdpr, 1);
    if (r.pos < inner.y + 2 || r.pos > inner.y + inner.h - 2) continue;
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = r.width;
    ctx.beginPath();
    ctx.moveTo(0, r.pos);
    ctx.lineTo(plotW, r.pos);
    ctx.stroke();
  }
  ctx.restore();
}

/** The zero rule, on its own, so both modes of this pane draw the same one. */
function paneZeroRule(ctx, geom, inner, y0, dashed) {
  const pdpr = paneDpr(geom);
  const plotW = typeof geom === 'number' ? geom : geom.plotW;
  if (!(y0 >= inner.y - 0.5) || !(y0 <= inner.y + inner.h + 0.5)) return;
  const r = paneRule(y0, pdpr, 1);
  ctx.save();
  /* `dBars_zeroLineDashed` is true in eighteen of the twenty-five captured configurations. */
  if (dashed) ctx.setLineDash([2, 2]);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = r.width;
  ctx.beginPath();
  ctx.moveTo(0, r.pos);
  ctx.lineTo(plotW, r.pos);
  ctx.stroke();
  ctx.restore();
}

const extent = (vals) => {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of vals) {
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo)) return [0, 1];
  if (lo === hi) return [lo - 1, hi + 1];
  return [lo, hi];
};

/* Same read-once rule as PANE_FONT: a device does not grow a mouse halfway through a session.
   The voice lanes of this pane set - the CVD line, the OI ribbon - get a fatter stroke on a
   phone, where the default width on a 200px strip reads as a hairline. */
const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/* ------------------------------------------------------- delta bars + CVD */

export function drawDBars(ctx, pane, bars, geom, cfg, series) {
  const { plotW, barX, barW } = geom;
  const pdpr = paneDpr(geom);
  const lastVal = series && series.length ? series[series.length - 1] : bars[bars.length - 1]?.delta;
  /* The pane is named for what it plots, not for how it is configured. Mode, line type and fill
     are settings, and settings live behind the gear - printing them in the header made the name
     unreadable at any width narrow enough to matter. */
  paneFrame(ctx, pane, geom, cfg.mode === 'CVD' ? 'CVD' : 'Delta', short(lastVal));

  const inner = { y: pane.y + 16, h: pane.h - 20 };

  if (cfg.mode === 'Histogram' || cfg.showHistogram) {
    const [lo, hi] = extent(bars.map((b) => b.delta));
    const span = Math.max(Math.abs(lo), Math.abs(hi)) || 1;
    const zero = paneSnap(inner.y + inner.h / 2, pdpr);
    ctx.strokeStyle = PALETTE.grid;
    /* The zero rule is the line every bar in this pane is read against, so a soft one makes the
       whole column of deltas look approximate. */
    const zr = paneRule(zero, pdpr, 1);
    ctx.lineWidth = zr.width;
    ctx.beginPath();
    ctx.moveTo(0, zr.pos);
    ctx.lineTo(plotW, zr.pos);
    ctx.stroke();
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const h = (Math.abs(b.delta) / span) * (inner.h / 2);
      ctx.fillStyle = b.delta >= 0 ? PALETTE.buy : PALETTE.sell;
      ctx.globalAlpha = 0.8;
      /* BOTH EDGES, so the bar is a whole number of device pixels wide and its neighbours are
         the same width as it. Snapping the left edge and keeping a fractional width is how a row
         of identical bars ends up alternating fat and thin down the pane. */
      const one = pdpr > 0 ? 1 / pdpr : 1;
      const bx = paneSnap(barX(i) - barW / 2, pdpr) + one;
      const bx2 = paneSnap(barX(i) + barW / 2, pdpr) - one;
      const by = paneSnap(b.delta >= 0 ? zero - h : zero, pdpr);
      const by2 = paneSnap(b.delta >= 0 ? zero : zero + h, pdpr);
      ctx.fillRect(bx, by, Math.max(pdpr > 0 ? 1 / pdpr : 1, bx2 - bx), Math.max(0, by2 - by));
    }
    ctx.globalAlpha = 1;
  }

  if (cfg.mode === 'CVD' && cfg.showCvdLine) {
    // CVD type decides the origin: Full data keeps the server's running sum, Visible range
    // restarts at the left edge of the window, Session restarts at each UTC midnight.
    let vals;
    if (cfg.cvdType === 'Visible range') {
      let run = 0;
      vals = bars.map((b) => (run += b.delta));
    } else if (cfg.cvdType === 'Session') {
      let run = 0;
      let day = null;
      vals = bars.map((b) => {
        const d = sessionStartOf(cfg.session, b.timeStart);
        if (d !== day) { day = d; run = 0; }
        return (run += b.delta);
      });
    } else {
      vals = series || bars.map((b) => b.cvdClose);
    }
    let [lo, hi] = extent(vals);
    if (cfg.cvdFullHeight) {
      const m = Math.max(Math.abs(lo), Math.abs(hi));
      lo = -m;
      hi = m;
    }
    const y = (v) => inner.y + inner.h - ((v - lo) / (hi - lo)) * inner.h;

    if (cfg.fillSides) {
      // fill toward the series' own start level, not the pane floor, so a rising and a falling
      // series read differently instead of both becoming one solid block
      const baseY = y(vals[0]);
      ctx.globalAlpha = ((cfg.fillOpacity ?? 35) / 100) * 0.16;
      ctx.beginPath();
      ctx.moveTo(barX(0), baseY);
      for (let i = 0; i < vals.length; i++) ctx.lineTo(barX(i), y(vals[i]));
      ctx.lineTo(barX(vals.length - 1), baseY);
      ctx.closePath();
      ctx.fillStyle = vals[vals.length - 1] >= vals[0] ? PALETTE.buy : PALETTE.sell;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = PALETTE.grid;
      const br = paneRule(baseY, pdpr, 1);
      ctx.lineWidth = br.width;
      ctx.beginPath();
      ctx.moveTo(0, br.pos);
      ctx.lineTo(plotW, br.pos);
      ctx.stroke();
    }

    ctx.strokeStyle = PALETTE.cvd;
    /* THE LINE LANDS ON THE DEVICE GRID. A 2 CSS-px request at a fractional ratio smeared
       across two device rows read as a soft grey ribbon - the exact softness he named in the
       reference comparison. Whole device pixels, floored at one. */
    /* THE LINE LANDS ON THE DEVICE GRID — but only on a still frame. `crisp` is false while a
       drag is moving, paneDpr hands back 0, and an unguarded division here made EVERY vertex
       NaN: canvas dropped the entire stroke and the owner's yellow CVD line vanished for as
       long as the hand was moving, then snapped back on release (21z.48). paneSnap's rule is
       the honest one: snap when there is a grid, pass through when there is not. */
    ctx.lineWidth = pdpr > 0
      ? Math.max(1, Math.round((cfg.cvdLineWidth || (PHONE ? 3 : 2)) * pdpr)) / pdpr
      : (cfg.cvdLineWidth || (PHONE ? 3 : 2));
    /* Round joins and caps, on every indicator line in this file.
     *
     * The default is a MITER join, which on a series that reverses sharply - and CVD reverses
     * constantly - throws a spike out to the miter limit at each turn. That is what read as
     * "choppy": not the sampling, the corners. Round joins cost nothing and are what every
     * charting library sets first.
     *
     * Vertices are deliberately NOT rounded to whole pixels either. Half-pixel snapping is right
     * for a single horizontal rule, where it buys a crisp hairline; applied to a polyline it
     * quantises every point to the pixel grid and puts a visible staircase in any shallow slope. */
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const step = bars.length > 1 ? bars[1].timeStart - bars[0].timeStart : 0;
    /* AND EVERY VERTEX LANDS ON A DEVICE-PIXEL CENTRE (21e, "the line feels a bit blurry").
       The width was already whole device pixels; the POINTS were not, so a 3-device-px stroke
       centred between two device rows split 2/1 across both and read as a soft ribbon on any
       scaled display. Snapping quantises the path to the pixel lattice - the staircase this
       could put on a shallow slope is invisible at three device pixels of thickness, and the
       crispness is exactly what was missing. */
    /* Same still-frame rule as lineWidth above: with no device grid (crisp false mid-drag,
       harness geom without dpr) the vertices pass through UNSNAPPED rather than NaN - the
       line stays on screen and smooth, and snaps the moment the hand stops (21z.48). */
    const dSnap = (t) => (pdpr > 0 ? Math.round(t * pdpr) / pdpr : t) + (pdpr > 0 ? 0.5 / pdpr : 0.5);
    ctx.beginPath();
    let pen = false;
    let lx = 0;
    let ly = 0;
    for (let i = 0; i < vals.length; i++) {
      /* A NON-FINITE VERTEX POISONS THE WHOLE PATH. cvdClose is a running sum, so one bar
         without a delta (a freshly re-aggregated bar mid-drag, a partial live tail) turns it
         NaN and every later bar with it - and canvas drops the entire stroke, not just the
         bad vertex: the whole yellow line vanished for a frame, which is the pan flicker the
         owner reported. Lift the pen across the hole, exactly as the oscillator lines do;
         the panescope verifier's canvas mock throws on the same NaN the real canvas ate. */
      if (!Number.isFinite(vals[i])) { pen = false; continue; }
      const gap = i > 0 && step > 0 && bars[i].timeStart - bars[i - 1].timeStart > step * 1.5;
      const x = dSnap(barX(i));
      const yv = dSnap(y(vals[i]));
      if (!pen || gap) ctx.moveTo(x, yv);
      else ctx.lineTo(x, yv);
      pen = true;
      lx = x;
      ly = yv;
    }
    ctx.stroke();
    /* ONE BAR IN THE WINDOW, NO LINE: a single-vertex path is a lone moveTo and strokes
       nothing - at the owner's coarse ticks a drag that leaves one giant bar in view made
       this pane read as a black rectangle where the yellow line was (21z.48). The value is
       real, so a short dash of the line stands at it. */
    if (vals.length === 1) strokeLonePoint(ctx, lx, ly, Math.max(24, Math.min(barW * 0.6, 90)));

    /* Diagnostic: cheap, read-only, and the only way to see from outside the page what the line
       was actually asked to draw - where it lifted the pen, and whether any point was not a
       number. Same shape as window.__clusDiag. */
    if (typeof window !== 'undefined') {
      const holes = [];
      let nan = 0;
      for (let i = 0; i < vals.length; i++) {
        if (!Number.isFinite(vals[i])) nan++;
        if (i > 0 && step > 0 && bars[i].timeStart - bars[i - 1].timeStart > step * 1.5) {
          holes.push({ i, atIso: new Date(bars[i - 1].timeStart).toISOString(),
            minutes: (bars[i].timeStart - bars[i - 1].timeStart) / 60000 });
        }
      }
      window.__cvdDiag = { n: vals.length, stepMin: step / 60000, nan, holes: holes.slice(0, 40),
        holeCount: holes.length, lo, hi, type: cfg.cvdType };
    }

    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `${crispFont(PANE_FONT, pdpr)}px ${PALETTE.mono}`;
    ctx.textAlign = 'left';
    /* The gutter's two extremes are read as numbers, so they go on the grid like every other
       digit on this chart. */
    ctx.fillText(short(hi), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + 9, pdpr));
    ctx.fillText(short(lo), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + inner.h - 1, pdpr));
    gutterRungs(ctx, gutterXOf(geom, plotW), inner, lo, hi, y, short, pdpr);
  }

  if (cfg.showDeltaDivergence && series && series.divergence) {
    for (let i = 0; i < bars.length; i++) {
      const d = series.divergence[i];
      if (!d) continue;
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = d === 'bull' ? PALETTE.buy : PALETTE.sell;
      const dx = paneSnap(barX(i) - barW / 2, pdpr);
      ctx.fillRect(dx, paneSnap(pane.y + 1, pdpr), Math.max(1, paneSnap(barX(i) + barW / 2, pdpr) - dx),
        paneSnap(pane.y + pane.h - 1, pdpr) - paneSnap(pane.y + 1, pdpr));
      ctx.globalAlpha = 1;
    }
  }
}

/* ----------------------------------------------------- volume / trade count */

export function drawVol(ctx, pane, bars, geom, cfg) {
  /* Framed like every other pane: the header rule, the Volume label and the last value - the
     chrome (chip, close, move arrows, resize seam) sits on that header, and a strip without a
     header had nowhere to put it. */
  histPane(ctx, pane, bars, geom, cfg, 'Volume', (b) => b.volume);
}

/* The reference splits the count by aggressor side; the warehouse keeps ONE count per bar, so
 * the bar takes the candle's colour instead - the same rule the volume pane already uses. A
 * per-side split needs the archive re-aggregated with buy and sell counts kept apart. */
export function drawTrades(ctx, pane, bars, geom, cfg) {
  histPane(ctx, pane, bars, geom, cfg, 'Trade Count', (b) => b.trades);
}

/* One shape, two datasets: bars grow up from the pane floor, coloured by the candle's own
 * direction so the pane and the price agree about which side the activity came in on. Scaled to
 * the visible window's maximum - a session peak elsewhere in the archive must not flatten the
 * hour on screen. (Declared AFTER its two exports on purpose: the cfg-key audit attributes a
 * helper's reads to the export region it sits in, and these reads belong to the histogram
 * panes, not to whatever export happens to precede them.) */
function histPane(ctx, pane, bars, geom, cfg, label, valueOf, frameless) {
  const { barX, barW } = geom;
  const pdpr = paneDpr(geom);
  const last = bars[bars.length - 1];
  if (!frameless) {
    paneFrame(ctx, pane, geom, label,
      cfg.showLastValue && last ? (cfg.shortNumbers ? short(valueOf(last)) : full(valueOf(last), 0)) : '');
  }

  const inner = frameless
    ? { y: pane.y + 2, h: pane.h - 4 }
    : { y: pane.y + 16, h: pane.h - 20 };
  let max = 0;
  for (const b of bars) if ((valueOf(b) || 0) > max) max = valueOf(b);
  if (!(max > 0) || inner.h < 4) return;

  const floor = paneSnap(inner.y + inner.h, pdpr);
  ctx.globalAlpha = 0.8;
  /* THE PANE'S OWN COLOURS, not the buy/sell pair. The pane shipped painting PALETTE.buy/sell,
     which made the settings tree's Volume colours row a promise the pane never kept - the owner
     set nothing and watched his volume go whatever buy/sell were doing. volUp/volDown exist,
     are themed, and are now the fallback; a pane-level colour (the Volume pane's own settings)
     wins over both. */
  const upCol = cfg.upColor || PALETTE.volUp || PALETTE.buy;
  const downCol = cfg.downColor || PALETTE.volDown || PALETTE.sell;
  /* Width as a share of the slot, centred: a thinner comb over a dense footprint. */
  const wShare = Math.max(20, Math.min(100, Number(cfg.barWidthPct) || 100)) / 100;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const h = ((valueOf(b) || 0) / max) * inner.h;
    if (h < 0.5) continue;
    ctx.fillStyle = b.close >= b.open ? upCol : downCol;
    /* A pane of volume bars is a comb of identical widths, which makes it the place a
       half-pixel edge is most obvious: unsnapped, neighbouring bars come out visibly fatter and
       thinner than each other for no reason in the data. Both edges, and the height too. */
    const one = pdpr > 0 ? 1 / pdpr : 1;
    const w = barW * wShare;
    const hx = paneSnap(barX(i) - w / 2, pdpr) + one;
    const hx2 = paneSnap(barX(i) + w / 2, pdpr) - one;
    const hy = paneSnap(floor - h, pdpr);
    ctx.fillRect(hx, hy, Math.max(one, hx2 - hx), Math.max(one, floor - hy));
  }
  ctx.globalAlpha = 1;
}

/* ------------------------------------------------------------ open interest */

/* WHERE THE SESSION FIELD IS MEASURED FROM, AND WHY IT RESETS.
 *
 * Open interest has no zero worth drawing - it never goes near one, so a field drawn from the pane
 * floor is a solid block that says nothing. What the reference measures against is THE DAY'S OWN
 * OPENING READING, and it starts again at UTC midnight. That reset is the whole point: a day that
 * ends with more contracts than it opened with is one continuous blue field, the next day opens a
 * new baseline, and if that one bleeds off it is one continuous red field. The colour flip at the
 * date line IS the information - it is the day's net position change, read at a glance.
 *
 * Anchored once per VIEW instead, the field only ever flipped colour where the visible range
 * happened to start, which is a property of the scroll position and not of the market.
 *
 * Returns one baseline per bar. A day whose first bars have no sample yet inherits the carried
 * reading, which is what "the day opened here" means when the venue had not published by 00:00. */
function dayBaselines(series, bars, session) {
  const base = new Array(series.length).fill(null);
  let day = null;
  let cur = null;
  for (let i = 0; i < series.length; i++) {
    const b = bars[i];
    /* The same session the rest of the chart means - see sessionStartIndex. */
    const d = b ? sessionStartOf(session, b.timeStart) : day;
    if (d !== day) {
      day = d;
      /* The day opens at this bar's OPEN, not its close: the close already contains the day's
         first move, and measuring the move against itself hides it. */
      if (series[i]) cur = series[i].open;
    }
    base[i] = cur;
  }
  return base;
}

/* The field itself: between each bar's reading and its day's baseline, blue above and red below.
 *
 * Drawn per bar at full slot width rather than as one polygon, because the colour changes wherever
 * the series crosses its baseline and a single path cannot carry two fills. Consecutive bars share
 * an edge and fuse into the continuous block the reference draws.
 *
 * WHY EVERY EDGE IS AN INTEGER. The slot boundaries used to be `barX(i) - barW / 2` at a width of
 * `barW + 0.6`: both fractional, so every column landed on a half pixel and the canvas
 * anti-aliased its left and right edges, and the 0.6 of overhang painted each shared seam TWICE
 * at partial alpha. The result was a block with a lighter hairline down every bar boundary - the
 * blur and the stripes that made this pane look drawn rather than measured. Rounding both
 * boundaries means neighbours share ONE exact integer edge: they tile with no seam and no
 * overlap, at any zoom. */
function fillDayField(ctx, series, base, y, inner, barX, barW, alpha, pdpr = 0) {
  const oneDev = pdpr > 0 ? 1 / pdpr : 1;
  const clamp = (v) => Math.max(inner.y, Math.min(inner.y + inner.h, v));
  ctx.globalAlpha = alpha;
  for (let i = 0; i < series.length; i++) {
    const o = series[i];
    const b = base[i];
    if (!o || b == null) continue;
    const yb = Math.round(clamp(y(b)));
    const yc = Math.round(clamp(y(o.close)));
    if (Math.abs(yc - yb) < 1) continue;
    const x0 = paneSnap(barX(i) - barW / 2, pdpr);
    const x1 = paneSnap(barX(i) + barW / 2, pdpr);
    ctx.fillStyle = o.close >= b ? PALETTE.oiUp : PALETTE.oiDown;
    /* Rounded to a whole CSS pixel, which is a whole DEVICE pixel only at a ratio of one - and
       the vertical edges were never snapped at all, so an open-interest body was soft top and
       bottom on every display the owner actually uses. */
    const oy = paneSnap(Math.min(yb, yc), pdpr);
    ctx.fillRect(x0, oy, Math.max(oneDev, x1 - x0),
      Math.max(oneDev, paneSnap(Math.max(yb, yc), pdpr) - oy));
  }
  ctx.globalAlpha = 1;
}

/* The baseline drawn as a stepped line, one flat run per day. It is the top edge of a red block and
 * the bottom edge of a blue one, so without it the field has no datum and the reader cannot see
 * what the colour is measured against. */
function strokeDayBaseline(ctx, series, base, y, inner, barX, barW) {
  const clamp = (v) => Math.max(inner.y, Math.min(inner.y + inner.h, v));
  /* THIN AND DASHED, at his word: "the horizontal line inside the indicator, the daily open - I
     want it dashed instead of a straight line. Thin dash line."
     I had made it solid on the argument that a dash reads as an estimate while this is a measured
     reading. That argument is wrong here for a reason the argument could not see: this line is not
     a level in the series, it is the DATUM the field is coloured against, and a datum wants to sit
     behind the reading rather than compete with it. A one-pixel 2/2 dash in the quiet ink is
     legible where it crosses a block and disappears where it does not, which is exactly the job. */
  ctx.strokeStyle = PALETTE.inkDim;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  let prev = null;
  for (let i = 0; i < series.length; i++) {
    const b = base[i];
    if (b == null) continue;
    const yb = Math.round(clamp(y(b))) + 0.5;
    const x0 = Math.round(barX(i) - barW / 2);
    const x1 = Math.round(barX(i) + barW / 2);
    if (prev === null || b !== prev) ctx.moveTo(x0, yb);
    ctx.lineTo(x1, yb);
    prev = b;
  }
  ctx.stroke();
  /* Put the dash back, or every stroke drawn after this one in the frame inherits it. */
  ctx.setLineDash([]);
}

export function drawOi(ctx, pane, bars, geom, cfg, oiBars, fullOi) {
  const pdpr = paneDpr(geom);
  const oneDev = pdpr > 0 ? 1 / pdpr : 1;
  const { plotW, barX, barW } = geom;
  const lastOi = oiBars && oiBars.length ? oiBars.filter(Boolean).slice(-1)[0] : null;
  /* CARRY-FORWARD, hoisted above the header because the header reads it too. Open interest
     publishes every few minutes, so on a fine timeframe most bars carry no sample and the pane
     degraded to scattered dots - candles invisible, line broken. Between samples the last close is
     carried as a flat reading, which is exactly what "no new figure" means, so the ribbon stays
     continuous at every zoom. A carried bar has no direction: candle mode draws it as a hairline
     of the last value in the quiet ink, never the up/down pair. */
  const series = [];
  {
    let prev = null;
    for (const o of (oiBars || [])) {
      if (o) { series.push(o); prev = o; }
      else if (prev) series.push({ open: prev.close, high: prev.close, low: prev.close, close: prev.close, carried: true });
      else series.push(null);
    }
  }
  /* THE HEADER READS THE BAR UNDER THE CROSSHAIR, and only falls back to the newest when nothing
     is being pointed at. Pinned to the last bar it could not answer the one question the pane is
     hovered for - "what was open interest on THIS candle" - and left the alignment unprovable:
     the number never changed as the cursor moved across the chart. */
  const at = geom && Number.isInteger(geom.hoverIndex) ? geom.hoverIndex : -1;
  const readOi = (at >= 0 && at < series.length && series[at]) ? series[at] : lastOi;
  /* THE HEADER SAYS WHAT THE PANE IS (owner: the venue-and-symbol string read as gibberish on
     the strip - "make it say open interest"). The venue still lives in the OI settings, where
     it is a decision someone made, not a caption to decode. */
  const headerEnd = paneFrame(ctx, pane, geom, 'Open Interest',
    readOi ? short(readOi.close) : '');

  /* WHO IS ENTERING, said in one word. Open interest alone only answers "more positions" or
     "fewer"; the price says WHICH side opened them. Both rising: longs are entering. OI rising
     while price falls: shorts are entering. OI falling while price rises: shorts are covering.
     Both falling: longs are leaving. The verdict is the newest sampled reading against the same
     stretch a few bars back - one flat carry-forward cannot flip the word - and it sits in the
     header strip right of the value, where "hard to read on mobile" is answered by a word
     instead of a squint. Grey says positions LEFT the room; green and red say who came in. */
  {
    const sampled = series.filter((o) => o && !o.carried);
    if (sampled.length >= 3 && bars.length >= 3) {
      const back = Math.min(4, sampled.length - 1, bars.length - 1);
      const oiNow = sampled[sampled.length - 1].close;
      const oiThen = sampled[sampled.length - 1 - back].close;
      const pxNow = bars[bars.length - 1].close;
      const pxThen = bars[bars.length - 1 - back].close;
      if (Number.isFinite(oiNow) && Number.isFinite(oiThen) && Number.isFinite(pxNow)) {
        const oiUp = oiNow > oiThen;
        const pxUp = pxNow >= pxThen;
        const verdict = oiUp && pxUp ? ['LONGS IN', PALETTE.buy]
          : oiUp ? ['SHORTS IN', PALETTE.sell]
          : pxUp ? ['SHORTS OUT', PALETTE.inkDim]
          : ['LONGS OUT', PALETTE.inkDim];
        ctx.font = `600 ${crispFont(PANE_FONT, pdpr)}px ${PALETTE.ui}`;
        const w = ctx.measureText(verdict[0]).width + 12;
        const x0 = paneSnap((headerEnd || 21) + 6, pdpr);
        const y0 = paneSnap(pane.y + 2, pdpr);
        ctx.fillStyle = PALETTE.bg;
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(x0, y0, w, 13, 3);
          ctx.fill();
          ctx.strokeStyle = verdict[1];
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          ctx.fillRect(x0, y0, w, 13);
          ctx.strokeStyle = verdict[1];
          ctx.lineWidth = 1;
          ctx.strokeRect(x0, y0, w, 13);
        }
        ctx.fillStyle = verdict[1];
        ctx.textAlign = 'left';
        ctx.fillText(verdict[0], x0 + 6, y0 + 10);
      }
    }
  }

  if (!oiBars || !oiBars.some(Boolean)) {
    // an array of nulls used to fall through and print a garbage 0..1 axis
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `500 ${crispFont(PANE_FONT, pdpr)}px ${PALETTE.ui}`;
    ctx.textAlign = 'left';
    ctx.fillText('no open interest for this range', paneSnap(headerEnd, pdpr), paneSnap(pane.y + 12, pdpr));
    return;
  }

  const inner = { y: pane.y + 16, h: pane.h - 20 };

  /* WHAT THE PANE IS SCALED AGAINST, which is the whole of the "Line type" control.
   *
   * It was passed to this function and never read, so the pane always fitted the visible bars and
   * the three-way choice did nothing. The difference is not cosmetic: open interest moving a
   * quarter of a percent looks like a cliff on a visible-range scale and like a flat line on a
   * full-data one, and which of those is the truth depends entirely on the question being asked.
   * Visible range answers "what happened here"; full data answers "is this a lot".
   *
   * Session is the day the newest bar in view belongs to. */
  const scaleFrom = cfg.lineType === 'Visible range' ? oiBars
    : cfg.lineType === 'Session' ? oiBars.slice(sessionStartIndex(bars, cfg.session))
      : (fullOi && fullOi.length ? fullOi : oiBars);
  const src = scaleFrom.some(Boolean) ? scaleFrom : oiBars;
  let [lo, hi] = extent(src.flatMap((o) => (o ? [o.high, o.low] : [])));
  /* Breathing room: fitted EXACTLY, the biggest candle of the window touches both edges and
     its body gets crushed against the frame. Six percent a side keeps every body inside. */
  const fitPad = (hi - lo || 1) * 0.06;
  lo -= fitPad;
  hi += fitPad;
  const y = (v) => inner.y + inner.h - ((v - lo) / (hi - lo || 1)) * inner.h;

  /* Candles ALWAYS when candles are chosen - the auto line under 4px lasted one evening
     before the owner sent it back: "I want candles constantly, I don't want that line."
     At extreme density a candle is one honest pixel; the flats-fuse below keeps the ribbon
     continuous either way. */
  const roomForCandles = true;

  /* THE SESSION FIELD, which is what this pane looks like by default.
   *
   * One baseline per UTC day, the field between it and the reading, blue above and red below, and
   * it is drawn FIRST so the candles stand on it rather than behind it. This is the "Fill session
   * histogram" control - "Histogram mode" below is a separate thing, and conflating them is what
   * produced a flat single-colour wash under a pane that is supposed to show the day's net change. */
  const base = dayBaselines(series, bars, cfg.session);
  if (cfg.fillSession !== false) {
    fillDayField(ctx, series, base, y, inner, barX, barW, (cfg.fillOpacity ?? 13) / 100, pdpr);
    strokeDayBaseline(ctx, series, base, y, inner, barX, barW);
  }

  /* HISTOGRAM MODE: the same measurement drawn as solid columns instead of a field, off the same
     per-day baseline. Filled from the pane FLOOR, as it used to be, every column ran the full
     height of the pane and the mode said exactly what the candles already said. */
  if (cfg.histogram && roomForCandles) {
    const clampH = (v) => Math.max(inner.y, Math.min(inner.y + inner.h, v));
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < series.length; i++) {
      const o = series[i];
      const b = base[i];
      if (!o || b == null) continue;
      const yb = Math.round(clampH(y(b)));
      const yc = Math.round(clampH(y(o.close)));
      /* Columns here are meant to stand APART, so the gap comes off an INTEGER slot: a one-pixel
         inset measured from a half-pixel edge is a two-pixel smear on one side and none on the
         other, which is why the gaps used to look uneven across the pane. */
      const x0 = paneSnap(barX(i) - barW / 2, pdpr) + oneDev;
      const x1 = paneSnap(barX(i) + barW / 2, pdpr) - oneDev;
      ctx.fillStyle = o.close >= b ? PALETTE.oiUp : PALETTE.oiDown;
      const oy = paneSnap(Math.min(yb, yc), pdpr);
      ctx.fillRect(x0, oy, Math.max(oneDev, x1 - x0),
        Math.max(oneDev, paneSnap(Math.max(yb, yc), pdpr) - oy));
    }
    ctx.globalAlpha = 1;
  }

  /* The direction of the last SAMPLED candle; a carried stretch inherits it (see below). */
  let lastDir = 0;
  for (let i = 0; i < series.length; i++) {
    const o = series[i];
    if (!o) continue;
    const x = barX(i);
    if (!cfg.candles || !roomForCandles) continue;
    /* EVERY bar is a candle, carried or sampled - the reference's OI ribbon. Drawing carried
       readings as faint hairlines made two species share one pane, and at a fine timeframe the
       hairlines outnumbered the candles ten to one: the owner read it as "dashes and dots,
       glitched, can't read it". A carried bar is a flat candle (open = close = last reading)
       at the same width and weight as its sampled neighbours, so quiet stretches
       read as a stepped ribbon instead of debris. */
    const carried = !!o.carried;
    const flat = o.close === o.open;
    const sampledMove = !carried && !flat;
    const up = o.close >= o.open;
    if (sampledMove) lastDir = up ? 1 : -1;
    /* Open interest is not buy and sell. Rising OI is new positions being opened, falling OI is
       positions being closed, on either side - so it gets its OWN pair (blue up, red down, as the
       reference draws it) rather than borrowing the bid-ask colours and implying a direction the
       number does not carry. */
    /* 20y: A CARRIED STRETCH INHERITS THE DIRECTION THAT PRODUCED IT. The old neutral ink turned
       every quiet stretch grey - on a one-minute chart, where open interest publishes every few
       minutes, the pane was nine grey underscores to one real candle: "a bunch of grey
       underscores and then a blue or a red candle". A carried reading is the same figure the
       market is still standing at, so it takes the colour of the last sampled candle, drawn
       quieter (35% under the 70% the real bodies run) - the ribbon reads as one continuous
       blue/red line with the fresh prints standing in front of it, which is exactly how the
       reference's ribbon reads. */
    const col = carried ? (lastDir >= 0 ? PALETTE.oiUp : PALETTE.oiDown)
      : sampledMove ? (up ? PALETTE.oiUp : PALETTE.oiDown)
        : PALETTE.inkDim;
    {
      /* THE WICK STAYS. Taking it away was tried and sent straight back - "not a line chart,
         candles like it was before". Without a high-low a body of three or four pixels is a dash,
         and a row of dashes at slightly different heights is a stepped line, whatever the setting
         is called. The range is most of what makes a candle read as a candle here.
         It is drawn on a half-pixel centre so a one-pixel stroke lands on one pixel column rather
         than smeared across two - the same reason every other edge in this pane is rounded. */
      if (!flat && o.high !== o.low) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, Math.round(y(o.high)));
        ctx.lineTo(Math.round(x) + 0.5, Math.round(y(o.low)));
        ctx.stroke();
      }
      /* Two species, two weights - "there's no candles, it's more like a line" was this
         exact pane with every body clamped to the same 2px as the carried ribbon between
         samples. A DIRECTIONAL body now never drops under 3px, and a CARRIED stretch thins
         to a hairline: the ribbon recedes, the candles stand. A sampled bar that truly
         closed where it opened keeps candle weight - it is a reading, not a gap. */
      const top = Math.round(Math.min(y(o.open), y(o.close)));
      const h = Math.round(carried ? 2 : Math.max(flat ? 2 : 3, Math.abs(y(o.close) - y(o.open))));
      ctx.fillStyle = col;
      /* THE BODY IS SEE-THROUGH, THE WICK IS NOT. Bodies draw at 70% so the session field and
         the grid read through the ribbon; the hairline wick keeps its full ink so the range
         stays exact. Owner: "lower opacity like 70% ... the wick is plain 100%."
         A CARRIED body runs quieter still (35%) - it is the same figure held, not a fresh
         reading, and the ribbon should recede behind the candles that mark real prints. */
      ctx.globalAlpha = carried ? 0.45 : 0.7;
      /* Carried readings run the FULL slot, edge to shared edge: consecutive flats fuse into one
         stepped ribbon with no seams. DIRECTIONAL candles run the full slot too now (21e, owner:
         "too much space in between each candle ... make oi candles wider so they don't have gaps
         in between them") - the old one-device-pixel inset per side opened a seam between every
         pair of candles and read as a comb. The bodies are 70% alpha, so two neighbours of one
         colour simply fuse across the old seam, and the wick still marks each candle's centre.
         Both boundaries are rounded, so the fuse is exact; the old `barW + 0.6` overhang
         double-painted every seam and left a hairline down it - the snap is what fixed that. */
      const s0 = paneSnap(x - barW / 2, pdpr);
      const s1 = paneSnap(x + barW / 2, pdpr);
      const st = paneSnap(top, pdpr);
      const sh = Math.max(oneDev, paneSnap(top + h, pdpr) - st);
      ctx.fillRect(s0, st, Math.max(oneDev, s1 - s0), sh);
      ctx.globalAlpha = 1;
    }
  }

  if ((!cfg.candles && !cfg.histogram) || ((cfg.candles || cfg.histogram) && !roomForCandles)) {
    const pts = [];
    for (let i = 0; i < series.length; i++) {
      /* a non-finite close poisons the polyline the same way a NaN does in the CVD pane */
      if (series[i] && Number.isFinite(series[i].close)) pts.push([barX(i), y(series[i].close)]);
    }
    if (pts.length > 1) {
      /* No fill here any more: the per-day session field above is drawn for BOTH modes, so a
         second one under the line double-painted it. What this block still fixes is that the line
         and its fill used to sit inside one `fillSession !== false` guard - turning the fill off
         blanked the pane entirely and the control read as "hide this indicator". */
      ctx.strokeStyle = PALETTE.oi;
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
    } else if (pts.length === 1) {
      /* One sample in the window is the coarse-tick routine (21z.48): without this the OI
         line vanished the same way the CVD line did - "OI may also do that", it does. */
      ctx.strokeStyle = PALETTE.oi;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      strokeLonePoint(ctx, pts[0][0], pts[0][1], Math.max(24, Math.min(barW * 0.6, 90)));
    }
  }

  /* WHERE A LABEL SITS, AND HOW MANY OF THEM THERE ARE. Both were wrong in the same screenshot.
   *
   * POSITION. Every label was pinned above its bar, so a falling reading printed its number on
   * top of the candle that had just dropped away from it. A label now sits above a bar that
   * closed up and below one that closed down - the direction said a second time, by placement,
   * which is what makes a column of numbers readable at a glance.
   *
   * DENSITY. The old gate was `barW >= 34`: it measured the SLOT and never the text. "485.2M" is
   * about forty pixels of mono, so at any slot between thirty-four and its own width the numbers
   * printed straight through each other - the "484.4M484.4M" smear. Each label is measured now
   * and skipped unless it clears the last one actually drawn, so the pane thins its own labels
   * out as it densifies instead of overprinting them.
   *
   * Neutral ink, not the buy/sell pair: the candles behind them already carry the colour, and two
   * colour languages in one pane is what made the numbers read as a separate broken layer. */
  /* AND ONLY WHEN THE BARS ARE WIDE, which is the owner's own rule: "they should only be when
   * it's, like, very zoomed in".
   *
   * Packing by measured width alone is not that rule. An abbreviated figure is six glyphs, so it
   * keeps fitting between 40-pixel bars, and the pane fills with a continuous row of numbers that
   * differ in their fourth digit - readable one at a time and wallpaper as a set. A label earns
   * its place when it fits INSIDE THE BAR IT DESCRIBES, which is a zoom where the candle under it
   * is worth reading too; the packing rule below then only has to stop the survivors touching. */
  const labelFits = (txt) => textW(ctx, txt) <= barW - 6;
  if (cfg.textType && cfg.textType !== 'None') {
    /* Apple-Clock numerals: the platform face at a medium weight, quiet ink. The mono face here is
       what made the numbers read as a readout taped over the chart rather than part of it. */
    ctx.font = `500 ${crispFont(PANE_FONT - 1, pdpr)}px ${NUM_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.inkDim;
    let lastRight = -Infinity;
    for (let i = 1; i < series.length; i++) {
      const o = series[i];
      const prev = series[i - 1];
      /* A carried bar is not a new reading - labelling one prints the previous number again. */
      if (!o || !prev || o.carried) continue;
      const d = o.close - prev.close;
      const num = (v) => (cfg.shortNumbers === false ? full(v, 0) : short(v));
      let txt;
      if (cfg.textType === 'OI Close') txt = num(o.close);
      else if (cfg.textType === 'OI Delta') txt = (d >= 0 ? '+' : '') + num(d);
      else txt = (d >= 0 ? '+' : '') + (prev.close ? ((d / prev.close) * 100).toFixed(2) : '0') + '%';
      if (!labelFits(txt)) continue;
      const x = barX(i);
      const half = ctx.measureText(txt).width / 2;
      /* A label that runs off either end of the plot is drawn as a fragment - the left edge showed
         ".71M" of a five-figure reading. Half a number is worse than no number. */
      if (x - half < 1 || x + half > plotW - 1) continue;
      if (x - half < lastRight + 5) continue;
      lastRight = x + half;
      const yy = d >= 0 ? y(o.high) - 4 : y(o.low) + PANE_FONT;
      ctx.fillText(txt, paneSnap(x, pdpr),
        paneSnap(Math.max(inner.y + PANE_FONT - 2, Math.min(inner.y + inner.h - 2, yy)), pdpr));
    }
  }

  if (cfg.zigZag) {
    const minPct = (cfg.zigZagMinPct ?? 0.5) / 100;
    const pts = [];
    let anchor = null;
    let dir = 0;
    for (let i = 0; i < oiBars.length; i++) {
      const o = oiBars[i];
      if (!o) continue;
      if (!anchor) { anchor = { i, v: o.close }; pts.push(anchor); continue; }
      const change = (o.close - anchor.v) / (anchor.v || 1);
      const d = Math.sign(change);
      if (Math.abs(change) >= minPct) {
        if (d === dir) { pts[pts.length - 1] = { i, v: o.close }; }
        else { pts.push({ i, v: o.close }); dir = d; }
        anchor = { i, v: o.close };
      }
    }
    if (pts.length > 1) {
      ctx.strokeStyle = PALETTE.poc;
      ctx.lineWidth = 1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach((pt, i) => (i ? ctx.lineTo(barX(pt.i), y(pt.v)) : ctx.moveTo(barX(pt.i), y(pt.v))));
      ctx.stroke();
    }
  }

  /* The axis, and the last value beside it. Both controls were passed here and ignored: the pane
     always abbreviated and always drew the extremes. Open interest runs to nine figures, so
     "Short numbers" off is a real request - it is the difference between 615.4M and the exact
     contract count someone is reconciling against an exchange page. */
  if (cfg.showLastValue !== false) {
    const fmt = (v) => (cfg.shortNumbers === false ? full(v, 0) : short(v));
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `${crispFont(PANE_FONT, pdpr)}px ${NUM_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(fmt(hi), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + 9, pdpr));
    ctx.fillText(fmt(lo), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + inner.h - 1, pdpr));
    gutterRungs(ctx, gutterXOf(geom, plotW), inner, lo, hi, y, fmt, pdpr);
  }
}

/* ------------------------------------------------------------- net long/short
 * Exocharts' published rule, which needs OI and therefore cannot come from trades alone:
 *   price up + OI up = new longs, price down + OI up = new shorts,
 *   price down + OI down = long covering, price up + OI down = short covering. */

export function drawNetSide(ctx, pane, bars, geom, cfg, oiBars, side) {
  const pdpr = paneDpr(geom);
  const oneDev = pdpr > 0 ? 1 / pdpr : 1;
  const { plotW, barX, barW } = geom;
  const isLong = side === 'long';
  const headerEnd = paneFrame(ctx, pane, geom, isLong ? 'Net longs' : 'Net shorts', '');

  if (!oiBars || !oiBars.some(Boolean)) {
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `500 ${crispFont(PANE_FONT, pdpr)}px ${PALETTE.ui}`;
    ctx.fillText('needs open interest', paneSnap(headerEnd, pdpr), paneSnap(pane.y + 12, pdpr));
    return;
  }

  const inner = { y: pane.y + 16, h: pane.h - 20 };

  /* The price-and-open-interest cross, one side of it.
   *
   *   price UP   + OI UP    new longs          NL, positive
   *   price DOWN + OI DOWN  longs closing      NL, negative
   *   price DOWN + OI UP    new shorts         NS, positive
   *   price UP   + OI DOWN  shorts covering    NS, negative
   *
   * So a positive bar is always "positions were OPENED on this side" and a negative one is always
   * "positions were closed on this side", whichever side you are reading. The two panes together
   * carry all four states; either one alone carries two, which is why this was never one series. */
  const flows = bars.map((b, i) => {
    const o = oiBars[i];
    const prev = oiBars[i - 1];
    if (!o || !prev) return 0;
    const dOi = o.close - prev.close;
    const dP = b.close - b.open;
    if (dOi === 0 || dP === 0) return 0;
    const opening = isLong ? dP > 0 && dOi > 0 : dP < 0 && dOi > 0;
    const closing = isLong ? dP < 0 && dOi < 0 : dP > 0 && dOi < 0;
    if (opening) return Math.abs(dOi);
    if (closing) return -Math.abs(dOi);
    return 0;   // this bar belongs to the other side
  });

  const openCol = cfg.openColor || (isLong ? PALETTE.nl : PALETTE.ns);
  const exitCol = cfg.exitColor || PALETTE.inkDim;
  const zero = cfg.fullHeight ? inner.y + inner.h : inner.y + inner.h / 2;
  const halfH = cfg.fullHeight ? inner.h : inner.h / 2;

  if (cfg.zeroLine !== false) {
    ctx.strokeStyle = PALETTE.grid;
    ctx.beginPath();
    const nzr = paneRule(zero, pdpr, 1);
    ctx.lineWidth = nzr.width;
    ctx.moveTo(0, nzr.pos);
    ctx.lineTo(plotW, zero + 0.5);
    ctx.stroke();
  }

  if (cfg.histogram === false) {
    /* The running total. `scope` decides where the accumulation STARTS, exactly as it does for
       CVD: from the session open, from the left edge of what is on screen, or from the beginning
       of the loaded window. A cumulative series without a stated origin is not a measurement. */
    const startAt = cfg.scope === 'Full data' ? 0
      : cfg.scope === 'Session' ? sessionStartIndex(bars, cfg.session)
        : 0; // 'Visible range' - these bars ARE the visible range
    const net = [];
    let run = 0;
    for (let i = 0; i < flows.length; i++) {
      if (i >= startAt) run += flows[i];
      net.push(run);
    }
    const top = Math.max(...net, 0);
    const bot = Math.min(...net, 0);
    const sp = top - bot || 1;
    const y = (v) => inner.y + inner.h - ((v - bot) / sp) * inner.h;
    ctx.strokeStyle = net[net.length - 1] >= 0 ? openCol : exitCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    net.forEach((v, i) => (i ? ctx.lineTo(barX(i), y(v)) : ctx.moveTo(barX(i), y(v))));
    ctx.stroke();
    /* Coarse ticks, one bar, no line - same lone-moveTo vanish as CVD and OI (21z.48). */
    if (net.length === 1) strokeLonePoint(ctx, barX(0), y(net[0]), Math.max(24, Math.min(barW * 0.6, 90)));
    if (cfg.showLastValue !== false) {
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.font = `${PANE_FONT}px ${PALETTE.mono}`;
      ctx.fillText(cfg.shortNumbers === false ? String(Math.round(net[net.length - 1]))
        : short(net[net.length - 1]), paneSnap(gutterXOf(geom, plotW), pdpr),
      paneSnap(y(net[net.length - 1]) + 3, pdpr));
    }
    if (cfg.zigZag) drawZigZag(ctx, net, barX, y, cfg.zigZagMinPct);
    drawNetText(ctx, cfg, bars, flows, net, oiBars, barX, inner, isLong, pdpr);
    return;
  }

  const span = Math.max(maxOf(flows, Math.abs), 1);
  for (let i = 0; i < flows.length; i++) {
    const f = flows[i];
    if (!f) continue;
    const h = (Math.abs(f) / span) * halfH;
    /* Opening is the side's colour, closing is the quiet one. Both are the same side, so they must
       not read as two different instruments - but a wall of new shorts and a wall of shorts
       covering mean opposite things and cannot look identical either. */
    ctx.fillStyle = f > 0 ? openCol : exitCol;
    ctx.globalAlpha = ((cfg.fillOpacity ?? 40) / 100) + 0.3;
    const w = Math.max(2, Math.min(barW - 2, barW * 0.5));
    /* Both edges and both ends: a net long/short pane is another comb of identical widths. */
    const nx = paneSnap(barX(i) - w / 2, pdpr);
    const ny = paneSnap(f > 0 ? zero - h : (cfg.fullHeight ? zero - h : zero), pdpr);
    ctx.fillRect(nx, ny, Math.max(oneDev, paneSnap(barX(i) + w / 2, pdpr) - nx),
      Math.max(oneDev, paneSnap((f > 0 ? zero - h : (cfg.fullHeight ? zero - h : zero)) + h, pdpr) - ny));
  }
  ctx.globalAlpha = 1;

  if (cfg.showLastValue !== false) {
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `${PANE_FONT}px ${PALETTE.mono}`;
    ctx.fillText(cfg.shortNumbers === false ? String(Math.round(span)) : short(span),
      paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + 9, pdpr));
  }
  if (cfg.zigZag) {
    /* Over the running total even here: the bars themselves have no trend to zig against, each one
       starting again from zero. The swing is in what they add up to. */
    const net = [];
    let run = 0;
    for (const f of flows) net.push((run += f));
    const t = Math.max(...net, 0);
    const b = Math.min(...net, 0);
    const sp = t - b || 1;
    drawZigZag(ctx, net, barX,
      (v) => inner.y + inner.h - ((v - b) / sp) * inner.h, cfg.zigZagMinPct);
  }
  drawNetText(ctx, cfg, bars, flows, null, oiBars, barX, inner, isLong, pdpr);
}

/* ZigZag over the running total: only legs worth at least `minPct` of the series range survive.
 *
 * The point is not decoration. A net-flow line is noisy at bar granularity and the eye invents
 * swings in it; forcing a leg to clear a stated threshold is what separates a real reversal in
 * positioning from a wiggle, and it states the threshold instead of leaving it to taste. */
function drawZigZag(ctx, net, barX, y, minPct) {
  if (net.length < 3) return;
  const top = Math.max(...net);
  const bot = Math.min(...net);
  const span = top - bot;
  if (!span) return;
  const need = span * (Math.max(0.01, minPct || 0.05) / 100);

  const pivots = [0];
  let dir = 0;            // +1 while rising, -1 while falling, 0 until the first leg clears
  let extreme = net[0];
  let extremeAt = 0;
  for (let i = 1; i < net.length; i++) {
    const v = net[i];
    if (dir >= 0 && v > extreme) { extreme = v; extremeAt = i; }
    if (dir <= 0 && v < extreme) { extreme = v; extremeAt = i; }
    if (dir >= 0 && extreme - v >= need) {
      pivots.push(extremeAt); dir = -1; extreme = v; extremeAt = i;
    } else if (dir <= 0 && v - extreme >= need) {
      pivots.push(extremeAt); dir = 1; extreme = v; extremeAt = i;
    }
  }
  pivots.push(net.length - 1);

  ctx.save();
  ctx.strokeStyle = PALETTE.inkDim;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  pivots.forEach((p, i) => (i ? ctx.lineTo(barX(p), y(net[p])) : ctx.moveTo(barX(p), y(net[p]))));
  ctx.stroke();
  ctx.restore();
}

/**
 * The index of the first bar of the last session in view, for a session-scoped total.
 *
 * TAKES THE SESSION, which it used to throw away. `data.session` carries a real one - Hong Kong,
 * London, NASDAQ - and the CVD pane has always honoured it. The open-interest and net-side panes
 * did not, so on one chart with one setting the pane marked "Session" meant the UTC day in two
 * places and the chosen session in a third.
 *
 * It takes the preset NAME rather than an offset because the offset is not a constant: a venue
 * that keeps DST opens at two different UTC hours across the year.
 */
function sessionStartIndex(bars, session) {
  if (!bars.length) return 0;
  const day = (t) => sessionStartOf(session, t);
  const lastDay = day(bars[bars.length - 1].timeStart);
  for (let i = bars.length - 1; i >= 0; i--) {
    if (day(bars[i].timeStart) !== lastDay) return i + 1;
  }
  return 0;
}

/* The text over the last bar. Close is the running total, Delta is this bar's flow, and Delta as a
   share of OI is the one that travels between instruments - ten thousand contracts means nothing
   until you know whether open interest is a hundred thousand or ten million. */
function drawNetText(ctx, cfg, bars, flows, net, oiBars, barX, inner, isLong, pdpr = 0) {
  if (!cfg.textType || cfg.textType === 'None' || !bars.length) return;
  const i = bars.length - 1;
  const fmt = (v) => (cfg.shortNumbers === false ? String(Math.round(v)) : short(v));
  let text = '';
  if (cfg.textType.endsWith('Close')) text = fmt(net ? net[i] : flows[i]);
  else if (cfg.textType.endsWith('Delta')) text = fmt(flows[i]);
  else {
    const oi = oiBars[i] && oiBars[i].close;
    text = oi ? `${((flows[i] / oi) * 100).toFixed(2)}%` : '-';
  }
  ctx.fillStyle = isLong ? PALETTE.nl : PALETTE.ns;
  ctx.font = `${PANE_FONT}px ${PALETTE.mono}`;
  ctx.textAlign = 'right';
  ctx.fillText(text, paneSnap(barX(i), pdpr), paneSnap(inner.y + 10, pdpr));
  ctx.textAlign = 'left';
}

/* The FPBS cell grammar, 1:1 with the owner's running Exocharts (photographed, not remembered):
 *
 *  - VOLUME (and the other unsigned magnitudes) grade from near-white to BLUE - blue is the
 *    reference's volume colour, and it is what keeps the strip readable next to a green/red
 *    delta row: two rows answering different questions do not wear the same hue.
 *  - DELTA and CVD grade from near-white to the buy/sell pair by sign.
 *  - Both are OPAQUE: the ramp carries the weight, exactly like the cluster cells above, and the
 *    ink flips per cell (dark on pale, white on saturated) through the same inkFor().
 *  - DELTA MAX / DELTA MIN print as BARE coloured figures on the dark ground, weight carried by
 *    the glyph's own alpha - the reference's fade-text grading, which is how his strip draws
 *    exactly these two rows.
 *  - TIME and POC are reference figures, not magnitudes: quiet ink, no heat.
 */
/* THE VOLUME ROW'S HIGH END (21z.49): #3452d8 read as "too blue" at full heat - the owner's
 * words - so the fallback follows fpbsRowDefaults to the lighter #7d9bf0, same hue.
 */
const FPBS_VOL_HIGH = '#7d9bf0';
/* THE QUIET END OF THE RAMP IS THE CHART, not a near-white constant.
 *
 * "The colours are a bit weak on the FPBS indicator." They were, and it is the same defect the
 * cluster ramp was fixed for: the reference's recipe - quiet cells tend towards white - is
 * written for a WHITE chart. Shipped as #f2f3f5 on a dark one it inverts the instrument. Every
 * ordinary bar paints a near-white slab, the strip becomes a bright band across a dark pane, and
 * the cells that actually matter cannot stand out because everything already shouts. A screen of
 * that is exactly what "weak" means: no contrast left to spend.
 *
 * Derived from the background instead, through the same lowColor() the cluster grid uses, so the
 * recipe reads the same way on either theme - start at the chart, climb toward the row's colour -
 * and a busy cell is the loudest thing in its row because its neighbours are not competing. */
const fpbsLow = () => lowColor({});

/* ONE HEAT RECIPE FOR THE WHOLE PRODUCT.
 *
 * A straight mix from the ground to the row's colour is a ramp, and it is not the ramp this chart
 * uses: the cluster grid runs its cells through rampColor(), where LIGHTNESS climbs on schedule
 * and CHROMA lags behind it. That second part is the whole difference between a strip you can
 * read and a strip of coloured slabs - with chroma on the same schedule as lightness, a cell at
 * half weight is already half-saturated blue, so a row of ordinary bars comes out as a solid
 * band and the busy ones have nowhere left to go. Everything shouts, nothing stands out, and that
 * is the "weak colours" report even though the colours are at full strength.
 *
 * With chroma held back, a quiet bar is a slate cell with the hue present but quiet and a busy
 * one carries the full colour. Same function, same quantised bands, same behaviour on a light
 * theme - the strip stops being its own little colour system.
 */
/* THE QUIET END IS A LIGHT TINT OF THE ROW'S OWN COLOUR.
 *
 * "The colours are too dark. They should be more to the white side - light red if it's less,
 * deeper red if it's more, but not the dark side red if it's less." Same for green.
 *
 * That is the reference's own recipe and it is NOT the near-white constant this file rejected
 * earlier: #f2f3f5 is a grey, so a quiet cell said nothing about which side it was on and a pane
 * of them was one white band. A TINT carries the hue all the way down - a quiet sell cell is pale
 * red, a quiet buy cell pale green, a quiet volume cell pale blue - so the row reads as one
 * instrument at every weight and magnitude is the only thing lightness encodes.
 *
 * The ramp still runs through rampColor(), so the bands, the stop and the chroma lag are the
 * product's, and the cells' ink still comes from inkFor() against the fill actually painted:
 * dark digits on the pale end, white on the deep one. */
const fpbsTint = (high) => (typeof high === 'string' && high[0] === '#'
  ? washed(high, 0.74)
  : lowColor({}));
/* THE RAMP IS ONE COLOUR AT TWO DEPTHS, AND THE INK IS ALWAYS WHITE.
 *
 * The tint version of this - pale red through to full red - obeyed "more to the white side" and
 * broke the next rule with it: a cell pale enough to be pastel can only carry DARK digits, and
 * "make the text white" is not a request the pale end can answer. Contrast decides it: white on
 * the base red is 3.5:1, on the base green 3.0, on the volume blue 6.3 - all of them readable -
 * and every step deeper only improves. White on a pastel is 1.9, which is not text.
 *
 * So the light end of a row is the colour ITSELF and the deep end is that colour taken down
 * nearly half. Less is light red, more is deep red, nothing is dark at the quiet end, and one ink
 * serves every cell in the strip - which is also what stops a row reading as two different rows
 * where the fills happen to cross a contrast threshold. */
const deepen = (hex, amt) => {
  if (typeof hex !== 'string' || hex[0] !== '#' || hex.length !== 7) return hex;
  const n = parseInt(hex.slice(1), 16);
  const d = (c) => Math.round(c * (1 - amt));
  return `rgb(${d((n >> 16) & 255)}, ${d((n >> 8) & 255)}, ${d(n & 255)})`;
};
/* Every figure on a heat cell, at every depth. */
const CELL_INK = '#ffffff';
const fpbsHeat = (t, high, steps, stopPct) => rampColor(
  Math.max(0, Math.min(1, t)),
  steps,
  stopPct,
  {
    colorHighPos: deepen(high, 0.6), colorHighNeg: deepen(high, 0.6),
    autoLowColor: false, colorLow: high,
  },
  1,
);
const mixHex = (a, b, t) => {
  if (a[0] !== '#' || b[0] !== '#') return b; // a non-hex palette entry: the high colour stands
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sa, sb) => Math.round(sa + (sb - sa) * t);
  const r = ch((pa >> 16) & 255, (pb >> 16) & 255);
  const g = ch((pa >> 8) & 255, (pb >> 8) & 255);
  const bl = ch(pa & 255, pb & 255);
  return `rgb(${r}, ${g}, ${bl})`;
};
const BARE_TEXT_ROWS = new Set(['Delta Max', 'Delta Min']);
const NO_HEAT_ROWS = new Set(['Time', 'POC']);

/** The value a ROW SLOT reads off a bar: its type, refined by its source. */
function rowGetter(row) {
  const t = row.type;
  if (t === 'Delta') {
    if (row.source === 'Max. delta') return (b) => b.deltaMax;
    if (row.source === 'Min. delta') return (b) => b.deltaMin;
    return (b) => b.delta;
  }
  return ROW_GETTERS[t] || null;
}

const ROW_GETTERS = {
  Volume: (b) => b.volume,
  Delta: (b) => b.delta,
  CVD: (b) => b.cvdClose,
  POC: (b) => b.poc,
  'High-Low': (b) => b.high - b.low,
  Time: (b) => b.timeStart,
  Trades: (b) => b.trades,
  /* The extremes of the bar's cumulative-delta PATH: how far the buyers got and how far the
     sellers got inside the bar, not just where it ended. A bar closing at delta +200 that touched
     -18k on the way tells a different story than one that never went negative. Undefined on
     archive days whose trade dumps are not in time order - the row shows a dash there rather than
     a number computed over shuffled trades. */
  'Delta Max': (b) => b.deltaMax,
  'Delta Min': (b) => b.deltaMin,
};
const SIGNED = new Set(['Delta', 'CVD', 'Delta Max', 'Delta Min']);

/* ---------------------------------------------------- the strip MOVES, and only the live bar does
 *
 * "So the numbers go up smooth and down smooth. So it's instant, fast, performative, you know,
 * that feeling."
 *
 * A statistics strip on a live tape rewrites its last cell several times a second, and a figure
 * that jumps from 87k to 140k to 96k between frames reads as a page refreshing rather than as an
 * instrument tracking. The DOM ladder solved exactly this with an exponential ease toward whatever
 * the data already said - no invented values, no lag you can act on, just the last ninety
 * milliseconds of travel drawn instead of skipped. Same constant here, so the two surfaces move
 * at one speed.
 *
 * ONLY THE FORMING BAR. Every bar behind it is finished and its number is not going to change;
 * easing those would smear the whole strip sideways on every pan, which is the opposite of fast.
 * The ease is dropped the moment the bar it belongs to is replaced by the next one - a new bar
 * starts at its own value rather than travelling up from the old bar's.
 *
 * And it is skipped wholesale for anyone whose system asks for less motion.
 */
const fpbsAnim = new Map();
let fpbsAnimLive = false;
let fpbsLastT = 0;
/* Sixty milliseconds, not ninety. The ladder's ninety is right for a column of sizes the eye
   tracks continuously; a statistics cell is READ, and a figure that takes half a second to settle
   after every print is a figure you are always waiting on. Sixty lands inside a couple of tape
   updates and still shows the travel. */
const FPBS_TAU = 60;
/* "The text is a bit too bold." It was 500 - a medium - on a strip whose cells are now pale, and
   a medium on a light ground is a heavier mark than the same weight on a dark one. Regular. The
   width budget and the print must always name the SAME weight, or a row measures at one weight
   and draws at another and the figures it promised would fit do not. */
const CELL_WEIGHT = 400;
/* WHERE A FIGURE SITS IN ITS CELL.
 *
 * "It's kinda not centered in them." It was not: the baseline was the row's middle plus a fixed
 * three pixels, a number that is only right for one font size. Rows size their own type - seven
 * pixels up to eleven, and a row carrying millions picks a different size from the row beside it
 * - so the same +3 dropped a small figure low in its cell and pushed a large one high, and two
 * neighbouring rows sat on visibly different lines.
 *
 * A cap-height seat instead: half the cap above the middle, which is what centring a figure means
 * when the glyphs are all digits and none of them descend. Snapped, like every other glyph in
 * this file - a baseline half a device pixel off is a blurred row of numbers. */
const cellBaseline = (y, rowH, px, dpr) => paneSnap(y + rowH / 2 + px * 0.355, dpr);
const FPBS_REDUCED = typeof matchMedia !== 'undefined'
  && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True while any figure is still travelling, so the caller knows to ask for another frame. */
export const fpbsMoving = () => fpbsAnimLive;

export function drawFpbs(ctx, pane, bars, geom, cfg) {
  const pdpr = paneDpr(geom);
  const { plotW, barX, barW } = geom;
  /* THE STRIP IS DRAWN ON THE DEVICE LATTICE, NOT THE CSS ONE.
   *
   * Every glyph in here was already snapped to whole device pixels; none of the GROUND was. On a
   * 1.25 or 1.5 scaled display - which is every Windows laptop - `Math.round(x) + 1` is a
   * fractional device coordinate, so each cell fill got a half-lit pixel down its left edge and
   * another down its right, and the widths of neighbouring cells disagreed by one as the rounding
   * fell either side. That is the whole texture of "not crisp": sharp numbers sitting on soft
   * rectangles that shimmer by a pixel every time the chart moves.
   *
   * `snapPx` puts an edge on a whole device pixel and `paneRule` gives a hairline that is ONE
   * device pixel rather than one CSS pixel, so the grid stays a hairline instead of thickening to
   * a grey band at 1.5. Cells take their edges from the SAME lattice their neighbours do - left
   * from this bar, right from the snapped next edge - so the column widths are stable under a pan
   * instead of breathing. */
  const snapPx = (val) => (pdpr > 0 ? Math.round(val * pdpr) / pdpr : Math.round(val));
  const onePx = pdpr > 0 ? 1 / pdpr : 1;
  /* A ZOOM IS A SWEEP OF BAR WIDTHS, AND EVERY THRESHOLD IN IT IS A JUMP YOU CAN SEE.
   *
   * "When I zoom in and out, it's kinda glitchy." Swept from one pixel a bar to forty, this strip
   * changed its picture in four steps: the per-pixel path handed over to the cell path at 2px
   * (ink 40% -> 88% in one wheel notch), tiling handed back to bar-width at 4px (93% -> 73%), and
   * the grid inset appeared at 14px (77% -> 66%). Every one of those is a rule that was right on
   * both sides of a line and wrong AT it.
   *
   * They are ramps now. A cell's body runs from the bar's own width, when there is a bar to see,
   * to the full pitch when there is not - crossfaded between three and eight pixels rather than
   * switched at four - and the gap that used to separate the cells is GONE, because a gap cannot
   * be ramped: it is snapped to the pixel grid, so it arrives one whole device pixel at a time
   * and takes eight per cent of the row's ink with it in one notch. The separation is a drawn
   * RULE instead, over the fills, whose alpha can fade in as the bars widen - which is the same
   * picture and is continuous. Sweeping the range now, nothing steps. */
  const pitch = bars.length > 1 ? Math.abs(barX(1) - barX(0)) : barW;
  const bodyU = Math.max(0, Math.min(1, (barW - 3) / 5));
  const bodyW = Math.max(barW, pitch + (barW - pitch) * bodyU);
  const top = paneRule(pane.y, pdpr);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = top.width;
  ctx.beginPath();
  ctx.moveTo(0, top.pos);
  ctx.lineTo(plotW, top.pos);
  ctx.stroke();

  /* Row SLOTS - the reference's record per row. Each carries its own type, source, colours,
     grading and text options; the strip is whatever is switched on, in the order built. */
  const slots = (cfg.rowSpec || []).filter((r) => r && r.on && rowGetter(r));
  const rows = slots.map((r) => r.type);
  if (!rows.length) return;
  const rowH = pane.h / rows.length;

  /* THE GRID.
   *
   * This strip was coloured rectangles with numbers floating on them, which is why it read as
   * cheap: a table is not its fills, it is its RULES. Every tool that prints a statistics strip -
   * the reference tool included - draws the cell boundaries, and that one hairline is the whole
   * difference between a data table and a stack of swatches.
   *
   * Drawn first, under the fills, at very low contrast: the grid should be felt rather than read.
   * The horizontal rules separate the statistics; the verticals separate the bars, and they are
   * skipped once bars are narrow enough that a rule per bar would be denser than the data. */
  ctx.strokeStyle = PALETTE.line;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = paneRule(pane.y, pdpr).width;
  ctx.beginPath();
  /* THE RULES END AT THE LAST BAR, not at the plot wall. Past it is the future, where the strip
     has nothing to say - the row hairlines used to run out across that empty right side (his
     report: horizontal lines into the space ahead of price). */
  const lastRight = bars.length ? Math.min(plotW, barX(bars.length - 1) + Math.max(barW, pitch) / 2) : plotW;
  for (let r = 1; r < rows.length; r++) {
    const gy = paneRule(pane.y + r * rowH, pdpr).pos;
    ctx.moveTo(0, gy);
    ctx.lineTo(lastRight, gy);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  /* Resolved once per frame - it reads the palette, which a theme change replaces wholesale. */
  const low = fpbsLow();
  /* The frame clock the ease runs on. Clamped, because a tab that was in the background comes
     back with a dt of several seconds and would snap every figure in one step - which is the
     right answer, but by an accident rather than by the rule. */
  const nowT = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const dtF = Math.max(1, Math.min(100, nowT - (fpbsLastT || nowT)));
  fpbsLastT = nowT;
  fpbsAnimLive = false;
  /* WHICH BAR IS ALIVE - the one the tape is still writing, not the one nearest the right edge.
   *
   * This was "the last bar in view", which is the same bar only while the chart is parked at the
   * live edge. Scroll back by half a screen and the forming bar sits in the middle of the strip:
   * it is still being rewritten ten times a second, and it was the one cell in the pane getting
   * no ease - it jumped, while a finished bar at the right edge held an easing slot it never
   * needed. The caller names the live bar; without one (a historical day, a harness) the old
   * right-edge rule stands. */
  const liveTs = cfg.liveTime != null ? cfg.liveTime
    : (bars.length ? bars[bars.length - 1].timeStart : null);
  const easeLive = (key, target) => {
    if (FPBS_REDUCED || target == null || !Number.isFinite(target)) return target;
    const prev = fpbsAnim.get(key);
    if (!prev || prev.ts !== liveTs) { fpbsAnim.set(key, { ts: liveTs, v: target }); return target; }
    const k = 1 - Math.exp(-dtF / FPBS_TAU);
    let v = prev.v + (target - prev.v) * k;
    /* ARRIVED IS WHEN THE PRINTED FIGURE HAS ARRIVED.
     *
     * An exponential ease never reaches its target, so the snap is what stops the strip asking
     * for frames forever - a spinning fan for motion nobody can see. The threshold everyone
     * reaches for is a fraction of the value, and it is the wrong one here: on a 900k cell a
     * thousandth is 900, which is four more tau of travel after the last digit stopped changing.
     *
     * The animation exists to make a PRINTED NUMBER move, so it is over when the printed number
     * stops moving. Comparing what would be drawn also guarantees the figure the cell finally
     * shows is exactly the figure the data holds, rather than a hair under it. */
    if (short(v) === short(target)) v = target;
    else fpbsAnimLive = true;
    fpbsAnim.set(key, { ts: liveTs, v });
    return v;
  };
  const gSteps = cfg.colorGradeSteps ?? 20;
  const gStop = (cfg.colorGradeStopPct ?? 90) / 100;
  const textPx = cfg.overrideTextSize && cfg.overrideTextSizePx ? cfg.overrideTextSizePx : CELL_FONT;

  /* The width gates, decided ONCE per frame instead of once per cell.
   *
   * This strip was the single most expensive thing on a zoomed-out chart: at fifteen hundred
   * visible bars it called measureText four and a half thousand times a frame - measuring a dash
   * against a quarter-pixel cell, discovering it does not fit, and asking again for the next
   * cell. Forty-eight milliseconds a frame of asking questions whose answer was knowable up
   * front. A dash is one glyph in one font: its width is a constant for the whole pass, and no
   * text of any kind fits under six pixels of bar. */
  /* CELL_FONT, not PANE_FONT: the numbers in this row are drawn at CELL_FONT, and PANE_FONT is
     larger - so a missing value printed a dash twenty per cent bigger than the digits beside it. */
  ctx.font = `${CELL_WEIGHT} ${textPx}px ${PALETTE.uiNum}`;
  const dashW = ctx.measureText('–').width;
  const anyTextFits = barW - 1 >= Math.max(1, cfg.minTextWidth ?? 5);

  /* THE STRIP SETS ITS OWN BASELINE. Nothing here set one, so the figures inherited whatever
     the last painter left - and a stray 'middle' from any earlier draw seated every figure
     low in its cell, which is the owner's "not centered in those boxes" on installs whose
     enabled panes draw in a different order. Alphabetic, once, before the first figure. */
  ctx.textBaseline = 'alphabetic';
  /* Probe hook: when a verification probe sets __fpbsOn, each frame records the per-row text
     decision (the zoom-out figures question has one answer and it lives here). */
  const fpbsDbg = globalThis.__fpbsOn ? [] : null;
  slots.forEach((row, ri) => {
    const name = row.type;
    const get = rowGetter(row);
    let vals = bars.map(get);
    /* Per-row grading, or the global override when that page says so. */
    const steps = cfg.overrideSteps ? gSteps : (row.steps ?? gSteps);
    const stop = ((row.stopPct ?? cfg.colorGradeStopPct ?? 90) / 100) || gStop;
    const showText = cfg.overrideShowText ? true : row.showText !== false;
    /* row.shortNumbers RULES AGAIN (21z.49). It was retired here in the "full numbers or none"
       ruling; the owner has now read full figures across the table and reversed it: "by default,
       don't show the full numbers, show short numbers." The dialog's Short numbers toggle - which
       never stopped existing - picks full again per row. One form per row either way: the ladder
       of stepping-down abbreviations stays dead. */
    const upCol = row.bgUp || (name === 'Volume' ? FPBS_VOL_HIGH : PALETTE.buy);
    const downCol = row.bgDown || PALETTE.sell;
    const inverse = !!row.inverse;
    const filterOn = !!row.filterOn && (row.filterUsd || 0) > 0;
    const passes = (v) => !filterOn || Math.abs(v) >= row.filterUsd;

    /* CVD is REBASED on the first bar in view.
     *
     * It is a running total from the beginning of the archive, so on BTCUSD it sits around
     * -36,053,806,765 and moves by a few hundred thousand a bar. Formatted for a strip that wide,
     * every one of two hundred and seventy bars read "-36.05B" - the same six characters, bar
     * after bar, while the number underneath was different every time. The variation was five
     * orders of magnitude below the digits being shown.
     *
     * Rebasing prints the change since the left edge, which is the only part of a cumulative
     * total that a per-bar strip can carry. The colour was always honest - it is signed against
     * zero - but the number was not, and a number that never changes reads as a broken feed. */
    if (name === 'CVD') {
      /* CVD type, per slot: Visible range rebases on the first bar in view (the old default
         behaviour), Session on the session's first bar, Full data prints the running total. */
      const ct = row.cvdType || 'Full data';
      if (ct === 'Visible range') {
        const base = vals.find((v) => v != null) ?? 0;
        vals = vals.map((v) => (v == null ? v : v - base));
      } else if (ct === 'Session') {
        const si = sessionStartIndex(bars, cfg.session);
        const base = (si > 0 && si < vals.length ? vals[si] : vals.find((v) => v != null)) ?? 0;
        vals = vals.map((v) => (v == null ? v : v - base));
      }
    }

    /* The LIVE cell travels; everything behind it is finished. Applied before the row's scale is
       taken, so the cell's heat and its figure move together rather than the colour jumping while
       the number counts. Time and the point of control are labels, not readings - a clock that
       eases into place is a broken clock. */
    if (vals.length && name !== 'Time' && name !== 'POC') {
      const li = cfg.liveTime != null
        ? bars.findIndex((b) => b && b.timeStart === liveTs)
        : vals.length - 1;
      if (li >= 0 && vals[li] != null) {
        vals = vals.slice();
        /* Keyed on the SLOT, not on the row type. The strip can carry the same type twice - the
           reference's own Max. delta and Min. delta are both Delta rows, and nothing stops two
           Volume rows with different grading - and a shared key made them ease toward each
           other's targets, one frame each: two cells that never land, jittering between two
           numbers for as long as the bar is open. */
        vals[li] = easeLive(`${ri}:${name}:${row.source || ''}`, vals[li]);
      }
    }
    const mx = Math.max(maxOf(vals.filter((v) => v != null), (v) => Math.abs(v - (name === 'Time' ? vals[0] : 0))), 1);
    /* WHAT COUNTS AS A FULL CELL - the busiest ORDINARY bar, not the busiest bar.
     *
     * The ramp was scaled to the maximum in view, so one 3M print set the top and three hundred
     * ordinary bars all landed in the first band together: zoomed out, the strip was three flat
     * pastel slabs with a couple of coloured pins in them. A scale a single outlier can flatten
     * is not a scale, it is a report about that outlier.
     *
     * The ninety-fifth percentile is the busiest bar that is not exceptional, so the ordinary ones
     * spread across the ramp and the exceptional ones sit at the top of it - clamped, and still
     * the loudest thing in the row because nothing else reaches full colour. The printed FIGURES
     * are untouched: this decides colour only, and a per-cent row still reads against the true
     * maximum, which is what "per cent of the largest" means. */
    const scaleMax = (() => {
      const abs = [];
      for (const v of vals) if (v != null) abs.push(Math.abs(v - (name === 'Time' ? vals[0] : 0)));
      if (abs.length < 8) return mx;
      abs.sort((a, b) => a - b);
      const p = abs[Math.min(abs.length - 1, Math.floor(abs.length * 0.95))];
      return p > 0 ? p : mx;
    })();
    /* CAN THIS ROW PRINT ITS FIGURES? Asked ONCE, of the widest value in it.
     *
     * "It's showing partial numbers when I zoom out - all of the rest are blank. Then when I zoom
     * in it shows full numbers." Both halves of that were the same mistake, made per cell: each
     * cell measured its own string, abbreviated it if it did not fit - 1,240,000 printed as "1M"
     * where its neighbour printed "1.24M" - and blanked itself if even that failed. So a row came
     * out as a scatter of full numbers, rounded numbers and holes, which is the exact texture of
     * something generated rather than drawn.
     *
     * A statistics row is a row. It prints its figures or it does not, and the answer comes from
     * the widest figure in it: if that one fits, every one of them does. Below that the row is a
     * heat strip, which is a state it already had and which reads as zoom rather than damage. */
    /* ONE FORM PER ROW (the 21e ruling, still), but the form is SHORT BY DEFAULT now (21z.49):
     * the rows used to step down through abbreviated forms as the zoom tightened - decimals near,
     * two significant figures further, one further still - and the same row changed what its
     * digits MEANT as it shrank, which read as a glitch. That ladder is not coming back. What the
     * owner has now ruled the other way is the SECOND half: the strip printed its true figures
     * (1,240,000) where the reference prints 1.24M, and "by default, don't show the full numbers,
     * show short numbers" is exactly that. short() for every magnitude row unless the row's own
     * Short numbers toggle asks for full; POC stays a price, Time stays a clock. The font still
     * steps down first; that was never the complaint. */
    const fmtTiers = name === 'Time'
      ? [(v) => hhmm(cfg.zone || 'UTC', v)]
      : name === 'POC'
        ? [(v) => full(v, 0)]
        : [
          (v) => (row.pct && mx ? `${Math.round((Math.abs(v) / mx) * 100)}%`
            : (row.shortNumbers === false ? full(v, 0) : short(v))),
        ];
    let rowPx = 0;
    let rowFmt = fmtTiers[0];
    const widestOf = (f) => {
      let out = '';
      for (const v of vals) {
        if (v == null) continue;
        const t = f(v);
        if (t && t.length > out.length) out = t;
      }
      return out;
    };
    if (showText && anyTextFits) {
      outer:
      for (let px = textPx; px >= 6; px--) {
        ctx.font = `${CELL_WEIGHT} ${px}px ${PALETTE.uiNum}`;
        /* The anti-fusion margin shrinks with the type: three pixels kept "35M" and "13M" apart
           at reading sizes, but at six and seven pixels it is the difference between the last
           figure fitting and the whole row going silent at a zoom that still has room. Cells
           tile edge to edge down here - one pixel of air is all the seam asks for. */
        const air = px <= 7 ? 1 : 3;
        for (const f of fmtTiers) {
          const w = widestOf(f);
          if (w && textW(ctx, w) <= barW - air) { rowPx = px; rowFmt = f; break outer; }
        }
      }
    }
    const rowPrints = rowPx > 0 && barW >= (cfg.minTextBarW ?? 14);
    /* THE WIDTH FLOOR (21e, owner: "it says like 1 0 1 ... either no short number when zoomed out
       and then just have colors ... when zoomed in one can see the full numbers"). The fit test
       above asks only whether the STRING fits, so a row of single-digit counts - net shorts on a
       quiet 15m bar - fitted at every zoom and printed a strip of bare 1s and 0s over cells the
       colour already describes. A cell wants to be a CELL before it wants a figure: below ~14px
       a bar is colour only, however short its numbers are. Zoom in and the figures arrive whole
       ("125k", "1.24M") - never a third abbreviated form, per the ruling above. */
    if (fpbsDbg) fpbsDbg.push({
      name, barW: Math.round(barW * 10) / 10, textPx, rowPx, rowPrints,
      showText, anyTextFits,
      t6: fmtTiers.map((f) => { const w = widestOf(f); return w ? Math.round(textW(ctx, w) * 10) / 10 : 0; }),
      s: fmtTiers.map((f) => widestOf(f)),
    });
    const y = pane.y + ri * rowH;
    const signed = SIGNED.has(name);

    /* Sub-pixel bars are drawn per PIXEL, not per bar. At fifteen hundred visible bars each cell
       is a quarter of a pixel wide: four bars overdraw every pixel, and the canvas pays for each
       - four and a half thousand rects and state changes for at most four hundred visible pixels.
       One pass per pixel keeps the extreme (largest magnitude wins the pixel, so a spike can
       never be averaged away by its quiet neighbours) at a quarter of the cost. */
    if (barW < 2) {
      let px = -1;
      let best = null;
      const flush = () => {
        if (px < 0 || best == null) return;
        const q2r = heatShape(Math.abs(best) / scaleMax);
        const q2 = steps > 1 ? Math.round(q2r * stop * (steps - 1)) / (steps - 1) : q2r;
        /* Nothing legible fits at this zoom, so the fill is the only signal there is: the same
           white-to-colour ramp the wide cells use, opaque, one pixel per column. */
        const high = signed ? (best >= 0 ? upCol : downCol) : upCol;
        ctx.fillStyle = fpbsHeat(inverse ? 1 - q2 : q2, high, steps, (row.stopPct ?? cfg.colorGradeStopPct ?? 90));
        /* One column, on the lattice: at 1.5 a one-CSS-pixel rect is a pixel and a half, so every
           other column came out half-lit and the strip read as noise rather than as data. */
        const cx = snapPx(px);
        ctx.fillRect(cx, snapPx(y + 1), Math.max(onePx, snapPx(px + Math.max(1, pitch)) - cx), snapPx(y + rowH - 1) - snapPx(y + 1));
      };
      for (let i = 0; i < bars.length; i++) {
        const v = vals[i];
        if (v == null || (cfg.hideZeros && !v)) continue;
        const x = Math.floor(barX(i));
        if (x < 0 || x >= plotW) continue;
        if (x !== px) { flush(); px = x; best = v; }
        else if (Math.abs(v) > Math.abs(best)) best = v;
      }
      flush();
      ctx.globalAlpha = 1;
    } else
    for (let i = 0; i < bars.length; i++) {
      const v = vals[i];
      if (v === undefined || v === null) {
        // no honest value for this bar; a dash is information, an empty cell is a rendering bug
        // the same room the numbers demand, so one row is set at one size with one margin
        if (dashW <= barW - 3) {
          ctx.font = `${CELL_WEIGHT} ${CELL_FONT}px ${PALETTE.uiNum}`;
          ctx.fillStyle = PALETTE.inkFaint;
          ctx.textAlign = 'center';
          ctx.fillText('–', paneSnap(barX(i), pdpr), cellBaseline(y, rowH, CELL_FONT, pdpr));
        }
        continue;
      }
      /* hideZeros already skipped the cell fill; the NUMBER is skipped with it. A row of "0"
         across a quiet stretch is the same noise the cluster grid had. */
      if (cfg.hideZeros && !v) continue;
      const pass = passes(v);
      if (!pass && row.filterHideCells) continue;
      const x = barX(i) - barW / 2;
      /* The strip stops where the bars stop. A bar in the live-edge padding has an x past the
         plot, and its cell was landing in the gutter on top of the row legend - which reads as a
         phantom extra column with different numbers in it. */
      if (x >= plotW) continue;
      const raw = heatShape(Math.abs(v) / scaleMax);
      const q = steps > 1 ? Math.round(raw * stop * (steps - 1)) / (steps - 1) : raw;
      /* The heat table, as the reference draws it: an OPAQUE cell running near-white to the
       * row's own colour - blue for the magnitudes, buy/sell for the signed rows - with the ink
       * flipped per cell. The extremes row prints as bare graded figures instead, and the
       * reference rows (Time, POC) carry no heat at all: they are labels, not readings.
       * Inset by a pixel on every side so the grid rule underneath survives the fill. */
      let cellFill = null;
      let textInk = PALETTE.inkDim;
      if (BARE_TEXT_ROWS.has(name)) {
        ctx.globalAlpha = 0.5 + 0.5 * q;
        textInk = v >= 0 ? PALETTE.buyHi : PALETTE.sellHi;
      } else if (NO_HEAT_ROWS.has(name)) {
        textInk = PALETTE.inkDim;
      } else {
        const high = signed ? (v >= 0 ? upCol : downCol) : upCol;
        cellFill = fpbsHeat(inverse ? 1 - q : q, high, steps, (row.stopPct ?? cfg.colorGradeStopPct ?? 90));
        textInk = CELL_INK;
      }
      /* The cluster filter, the reference's: a reading under the threshold can lose its ground,
         wear a border, or change its ink - each a separate switch on the row. */
      if (!pass && row.filterBg) cellFill = null;
      /* The cell's own rectangle, taken off the shared lattice: its right edge is the snapped
         start of the NEXT bar, so two neighbours can never overlap by a pixel or leave a seam,
         and the inset that lets the grid rule through is one device pixel rather than one CSS
         pixel - a hairline gap at every scale instead of a groove at 1.5. */
      /* HOW WIDE IS A CELL - the bar, until the bar is too thin to be one.
       *
       * The cell was always inset a pixel on each side so the grid rule could show through. That
       * rule stops being drawn under fourteen pixels a bar, and by the time a bar is three pixels
       * the inset has eaten two thirds of it: the strip came out as a comb of one-pixel pickets
       * with the ground between them, which is what a zoomed-out day looked like. Under four
       * pixels the cells TILE - each one runs to where its neighbour begins, so the row is a
       * continuous field, which is the same thing the sub-pixel path below does one column at a
       * time. Above it the cell keeps the bar's own width, so the strip lines up with the candles
       * it belongs to. */
      const cx0 = snapPx(x);
      const cx1 = snapPx(x + bodyW);
      const cy0 = snapPx(y + 1);
      const cy1 = snapPx(y + rowH - 1);
      const cw = Math.max(onePx, cx1 - cx0);
      const chh = Math.max(onePx, cy1 - cy0);
      if (cellFill) {
        /* QUIETER CELLS. Full-chroma fills across three rows read as three solid colour bands
           - "bulky and cheap", the owner's words - not as a heat table. 85% lets the pane
           ground darken the chroma a step without touching the ramp's shape, and the white
           figures on top keep their contrast. */
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = cellFill;
        ctx.fillRect(cx0, cy0, cw, chh);
        ctx.globalAlpha = 1;
      }
      if (!pass && row.filterBorder) {
        ctx.strokeStyle = signed ? (v >= 0 ? upCol : downCol) : upCol;
        const lw = Math.max(onePx, snapPx(row.filterBorderW || 1));
        ctx.lineWidth = lw;
        ctx.strokeRect(cx0 + lw / 2, cy0 + lw / 2, Math.max(onePx, cw - lw), Math.max(onePx, chh - lw));
      }
      if (!pass && row.filterHideText) continue;
      if (!showText) continue;
      if (row.overrideTextColor && row.textColor) textInk = row.textColor;
      if (!pass && row.filterText) textInk = signed ? (v >= 0 ? upCol : downCol) : upCol;

      /* MEASURE the number rather than guessing at a bar width.
       *
       * This was `barW >= 40`, a constant chosen for a desktop and a five-character value. It is
       * wrong in both directions: at 38px a bar it hides "1.2M", which fits with room to spare,
       * and at 42px it happily prints a nine-digit point of control that runs into its
       * neighbours. On a phone, where a bar is twenty-something pixels, it hid EVERYTHING - and
       * the numbers are the entire reason this strip exists rather than a sparkline.
       *
       * Asking the canvas how wide the text actually is costs one measureText per cell and gets
       * the answer right at every zoom, for every row, in every font. */
      /* One pixel of margin, not three. The cell is drawn barW-1 wide with a half-pixel inset, so
         it already has a gap from its neighbour - spending two more pixels on air was the
         difference between "1.2M" appearing on a phone bar and not appearing at all. */
      if (!rowPrints) continue;
      ctx.font = `${CELL_WEIGHT} ${rowPx}px ${PALETTE.uiNum}`;
      const txt = rowFmt(v);
      /* NO ABBREVIATING HERE. The row decided above whether its figures fit, from the widest one
       * it holds - so this cell's string fits by construction, and there is nothing to fall back
       * to. The fallback that used to live here is what printed "1M" beside "1.24M": two cells,
       * two different roundings of numbers a hundred apart, in a row whose job is to let you
       * compare them. */
      const show = txt;
      {
        /* The figure wears whatever the cell decided above: contrast ink on a heat fill, the
           graded side colour on a bare row, quiet ink on a reference row. */
        ctx.fillStyle = textInk;
        const al = cfg.textAlign || 'Center';
        ctx.textAlign = al === 'Left' ? 'left' : al === 'Right' ? 'right' : 'center';
        const tx = al === 'Left' ? x + 3 : al === 'Right' ? x + barW - 3 : (cx0 + cx1) / 2;
        ctx.fillText(show, paneSnap(tx, pdpr), cellBaseline(y, rowH, rowPx, pdpr));
      }
      ctx.globalAlpha = 1;
    }

  });
  if (fpbsDbg) globalThis.__fpbsDbg = fpbsDbg;

  /* THE BAR RULES, DRAWN OVER THE CELLS.
   *
   * Under them they were invisible - an opaque fill covers a hairline - which is why the cells
   * had to be inset to let it through, and that inset is what made the zoom step. Over the fills
   * the rule needs no room at all, so it can fade in with the bars instead of arriving whole:
   * nothing at ten pixels, full at sixteen, by which point a column IS wide enough to want an
   * edge. Same picture as the inset gave, continuous this time. */
  {
    const ruleFade = Math.max(0, Math.min(1, (barW - 10) / 6));
    if (ruleFade > 0.02) {
      const vr = paneRule(0, pdpr);
      ctx.strokeStyle = PALETTE.line;
      ctx.globalAlpha = 0.55 * ruleFade;
      ctx.lineWidth = vr.width;
      ctx.beginPath();
      for (let i = 0; i < bars.length; i++) {
        const gx = paneRule(barX(i) - barW / 2, pdpr).pos;
        if (gx < 0 || gx > plotW) continue;
        ctx.moveTo(gx, pane.y + 1);
        ctx.lineTo(gx, pane.y + pane.h);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /* The row names live IN THE GUTTER COLUMN, exactly where CVD and OI print their values:
     same x, same size, same ink - one straight stack down the right side, which is what makes
     the whole edge read as one instrument. The X above the first name closes the strip. */
  if (cfg.showLabel !== false) {
    const names = slots.map((r) => (r.type === 'Delta' && r.source === 'Max. delta' ? 'Max. delta'
      : r.type === 'Delta' && r.source === 'Min. delta' ? 'Min. delta' : r.type));
    ctx.font = `500 ${crispFont(PANE_FONT, pdpr)}px ${PALETTE.ui}`;
    let wMax = 0;
    for (const n of names) wMax = Math.max(wMax, textW(ctx, n));
    /* On a phone the gutter column starts past the plot and the panel ran off the glass -
       the close X and "Volume" clipped mid-word at the screen edge. Clamped to the wall. */
    const lx = cfg.legendLeft ? 6
      : Math.min(gutterXOf(geom, plotW), (geom.fullW ?? plotW) - wMax - 38);
    if (cfg.showLabelBg !== false) {
      ctx.fillStyle = PALETTE.panel;
      const ly0 = snapPx(pane.y + 1);
      ctx.fillRect(snapPx(lx - 5), ly0, snapPx(Math.ceil(wMax) + 32), snapPx(pane.y + pane.h - 1) - ly0);
    }
    ctx.font = `500 ${crispFont(PANE_FONT, pdpr)}px ${PALETTE.ui}`;
    ctx.textAlign = 'left';
    // the X, seated on the first line ahead of the first name
    const xx = lx + 3;
    const xy = pane.y + rowH / 2;
    ctx.strokeStyle = PALETTE.inkFaint;
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(xx - 3, xy - 3);
    ctx.lineTo(xx + 3, xy + 3);
    ctx.moveTo(xx + 3, xy - 3);
    ctx.lineTo(xx - 3, xy + 3);
    ctx.stroke();
    ctx.lineCap = 'butt';
    if (geom && typeof geom.paneHit === 'function') {
      geom.paneHit({ type: 'close', id: 'fpbs', x: lx - 3, y: pane.y + 2, w: 15, h: Math.min(18, rowH) });
    }
    ctx.fillStyle = PALETTE.inkFaint;
    names.forEach((n, ri) => {
      /* ONE x FOR EVERY NAME. The first name used to sit twelve pixels right of the rest to
         clear the X - "Volume" proud of its column while Delta and CVD hugged the wall, which
         read as a rendering glitch (his report, verbatim). The indent is now the column's own,
         all rows on it; the X lives in the margin the indent buys, on the first line. */
      ctx.fillText(n, paneSnap(lx + 12, pdpr), paneSnap(pane.y + ri * rowH + rowH / 2 + 3, pdpr));
    });
  }

  /* Canvas text state is GLOBAL. This left textAlign on 'right' whenever the legend is on the
     left, and the next thing to draw without setting its own - the UTC day label - inherited it
     and printed backwards from its anchor. Every other renderer in this file resets; this one
     returned dangling. */
  ctx.textAlign = 'left';
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/* A FIGURE AT n SIGNIFICANT FIGURES - the rungs the zoom tiers step down through before a row
 * gives up its numbers (see drawFpbs). This does NOT go through short(), because short() prints
 * every million as "x.xxM" - five glyphs no matter how few you asked for - so a "simplified"
 * figure was the same width as the full one and the tiers never shortened M-range rows. Here the
 * mantissa is built at the precision asked for: one significant figure prints "1M", not "1.00M".
 * At the last rung the sign goes too: "-196k" simplified is "-200k", which is no shorter, and the
 * cell's colour has been carrying the direction all along - what distance needs is fewer GLYPHS,
 * not the same number wearing less precision. */
const sigShort = (v, sig) => {
  if (v == null || !Number.isFinite(v)) return '';
  if (v === 0) return '0';
  const a = sig === 1 ? Math.abs(v) : v;
  const m = Math.abs(a);
  const mag = Math.pow(10, Math.floor(Math.log10(m)) - (sig - 1));
  const r = Math.round(m / mag) * mag;
  const sign = a < 0 ? '-' : '';
  const mant = (div, dp) => (r / div).toFixed(dp).replace(/\.0$/, '');
  if (r >= 1e9) return sign + mant(1e9, 0) + 'B';
  if (r >= 1e6) return sign + mant(1e6, sig - 1) + 'M';
  if (r >= 1e3) return sign + Math.round(r / 1e3) + 'k';
  return sign + Math.round(r);
};
/* HOW A SHARE OF THE SCALE BECOMES A DEPTH.
 *
 * Straight through, it does not: volume per bar is a skewed distribution, so scaling a row by any
 * sensible maximum leaves most of its cells in the first two bands and the row comes out as one
 * flat colour with a few dark cells in it. The eye reads depth, not arithmetic - the same reason
 * every heatmap in this product bends its scale - so the share is raised to a power under one,
 * which lifts the ordinary bars into the middle of the ramp and leaves the top for the ones that
 * earn it. */
const heatShape = (raw) => Math.pow(clamp01(raw), 0.45);

/* ------------------------------------------------------- big trades pane */

/* Bucket the big prints into the bars they landed in.
 *
 * Trades carry a timestamp, bars carry a start - so a print belongs to the last bar that started
 * at or before it. Walking both in order is O(n+m) rather than a lookup per trade, which matters
 * because a busy day is tens of thousands of prints against a few hundred bars. */
function bucketBigTrades(bars, trades, minUsd) {
  const buy = new Array(bars.length).fill(0);
  const sell = new Array(bars.length).fill(0);
  const hi = new Array(bars.length).fill(NaN);
  const lo = new Array(bars.length).fill(NaN);
  if (!bars.length || !trades || !trades.length) return { buy, sell, hi, lo };

  const sorted = [...trades].sort((a, b) => a.t - b.t);
  let i = 0;
  for (const t of sorted) {
    if (!t || !Number.isFinite(t.t) || (t.usd || 0) < minUsd) continue;
    while (i < bars.length - 1 && bars[i + 1].timeStart <= t.t) i++;
    if (t.t < bars[i].timeStart) continue; // before the window entirely
    if (t.side === 'buy') buy[i] += t.usd;
    else sell[i] += t.usd;
    if (Number.isFinite(t.p)) {
      hi[i] = Number.isFinite(hi[i]) ? Math.max(hi[i], t.p) : t.p;
      lo[i] = Number.isFinite(lo[i]) ? Math.min(lo[i], t.p) : t.p;
    }
  }
  return { buy, sell, hi, lo };
}

/**
 * The big trades pane: notional per bar as a histogram, a running total, or the price span the
 * big prints covered. `trades` is the already-merged list for the chosen source.
 */
export function drawBigPane(ctx, pane, bars, geom, cfg, trades) {
  const pdpr = paneDpr(geom);
  const { plotW, barX, barW } = geom;
  /* The source belongs in the header. It was passed and never used, and it is the first thing
     anyone asks of this pane: a bar built from limit fills and a bar built from market sweeps are
     different measurements, and nothing else on screen says which one is being shown. */
  const headerEnd = paneFrame(ctx, pane, geom,
    `Big Trades - ${cfg.mode}, ${String(cfg.source || 'Both').toLowerCase()}`, cfg.scope);

  const { buy, sell, hi, lo } = bucketBigTrades(bars, trades, cfg.minUsd);
  const any = buy.some(Boolean) || sell.some(Boolean);
  if (!any) {
    /* "No big trades" and "the archive for this day is not published yet" are different facts and
     * only one of them is about the market. The trade archive lags about a day, so on today the
     * honest answer is that nothing has been written, not that nothing large traded. */
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `${PANE_FONT}px ${PALETTE.mono}`;
    ctx.textAlign = 'left';
    ctx.fillText(cfg.error ? `big trades unavailable - ${cfg.error}`
      : cfg.loading ? 'reading the trade archive...'
        : `nothing above ${short(cfg.minUsd)} in this window`, headerEnd, pane.y + 12);
    return;
  }

  const inner = { y: pane.y + 16, h: Math.max(10, pane.h - 20) };
  const buyCol = cfg.buyColor || PALETTE.buyHi;
  const sellCol = cfg.sellColor || PALETTE.sellHi;

  if (cfg.mode === 'Range') {
    /* The price span the big prints covered inside each bar. Where they landed is a different
       question from how much they were, and a range answers it without a second pane. */
    const vals = [...hi, ...lo].filter(Number.isFinite);
    if (!vals.length) return;
    const top = Math.max(...vals);
    const bot = Math.min(...vals);
    const span = top - bot || 1;
    const y = (p) => inner.y + inner.h - ((p - bot) / span) * inner.h;
    for (let i = 0; i < bars.length; i++) {
      if (!Number.isFinite(hi[i])) continue;
      const w = Math.max(1, barW * 0.5);
      ctx.fillStyle = buy[i] >= sell[i] ? buyCol : sellCol;
      ctx.globalAlpha = 0.8;
      const gx0 = paneSnap(barX(i) - w / 2, pdpr);
      const gy0 = paneSnap(y(hi[i]), pdpr);
      ctx.fillRect(gx0, gy0, Math.max(pdpr > 0 ? 1 / pdpr : 1, paneSnap(barX(i) + w / 2, pdpr) - gx0),
        Math.max(pdpr > 0 ? 1 / pdpr : 1, paneSnap(y(lo[i]), pdpr) - gy0));
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `${PANE_FONT}px ${PALETTE.mono}`;
    ctx.fillText(short(top), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + 9, pdpr));
    ctx.fillText(short(bot), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + inner.h - 1, pdpr));
    gutterRungs(ctx, gutterXOf(geom, plotW), inner, bot, top, y, short, pdpr);
    return;
  }

  if (cfg.mode === 'Cumulative') {
    /* A running total: the slope is the direction big money is leaning, which the per-bar bars
       cannot show because each one starts again from zero.
     *
     * AND IT STARTS WHERE `scope` SAYS. That control's own help text is "what a cumulative total
     * accumulates over", it was printed in this pane's header, and it was applied to nothing:
     * the total always began at the left edge of the screen whichever of the three was chosen.
     * A dead control that names itself in the header is worse than an absent one, because the
     * header is the evidence someone reads to conclude it worked. Same rule as the net-side
     * panes, which is where a reader would go to check the two agree. */
    const startAt = cfg.scope === 'Full data' ? 0
      : cfg.scope === 'Session' ? sessionStartIndex(bars, cfg.session)
        : 0; // 'Visible range' - these bars ARE the visible range
    const net = [];
    let run = 0;
    for (let i = 0; i < bars.length; i++) {
      if (i >= startAt) run += buy[i] - sell[i];
      net.push(run);
    }
    const top = Math.max(...net, 0);
    const bot = Math.min(...net, 0);
    const span = top - bot || 1;
    const y = (v) => inner.y + inner.h - ((v - bot) / span) * inner.h;
    ctx.strokeStyle = net[net.length - 1] >= 0 ? buyCol : sellCol;
    ctx.lineWidth = cfg.lineWidth || 2;
    ctx.beginPath();
    net.forEach((v, i) => (i ? ctx.lineTo(barX(i), y(v)) : ctx.moveTo(barX(i), y(v))));
    ctx.stroke();
    // the zero line, so the sign is readable without reading the axis
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(y(0)) + 0.5);
    ctx.lineTo(plotW, Math.round(y(0)) + 0.5);
    ctx.stroke();
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `${PANE_FONT}px ${PALETTE.mono}`;
    ctx.fillText(short(top), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + 9, pdpr));
    ctx.fillText(short(bot), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + inner.h - 1, pdpr));
    gutterRungs(ctx, gutterXOf(geom, plotW), inner, bot, top, y, short, pdpr);
    return;
  }

  /* Histogram. Split puts buys above the centre and sells below, which is the only arrangement
     that lets a bar be read as PRESSURE rather than as a total. */
  /* Loops, not spreads: these arrays are one entry per VISIBLE BAR, and a spread puts every entry
     on the call stack. Fine at 26 bars, a RangeError at a few hundred thousand - the same failure
     that took the whole canvas down when auto markers grouped a year of one-minute bars. */
  const peak = cfg.splitSides
    ? Math.max(maxOf(buy), maxOf(sell), 1)
    : Math.max(maxOf(buy, (b, i) => b + sell[i]), 1);
  const mid = cfg.splitSides ? inner.y + inner.h / 2 : inner.y + inner.h;
  const scale = cfg.splitSides ? inner.h / 2 / peak : inner.h / peak;
  const w = Math.max(1, barW * 0.62);
  const bpOne = pdpr > 0 ? 1 / pdpr : 1;

  for (let i = 0; i < bars.length; i++) {
    const x = barX(i) - w / 2;
    const bpx = paneSnap(x, pdpr);
    const bpw = Math.max(bpOne, paneSnap(x + w, pdpr) - bpx);
    if (cfg.splitSides) {
      if (buy[i]) {
        ctx.fillStyle = buyCol;
        /* Both ends, so a stacked pair meets on one exact boundary instead of overlapping by a
           fraction and drawing a brighter seam where buy meets sell. */
        const yb0 = paneSnap(mid - buy[i] * scale, pdpr);
        ctx.fillRect(bpx, yb0, bpw, Math.max(bpOne, paneSnap(mid, pdpr) - yb0));
      }
      if (sell[i]) {
        ctx.fillStyle = sellCol;
        const ys0 = paneSnap(mid, pdpr);
        ctx.fillRect(bpx, ys0, bpw, Math.max(bpOne, paneSnap(mid + sell[i] * scale, pdpr) - ys0));
      }
    } else {
      const total = buy[i] + sell[i];
      if (!total) continue;
      ctx.fillStyle = buy[i] >= sell[i] ? buyCol : sellCol;
      const yt0 = paneSnap(mid - total * scale, pdpr);
      ctx.fillRect(bpx, yt0, bpw, Math.max(bpOne, paneSnap(mid, pdpr) - yt0));
    }
  }

  if (cfg.splitSides) {
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(mid) + 0.5);
    ctx.lineTo(plotW, Math.round(mid) + 0.5);
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.font = `${PANE_FONT}px ${PALETTE.mono}`;
  ctx.fillText(short(peak), paneSnap(gutterXOf(geom, plotW), pdpr), paneSnap(inner.y + 9, pdpr));
}
