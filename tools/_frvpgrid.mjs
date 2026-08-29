/* A GRID of candidate treatments at loupe scale. Each cell is the same range, same data,
   with one set of overrides, captioned. Colour and density are only judgeable side by side. */
import { createCanvas } from 'canvas';
import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawFrvp } from '../web/lib/frvp.js';
import { PALETTE } from '../web/lib/draw.js';
globalThis.window = globalThis.window || {};
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? '_frvp/grid.png';
const CASES = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const SCALE = 2;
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
const CX = xOf(F) - 24, CY = 370, CW = 340, CH = 330;
const cols = Math.min(4, CASES.length);
const rowsN = Math.ceil(CASES.length / cols);
const canvas = createCanvas(CW * cols * SCALE, (CH + 22) * rowsN * SCALE);
const ctx = canvas.getContext('2d');
ctx.scale(SCALE, SCALE);
ctx.fillStyle = '#05070b'; ctx.fillRect(0, 0, CW * cols, (CH + 22) * rowsN);
CASES.forEach((c, i) => {
  const ox = (i % cols) * CW, oy = Math.floor(i / cols) * (CH + 22);
  ctx.save();
  ctx.fillStyle = '#c9d1de'; ctx.font = '600 12px sans-serif';
  ctx.fillText(c.name, ox + 8, oy + 15);
  ctx.beginPath(); ctx.rect(ox, oy + 22, CW, CH); ctx.clip();
  ctx.fillStyle = PALETTE.bg; ctx.fillRect(ox, oy + 22, CW, CH);
  ctx.translate(ox - CX, oy + 22 - CY);
  for (let k = 0; k < view.length; k++) {
    const b = view[k]; const up = b.close >= b.open;
    const col = up ? PALETTE.candleUp : PALETTE.candleDown;
    const cx = Math.round(xOf(k) + bw / 2) + 0.5;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, Math.round(yOf(b.high)) + 0.5); ctx.lineTo(cx, Math.round(yOf(b.low)) + 0.5); ctx.stroke();
    const bwid = Math.max(1, Math.floor(bw * 0.62));
    ctx.fillRect(Math.round(cx - bwid / 2), Math.round(Math.min(yOf(b.open), yOf(b.close))), bwid, Math.max(1, Math.round(Math.abs(yOf(b.close) - yOf(b.open)))));
  }
  const d = { id: 'g' + i, type: 'frvp', ...(c.opts || {}),
    points: [{ t: view[F].timeStart, price: view[F].close }, { t: view[T].timeStart, price: view[T].close }] };
  const pts = [{ x: xOf(F), y: 0 }, { x: xOf(T), y: 0 }];
  const g = { plotW: W, priceH: H, tickSize: 10, priceDecimals: 1, tfMs: 900000, yOf,
    bars: view, allBars: view, priceOfY: (y) => hi - (y / H) * (hi - lo), cursor: null };
  drawFrvp(ctx, d, pts, g, { layer: 'under' });
  drawFrvp(ctx, d, pts, g, { layer: 'over' });
  ctx.restore();
});
writeFileSync(OUT, canvas.toBuffer('image/png'));
console.log(OUT, CASES.length + ' cases');
