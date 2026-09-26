/* _chk20x: the automarker dash follows the candle (20x), with the 21i SMOOTH PEEL in history:
 * the dash's left end slides right 1:1 with the candle's sunken depth (plates riding it, full
 * ink - no fade), reaching zero length exactly as its end touches the frame.
 *   live     (lastX = plotW)   -> dash starts at its column (0.55 * plotW), stops a 12px
 *                               stand-off short of the newest candle (21z.26)
 *   future   (lastX < column)  -> dash's left tip rides the candle
 *   history  (lastX > plotW)   -> dash peeling: shorter than live, still reaching the frame
 *   deep     (candle far past) -> dash fully retracted at the frame
 */
import { periodLevels } from '../web/lib/levels.js';
import { drawMarkers, buildMarkerConfig } from '../web/lib/markers.js';
import { defaults, v } from '../web/lib/settings.js';

const bars = [];
let t = Date.UTC(2026, 5, 1);
let px = 64000;
for (let i = 0; i < 900; i++) {
  px += Math.sin(i / 11) * 40;
  const cells = [];
  for (let k = -4; k <= 4; k++) cells.push({ price: Math.round((px + k * 10) / 10) * 10, bidVol: 100 + k * 3, askVol: 120 - k * 2, trades: 5 });
  cells.sort((a, b) => b.price - a.price);
  bars.push({ timeStart: t, open: px, close: px + 3, high: cells[0].price + 10, low: cells[8].price, delta: 5, cells });
  t += 3_600_000;
}
function recorder() {
  const out = { lines: [] };
  let dashed = false;
  let path = [];
  let pen = null;
  const ctx = {
    measureText: (s) => ({ width: String(s).length * 7, actualBoundingBoxAscent: 7 }),
    setLineDash(d) { dashed = !!(d && d.length); },
    beginPath() { path = []; pen = null; },
    moveTo(x, y) { pen = [x, y]; },
    lineTo(x, y) { if (pen) path.push([pen[0], pen[1], x, y]); pen = [x, y]; },
    arcTo() {}, closePath() {}, rect() {}, fillRect() {},
    stroke() {
      for (const [x1, y1, x2, y2] of path) {
        if (Math.abs(y1 - y2) < 0.01) out.lines.push({ y: y1, x0: Math.min(x1, x2), x1: Math.max(x1, x2), dashed });
      }
      path = [];
    },
    fill() {}, fillText() {},
  };
  for (const k of ['fillStyle', 'strokeStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline', 'globalAlpha']) ctx[k] = '';
  return { ctx, out };
}
const S = defaults();
const cfg = (p) => v(S, p);
const GROUPS = ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth'];
const LEVELS = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
for (const g of GROUPS) {
  S[g].fields.enable.value = true;
  S[g].fields.labels.value = true;
  S[g].fields.lines.value = true;
  S[g].fields.dashed.value = true;
  for (const l of LEVELS) S[g].fields[l].value = true;
}
const mcfg = buildMarkerConfig(cfg, 10, 'monospace');
mcfg.rounded = false;
const levels = periodLevels(bars, { valueAreaPct: 0.68, tickSize: 10, rawPoc: mcfg.rawPoc });
const H = 700;
const W = 1200;
const run = (lastX) => {
  const { ctx, out } = recorder();
  drawMarkers(ctx, levels, { yOf: (p) => H / 2 - ((p - 64000) / 60000) * H, barsW: W, plotW: W, clipTop: 0, clipBottom: H, dpr: 1.5, reserved: [], lastX }, mcfg);
  const dashes = out.lines.filter((l) => l.dashed && l.x1 - l.x0 > 4);
  const min0 = Math.min(...dashes.map((l) => l.x0));
  const max1 = Math.max(...dashes.map((l) => l.x1));
  return { count: dashes.length, min0: Math.round(min0), max1: Math.round(max1) };
};
const live = run(W);
const future = run(W * 0.3);
const hist = run(W * 1.15);
const deep = run(W * 3);
console.log('live   :', JSON.stringify(live));
console.log('future :', JSON.stringify(future));
console.log('history:', JSON.stringify(hist));
console.log('deep   :', JSON.stringify(deep));
/* 21z.26: the live dash no longer reaches the frame - it stops a 12px stand-off short of the
 * newest candle (snap may cost a pixel), and the future/history states are untouched. */
const okLive = live.count > 0 && live.min0 > 640 && live.min0 < 800 && Math.abs(live.max1 - (W - 12)) <= 2;
/* the tip carries a name plate, so the first visible dash segment starts one plate past the tip */
const okFuture = future.count > 0 && future.min0 <= W * 0.3 + 100 && future.min0 < live.min0 - 100 && future.max1 >= W - 2;
/* peeling: the dash is shorter than at live (its left end slid right with the sunken candle)
 * but still reaches the frame. The peel is 1:1 with the overshoot: 0.4 screens sunk on a dash
 * homed at 0.55 puts the tip near 0.95 of the plot. */
const okHist = hist.count > 0 && hist.min0 > live.min0 + 100 && hist.min0 < W - 4 && hist.max1 >= W - 2;
/* fully peeled: enough sunken candle that the dash has nothing left at the frame */
const okFold = deep.count === 0;
console.log(okLive ? 'ok  live dash at the column' : 'FAIL live dash');
console.log(okFuture ? 'ok  future: tip rides the candle, dash stretches to the axis' : 'FAIL future stretch');
console.log(okHist ? 'ok  history: dash peeling, shorter than live, still at the frame' : 'FAIL history peel');
console.log(okFold ? 'ok  deep history: dash fully retracted at the frame' : 'FAIL deep retraction');
console.log(okLive && okFuture && okHist && okFold ? 'CHK20X PASS' : 'CHK20X FAIL');
