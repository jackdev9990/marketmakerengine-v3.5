/* HOW SOFT ARE THE PROFILE'S OWN EDGES? Measured with nothing else in the picture.
 *
 * The browser probe next door shoots the real chart, which means candles, cluster cells and a live
 * tape are all in the frame and the number it reports is partly about them. This draws the
 * histogram ALONE on a flat ground at a chosen device ratio and counts the tones down a column
 * through it. A stack of hard-edged rows can only contain as many tones as it has row COLOURS -
 * four, here, plus the ground. Every tone past that is a blend that exists for no reason in the
 * data, which is exactly what makes a shape read soft.
 *
 *   node tools/_frvpedge.mjs [dpr] [crisp]
 */
import { createCanvas } from 'canvas';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawFrvp } from '../web/lib/frvp.js';
import { PALETTE } from '../web/lib/draw.js';

globalThis.window = globalThis.window || {};
const here = dirname(fileURLToPath(import.meta.url));
const DPR = Number(process.argv[2] ?? 1.5);
const CRISP = process.argv[3] !== 'false';

const all = JSON.parse(readFileSync(join(here, 'fixtures', 'frvp-lab-bars.json'), 'utf8'));
const view = all.slice(10, 86);
const F = 18;
const T = 48;
const W = 600;
const H = 520;

let lo = Infinity;
let hi = -Infinity;
for (const b of view) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }

/* A backing store at the device ratio, with the context scaled - which is exactly what the app
   does to its canvas, so the arithmetic under test is the arithmetic that ships. */
const canvas = createCanvas(Math.round(W * DPR), Math.round(H * DPR));
const ctx = canvas.getContext('2d');
ctx.scale(DPR, DPR);
ctx.fillStyle = PALETTE.bg;
ctx.fillRect(0, 0, W, H);

const bw = W / view.length;
const xOf = (i) => i * bw;
const yOf = (p) => ((hi - p) / (hi - lo)) * H;
const d = {
  id: 'edge', type: 'frvp',
  points: [{ t: view[F].timeStart, price: 0 }, { t: view[T].timeStart, price: 0 }],
};
const g = {
  plotW: W, priceH: H, tickSize: 10, priceDecimals: 1, tfMs: 900_000, yOf,
  bars: view, allBars: view, priceOfY: (y) => hi - (y / H) * (hi - lo), cursor: null,
  xOfTime: (t) => { const i = view.findIndex((b) => b.timeStart === t); return xOf(i < 0 ? 0 : i); },
  dpr: DPR, crisp: CRISP,
};
drawFrvp(ctx, d, [{ x: xOf(F), y: 0 }, { x: xOf(T), y: 0 }], g, { layer: 'under' });
drawFrvp(ctx, d, [{ x: xOf(F), y: 0 }, { x: xOf(T), y: 0 }], g, { layer: 'over' });

const diag = globalThis.window.__frvpDiag || {};
const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

/* The column runs just inside the histogram's origin, where every row reaches, so it crosses
   every row boundary and never leaves the shape through a short bar. */
const colX = Math.round((diag.x0 + 2) * DPR);
const tones = new Set();
let blend = 0;
const KNOWN = new Set();
for (const hex of ['#39445a', '#5c82b0', '#a8c8ea', PALETTE.bg]) {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  KNOWN.add(`${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`);
}
const yTop = Math.round(yOf(diag.hi) * DPR);
const yBot = Math.round(yOf(diag.lo) * DPR);
for (let y = Math.max(0, yTop); y <= Math.min(canvas.height - 1, yBot); y++) {
  const i = (y * canvas.width + colX) * 4;
  const key = `${px[i]},${px[i + 1]},${px[i + 2]}`;
  tones.add(key);
  if (!KNOWN.has(key)) blend++;
}
/* ...and the picture, magnified with no smoothing, because a number tells you there is a blend
   and only the image tells you what it looks like. */
const ZOOM = Number(process.argv[4] ?? 0);
if (ZOOM > 0) {
  const out = createCanvas(Math.round(canvas.width * ZOOM), Math.round(canvas.height * ZOOM));
  const og = out.getContext('2d');
  og.imageSmoothingEnabled = false;
  og.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, out.width, out.height);
  writeFileSync('_frvp/edge.png', out.toBuffer('image/png'));
  console.log('  wrote _frvp/edge.png');
}
const total = Math.min(canvas.height - 1, yBot) - Math.max(0, yTop) + 1;
console.log(`dpr=${DPR}  crisp=${CRISP}  rows=${diag.rows}`);
console.log(`  distinct tones down the column : ${tones.size}   (4 row colours + ground = 5 is perfect)`);
console.log(`  pixels that are a blend        : ${blend} of ${total}  (${(blend / total * 100).toFixed(1)}%)`);
