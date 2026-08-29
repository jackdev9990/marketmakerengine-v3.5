/* A LOUPE on the profile itself: crop to the histogram, big, so rows and edges can be judged. */
import { createCanvas } from 'canvas';
import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawFrvp } from '../web/lib/frvp.js';
import { PALETTE } from '../web/lib/draw.js';
globalThis.window = globalThis.window || {};
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? '_frvp/zoom.png';
const OVR = process.argv[3] ? JSON.parse(process.argv[3]) : {};
const SCALE = 3;
const all = JSON.parse(readFileSync(join(here, 'fixtures', 'frvp-lab-bars.json'), 'utf8'));
const view = all.slice(10, 86);
const F = 18, T = 48;
const W = 1180, H = 700;
let lo = Infinity, hi = -Infinity;
for (const b of view) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }
const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
const bw = W / view.length;
const xOf = (i) => i * bw;
const yOf = (p) => ((hi - p) / (hi - lo)) * H;
const CX = xOf(F) - 30, CY = 380, CW = 420, CH = 300;
const canvas = createCanvas(CW * SCALE, CH * SCALE);
const ctx = canvas.getContext('2d');
ctx.scale(SCALE, SCALE);
ctx.fillStyle = PALETTE.bg; ctx.fillRect(0, 0, CW, CH);
ctx.translate(-CX, -CY);
for (let i = 0; i < view.length; i++) {
  const b = view[i]; const up = b.close >= b.open;
  const col = up ? PALETTE.candleUp : PALETTE.candleDown;
  const cx = Math.round(xOf(i) + bw / 2) + 0.5;
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx, Math.round(yOf(b.high)) + 0.5); ctx.lineTo(cx, Math.round(yOf(b.low)) + 0.5); ctx.stroke();
  const bwid = Math.max(1, Math.floor(bw * 0.62));
  ctx.fillRect(Math.round(cx - bwid / 2), Math.round(Math.min(yOf(b.open), yOf(b.close))), bwid, Math.max(1, Math.round(Math.abs(yOf(b.close) - yOf(b.open)))));
}
const d = { id: 'z', type: 'frvp', ...OVR,
  points: [{ t: view[F].timeStart, price: view[F].close }, { t: view[T].timeStart, price: view[T].close }] };
const pts = [{ x: xOf(F), y: 0 }, { x: xOf(T), y: 0 }];
const g = { plotW: W, priceH: H, tickSize: 10, priceDecimals: 1, tfMs: 900000, yOf,
  bars: view, allBars: view, priceOfY: (y) => hi - (y / H) * (hi - lo), cursor: null };
drawFrvp(ctx, d, pts, g, { layer: 'under' });
drawFrvp(ctx, d, pts, g, { layer: 'over' });
writeFileSync(OUT, canvas.toBuffer('image/png'));
console.log(OUT);
