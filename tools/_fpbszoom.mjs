/* "When I zoom in and out, it's kinda glitchy."
 *
 * A zoom is a SWEEP of bar widths, and every rule in the strip that switches on a width - the
 * inset that lets the grid rule through, the tiling that stops thin bars becoming pickets, the
 * font the row settles on - is a step in that sweep. A step you can see is the glitch. So sweep
 * the width the way a wheel does and print where the picture jumps.
 */
import { applyPalette } from '../web/lib/draw.js';
import { drawFpbs } from '../web/lib/panes.js';
applyPalette({});
const mkBar = (ts, vol, delta) => ({ timeStart: ts, timeEnd: ts + 60000, open: 100, high: 101,
  low: 99, close: 100, cells: [], totalBid: (vol - delta) / 2, totalAsk: (vol + delta) / 2,
  delta, volume: vol, trades: 50, poc: 100, cvdClose: delta });
const bars = [];
for (let i = 0; i < 60; i++) bars.push(mkBar(i * 60000, 80000 + (i % 7) * 40000, ((i % 5) - 2) * 30000));
const rows = [{ type: 'Volume', on: true }, { type: 'Delta', on: true }];
function frame(barW) {
  const inked = [];
  let covered = 0;
  let texts = 0;
  const ctx = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
    textAlign: 'left', textBaseline: 'alphabetic',
    fillRect: (x, y, w) => { if (y > 1) covered += w; },
    strokeRect: () => {}, fillText: (t) => { if (/\d/.test(String(t))) texts++; },
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => {}, fill: () => {},
    closePath: () => {}, save: () => {}, restore: () => {}, rect: () => {}, clip: () => {},
    setLineDash: () => {}, arc: () => {}, measureText: (t) => ({ width: String(t).length * (parseFloat(ctx.font) || 10) * 0.55 }) };
  const pitch = barW * 1.28;
  const geom = { plotW: 1200, barW, dpr: 1.5, barX: (i) => 20 + i * pitch, paneHit: () => {} };
  drawFpbs(ctx, { y: 100, h: 44 }, bars, geom, { rowSpec: rows, colorGradeSteps: 20,
    colorGradeStopPct: 90, minTextWidth: 5, zone: 'UTC', session: 'Default UTC',
    textAlign: 'Center', showLabel: false });
  const span = Math.min(1180, bars.length * pitch);
  return { fill: covered / (span * 2), texts, inked };
}
let prev = null;
const jumps = [];
for (let w = 1; w <= 44; w += 0.25) {
  const f = frame(w);
  if (prev) {
    const dFill = Math.abs(f.fill - prev.f.fill);
    const dText = Math.abs(f.texts - prev.f.texts);
    if (dFill > 0.06 || dText > bars.length * 0.6) jumps.push({ w, dFill, dText, from: prev.f, to: f });
  }
  prev = { w, f };
}
console.log('bar width swept 1 -> 44px, 0.25px a step');
if (!jumps.length) console.log('no step changes more than 6% of the row\'s ink or 60% of its figures at once');
for (const j of jumps) {
  console.log(`  JUMP at ${j.w.toFixed(2)}px: ink ${(j.from.fill * 100).toFixed(0)}% -> ${(j.to.fill * 100).toFixed(0)}%, figures ${j.from.texts} -> ${j.to.texts}`);
}
