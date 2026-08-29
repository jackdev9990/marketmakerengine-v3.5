/* Row-density contact sheet: the same range at several row counts, stacked, so the
   sawtooth/silhouette trade-off can be seen instead of argued about. */
import { createCanvas } from 'canvas';
import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawFrvp } from '../web/lib/frvp.js';
import { PALETTE } from '../web/lib/draw.js';
globalThis.window = globalThis.window || {};
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? '_frvp/rows.png';
const SCALE = 2;
const all = JSON.parse(readFileSync(join(here, 'fixtures', 'frvp-lab-bars.json'), 'utf8'));
const view = all.slice(10, 86);
const F = 18, T = 48;
const CASES = (process.argv[3] || '24,50,100,200').split(',').map(Number);

const CW = 620, CH = 620;
const cols = CASES.length;
const canvas = createCanvas(CW * cols * SCALE, CH * SCALE);
const ctx = canvas.getContext('2d');
ctx.scale(SCALE, SCALE);
ctx.fillStyle = PALETTE.bg; ctx.fillRect(0, 0, CW * cols, CH);

let lo = Infinity, hi = -Infinity;
for (const b of view) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }
const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;

CASES.forEach((rows, ci) => {
  ctx.save();
  ctx.translate(ci * CW, 0);
  ctx.beginPath(); ctx.rect(0, 0, CW, CH); ctx.clip();
  const bw = CW / view.length;
  const xOf = (i) => i * bw;
  const yOf = (p) => 26 + ((hi - p) / (hi - lo)) * (CH - 46);
  // candles
  for (let i = 0; i < view.length; i++) {
    const b = view[i]; const up = b.close >= b.open;
    const col = up ? PALETTE.candleUp : PALETTE.candleDown;
    const cx = Math.round(xOf(i) + bw / 2) + 0.5;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, Math.round(yOf(b.high)) + 0.5); ctx.lineTo(cx, Math.round(yOf(b.low)) + 0.5); ctx.stroke();
    const bwid = Math.max(1, Math.floor(bw * 0.62));
    ctx.fillRect(Math.round(cx - bwid / 2), Math.round(Math.min(yOf(b.open), yOf(b.close))), bwid, Math.max(1, Math.round(Math.abs(yOf(b.close) - yOf(b.open)))));
  }
  const d = { id: 'r' + ci, type: 'frvp', frvpRowSize: rows,
    points: [{ t: view[F].timeStart, price: view[F].close }, { t: view[T].timeStart, price: view[T].close }] };
  const pts = [{ x: xOf(F), y: 0 }, { x: xOf(T), y: 0 }];
  const g = { plotW: CW, priceH: CH, tickSize: 10, priceDecimals: 1, tfMs: 900000, yOf,
    bars: view, allBars: view, priceOfY: (y) => hi - ((y - 26) / (CH - 46)) * (hi - lo), cursor: null };
  drawFrvp(ctx, d, pts, g, { layer: 'under' });
  drawFrvp(ctx, d, pts, g, { layer: 'over' });
  ctx.fillStyle = '#e6e9ef'; ctx.font = '600 13px sans-serif';
  ctx.fillText(`rowSize ${rows}`, 10, 17);
  ctx.restore();
  ctx.strokeStyle = '#2a3140'; ctx.beginPath();
  ctx.moveTo(ci * CW + 0.5, 0); ctx.lineTo(ci * CW + 0.5, CH); ctx.stroke();
});
writeFileSync(OUT, canvas.toBuffer('image/png'));
console.log(OUT, CASES.join(','));
