/* _chk20x: the automarker dash follows the candle (20x), with the 21z.57 FOLD in history:
 * the dash folds flat at the frame the moment the candle sinks past it - no line, plates
 * docked at the frame (the pre-20o behaviour he lived with for a year; the 21z.50 hold-still
 * floated mid-chart, the 20x peel glided - both his words, both gone).
 *   live     (lastX = plotW)   -> dash starts at its column (0.55 * plotW), visible
 *   future   (lastX < column)  -> dash's left tip rides the candle
 *   history  (lastX > plotW)   -> dash FOLDED: no line anywhere in the plot
 *   deep     (candle far past) -> still folded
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
    fill() {},
    fillText(t, x, y) { (out.texts ??= []).push([String(t), x, y]); },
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
const run = (lastX, bw, useCfg) => {
  const { ctx, out } = recorder();
  drawMarkers(ctx, levels, { yOf: (p) => H / 2 - ((p - 64000) / 60000) * H, barsW: W, plotW: W, clipTop: 0, clipBottom: H, dpr: 1.5, reserved: [], lastX, bw }, useCfg || mcfg);
  const dashes = out.lines.filter((l) => l.dashed && l.x1 - l.x0 > 4);
  const min0 = Math.min(...dashes.map((l) => l.x0));
  const max1 = Math.max(...dashes.map((l) => l.x1));
  return { count: dashes.length, min0: Math.round(min0), max1: Math.round(max1) };
};
const live = run(W);
const future = run(W * 0.3);
const hist = run(W * 1.15);
const deep = run(W * 3);
/* 21z.64: the camera can sit a billionth of a bar past the live edge and STAY there - a drag
   released a hair short of home leaves float residue, and it reads as live on any screen. */
const residue = run(W + 0.000001);
/* 21z.76b: the fold threshold is TWO PIXELS - the touch moment. One pixel inside the frame the
   markers hold; five out they are folded. The half-bar cut put the pop mid-pan (his "twitch,
   slight jump... when my right side of the screen touches the last candle"). */
const touchIn = run(W + 1, 40);
const touchPast = run(W + 5, 40);
console.log('live   :', JSON.stringify(live));
console.log('future :', JSON.stringify(future));
console.log('history:', JSON.stringify(hist));
console.log('deep   :', JSON.stringify(deep));
console.log('residue:', JSON.stringify(residue));
console.log('touchIn:', JSON.stringify(touchIn), ' touchPast:', JSON.stringify(touchPast));
const okLive = live.count > 0 && live.min0 > 500 && live.min0 < 700 && live.max1 >= W - 2;
/* 21z.70: the column RIDES THE LAST CANDLE - x0 = lastX - 0.55*plotW - so the live band moved
   from the screen column (0.55W) to one span left of the candle (0.45W). */
/* the tip carries a name plate, so the first visible dash segment starts one plate past the tip */
const okFuture = future.count > 0 && future.min0 <= W * 0.3 + 100 && future.min0 < live.min0 - 100 && future.max1 >= W - 2;
/* folded: the candle has sunk past the frame, so the dash is GONE - no line pinned to the
 * screen floating mid-chart over history the level says nothing about (21z.57). */
const okHist = hist.count === 0;
/* still folded deeper in - the fold is a state, not a transition that wears out */
const okFold = deep.count === 0;
/* AND THE PLATES DOCK: in the headless history state every marker name must sit flush at the
 * frame (the fold clamps labelBox there). A plate left at the column while its line is gone
 * is the old float wearing a new hat. */
const deepState = (() => { const { ctx, out } = recorder(); drawMarkers(ctx, levels, { yOf: (p) => H / 2 - ((p - 64000) / 60000) * H, barsW: W, plotW: W, clipTop: 0, clipBottom: H, dpr: 1.5, reserved: [], lastX: W * 1.15 }, mcfg); return out; })();
const names = (deepState.texts ?? []).filter(([t]) => /^(dHigh|dLow|dOpen|dVAH|dVAL|dPOC)/.test(t));
const okPlates = names.length > 0 && names.every(([, x]) => x >= W - 220);
console.log('history plates:', names.map(([t, x]) => `${t}@${Math.round(x)}`).join('  ') || '(none)');
/* 21z.64b: IN THE FUTURE ZONE THE PLATE RIDES THE CANDLE, right side of it - min(lastX, frameX) -
   not the dash's left tip (which 21z.70 carries a column-span to the LEFT of the candle). At
   lastX = 0.3W every name plate must sit AT the candle, on its right. The ride only applies to
   'Last candle' plates - the owner's setting (the 21y migration) though not the shipped default -
   so this one runs on a tip-sided config. */
const mcfgTip = { ...mcfg, labelSide: 'Last candle' };
const futState = (() => { const { ctx, out } = recorder(); drawMarkers(ctx, levels, { yOf: (p) => H / 2 - ((p - 64000) / 60000) * H, barsW: W, plotW: W, clipTop: 0, clipBottom: H, dpr: 1.5, reserved: [], lastX: W * 0.3 }, mcfgTip); return out; })();
const futNames = (futState.texts ?? []).filter(([t]) => /^(dHigh|dLow|dOpen|dVAH|dVAL|dPOC)/.test(t));
const okRide = futNames.length > 0 && futNames.every(([, x]) => Math.abs(x - W * 0.3) < 60);
console.log('future plates:', futNames.map(([t, x]) => `${t}@${Math.round(x)}`).join('  ') || '(none)');
console.log(okLive ? 'ok  live dash at the column' : 'FAIL live dash');
console.log(okFuture ? 'ok  future: tip rides the candle, dash stretches to the axis' : 'FAIL future stretch');
console.log(okHist ? 'ok  history: dash folded flat at the frame, nothing floating' : 'FAIL history fold');
console.log(okFold ? 'ok  deep history: still folded' : 'FAIL deep fold');
console.log(okPlates ? 'ok  history: every marker plate docks at the frame' : 'FAIL history plates float');
/* THE RESIDUE STAYS LIVE (21z.64): sub-pixel overshoot - no bar width sent, one-pixel floor -
   draws the live picture, not the docked one. The threshold-zero fold docked the markers on a
   chart nobody could tell from live. */
const okResidue = residue.count > 0 && residue.min0 > 500 && residue.min0 < 700 && residue.max1 >= W - 2;
/* THE TOUCH MOMENT: one pixel of overshoot still draws live; five pixels are folded. */
const okTouch = touchIn.count > 0 && touchPast.count === 0;
console.log(okResidue ? 'ok  residue: sub-pixel overshoot draws live' : 'FAIL residue folds at the live edge');
console.log(okTouch ? 'ok  fold threshold: holds at the touch, folds past it' : 'FAIL fold threshold');
console.log(okRide ? 'ok  future: plates ride the candle, right side of it' : 'FAIL future plates off the candle');
/* 21z.76f: THE RAY RUNS THE OTHER WAY - a tip-labelled level's line STARTS at its plate (at
   the candle) and runs rightward to the axis; nothing draws behind the tape. At lastX = 0.3W
   the dashes must begin at the candle and reach the axis; at live (harness plotW == frameX)
   the ray has no room and draws nothing. Left-end labels keep the run from the column, which
   okFuture still asserts. */
const tipFut = run(W * 0.3, null, mcfgTip);
const tipLive = run(W, null, mcfgTip);
/* 21z.76g: the tip ray FADES over the first 24px of history pan instead of popping at the
   touch - the fade needs future margin to be visible, so these two run with plotW past the
   frame: at 12px of overshoot the ray is drawn (half ink), at 30px the fold has cut it. */
const runM = (lastX) => {
  const { ctx, out } = recorder();
  drawMarkers(ctx, levels, { yOf: (p) => H / 2 - ((p - 64000) / 60000) * H, barsW: W, plotW: W + 200, clipTop: 0, clipBottom: H, dpr: 1.5, reserved: [], lastX, bw: 40 }, mcfgTip);
  const dashes = out.lines.filter((l) => l.dashed && l.x1 - l.x0 > 4);
  const min0 = Math.min(...dashes.map((l) => l.x0));
  const max1 = Math.max(...dashes.map((l) => l.x1));
  return { count: dashes.length, min0: Math.round(min0), max1: Math.round(max1) };
};
const tipFade = runM(W + 12);
const tipFolded = runM(W + 30);
console.log('tipFut :', JSON.stringify(tipFut), ' tipLive:', JSON.stringify(tipLive));
console.log('tipFade:', JSON.stringify(tipFade), ' tipFolded:', JSON.stringify(tipFolded));
const okRay = tipFut.count > 0 && tipFut.min0 >= W * 0.3 && tipFut.max1 >= W - 2 && tipLive.count === 0
  && tipFade.count > 0 && tipFade.min0 >= W && tipFolded.count === 0;
console.log(okRay ? 'ok  ray runs the other way: tip dashes start at the candle, reach the axis, fade at the touch' : 'FAIL tip ray direction or fade');
console.log(okLive && okFuture && okHist && okFold && okPlates && okResidue && okTouch && okRide && okRay ? 'CHK20X PASS' : 'CHK20X FAIL');
