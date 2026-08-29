/* THE SAME TOOL OVER VERY DIFFERENT SPANS. A profile that reads well over thirty bars and comes
   out as a wall over four hundred is a profile that only works at the zoom it was tuned at. */
import { createCanvas } from 'canvas';
import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawFrvp } from '../web/lib/frvp.js';
import { PALETTE } from '../web/lib/draw.js';
globalThis.window = globalThis.window || {};
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? '_frvp/span.png';
const SPANS = (process.argv[3] || '8,25,80,250').split(',').map(Number);
const SCALE = 2;
const all = JSON.parse(readFileSync(join(here, 'fixtures', 'frvp-lab-bars.json'), 'utf8'));
const CW = 660, CH = 420;
const canvas = createCanvas(CW * SCALE, (CH + 22) * SPANS.length * SCALE);
const ctx = canvas.getContext('2d');
ctx.scale(SCALE, SCALE);
ctx.fillStyle = '#05070b'; ctx.fillRect(0, 0, CW, (CH + 22) * SPANS.length);

SPANS.forEach((span, si) => {
  /* The view is always three times the range, so the profile is judged in a chart, not alone. */
  const need = Math.min(all.length, span * 3);
  const view = all.slice(Math.max(0, all.length - need));
  const F = Math.floor(view.length / 3);
  const T = Math.min(view.length - 1, F + span);
  const oy = si * (CH + 22);
  ctx.save();
  ctx.fillStyle = '#c9d1de'; ctx.font = '600 12px sans-serif';
  ctx.fillText(`${span} bars in the range, ${view.length} on screen`, 8, oy + 15);
  ctx.beginPath(); ctx.rect(0, oy + 22, CW, CH); ctx.clip();
  ctx.fillStyle = PALETTE.bg; ctx.fillRect(0, oy + 22, CW, CH);
  ctx.translate(0, oy + 22);
  let lo = Infinity, hi = -Infinity;
  for (const b of view) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }
  const pad = (hi - lo) * 0.05; lo -= pad; hi += pad;
  const bw = CW / view.length;
  const xOf = (i) => i * bw;
  const yOf = (p) => ((hi - p) / (hi - lo)) * CH;
  for (let k = 0; k < view.length; k++) {
    const b = view[k]; const up = b.close >= b.open;
    const col = up ? PALETTE.candleUp : PALETTE.candleDown;
    const cx = Math.round(xOf(k) + bw / 2) + 0.5;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, Math.round(yOf(b.high)) + 0.5); ctx.lineTo(cx, Math.round(yOf(b.low)) + 0.5); ctx.stroke();
    const bwid = Math.max(1, Math.floor(bw * 0.62));
    ctx.fillRect(Math.round(cx - bwid / 2), Math.round(Math.min(yOf(b.open), yOf(b.close))), bwid, Math.max(1, Math.round(Math.abs(yOf(b.close) - yOf(b.open)))));
  }
  const d = { id: 's' + si, type: 'frvp',
    points: [{ t: view[F].timeStart, price: 0 }, { t: view[T].timeStart, price: 0 }] };
  const g = { plotW: CW, priceH: CH, tickSize: 10, priceDecimals: 1, tfMs: 900000, yOf,
    bars: view, allBars: view, priceOfY: (y) => hi - (y / CH) * (hi - lo), cursor: null };
  drawFrvp(ctx, d, [{ x: xOf(F), y: 0 }, { x: xOf(T), y: 0 }], g, { layer: 'under' });
  drawFrvp(ctx, d, [{ x: xOf(F), y: 0 }, { x: xOf(T), y: 0 }], g, { layer: 'over' });
  const dg = globalThis.window.__frvpDiag || {};
  ctx.restore();
  ctx.fillStyle = '#7d8798'; ctx.font = '11px sans-serif';
  ctx.fillText(`step ${dg.step}  rows ${dg.rows}  width ${Math.round(dg.maxW)}px`, CW - 220, oy + 15);
});
writeFileSync(OUT, canvas.toBuffer('image/png'));
console.log(OUT);
