/* WHAT SHOULD DECIDE THE ROW COUNT?
 *
 * "Number Of Rows: 24" means twenty-four rows whether the range is eight bars or eight hundred,
 * which is the reference's contract and cannot be quietly broken. But it is also the wrong answer
 * out of the box at both ends: over a short move 24 rows is finer than the data supports, and
 * over a month it is a bar chart. A third layout has to decide the count from something.
 *
 * The candidates are all SCALE-FREE - they depend on the range and the instrument, never on the
 * zoom - because a grid that moves when you zoom is the fault this file was built to prevent.
 *
 *   node tools/_frvprule.mjs out.png [spans] [scale]
 *
 * One row of the sheet per span, one column per rule, real bars behind all of them.
 */
import { createCanvas } from 'canvas';
import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawFrvp } from '../web/lib/frvp.js';
import { PALETTE } from '../web/lib/draw.js';

globalThis.window = globalThis.window || {};
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? '_frvp/rule.png';
const SPANS = (process.argv[3] || '8,30,120,500').split(',').map(Number);
const SCALE = Number(process.argv[4] ?? 2);
const FIT = process.argv[5] ?? 'view';   // 'view' or 'range'

const all = JSON.parse(readFileSync(join(here, '..', '_frvp', 'bars-long.json'), 'utf8')).bars;

/* Each rule answers: how many rows for a range of n bars spanning `ticks` ticks of price. */
const RULES = [
  ['BEFORE  fixed 24', () => 24, 'Number Of Rows'],
  ['AFTER   Automatic', () => 24, 'Automatic'],
];
const CLAMP = (v) => Math.max(10, Math.min(120, v));

const CW = 480;
const CH = 340;
const cols = RULES.length;
const canvas = createCanvas(CW * cols * SCALE, (CH + 24) * SPANS.length * SCALE);
const ctx = canvas.getContext('2d');
ctx.scale(SCALE, SCALE);
ctx.fillStyle = '#05070b';
ctx.fillRect(0, 0, CW * cols, (CH + 24) * SPANS.length);

SPANS.forEach((span, si) => {
  /* The view is three times the range, so the profile is always judged inside a chart. */
  const view = all.slice(Math.max(0, all.length - span * 3));
  const F = Math.floor(view.length / 3);
  const T = Math.min(view.length - 1, F + span);
  /* The range's own extent, which is what a rule is allowed to see. */
  let rlo = Infinity;
  let rhi = -Infinity;
  for (let i = F; i <= T; i++) { if (view[i].low < rlo) rlo = view[i].low; if (view[i].high > rhi) rhi = view[i].high; }
  /* FIT is the argument that decides whether this sheet answers the real question.
     'view'  scales the axis to every bar on screen - the profile then occupies a slice of it and
             the pixel governor, not the rule, picks the row count.
     'range' scales the axis to the RANGE, which is what anyone studying one actually does, and is
             the only state in which the rule is the thing deciding. */
  let lo;
  let hi;
  if (FIT === 'range') {
    const rp = (rhi - rlo) * 0.10;
    lo = rlo - rp;
    hi = rhi + rp;
  } else {
    lo = Infinity;
    hi = -Infinity;
    for (const b of view) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }
    const pad = (hi - lo) * 0.05;
    lo -= pad;
    hi += pad;
  }
  const nBars = T - F + 1;
  const ticks = Math.round((rhi - rlo) / 10);

  RULES.forEach(([label, fn], ci) => {
    const rows = CLAMP(fn(nBars, ticks));
    const layout = RULES[ci][2];
    const ox = ci * CW;
    const oy = si * (CH + 24);
    ctx.save();
    ctx.fillStyle = '#c9d1de';
    ctx.font = '600 11px sans-serif';
    ctx.fillText(label, ox + 8, oy + 12);
    ctx.fillStyle = '#7d8798';
    ctx.font = '10px sans-serif';
    ctx.fillText(`${nBars} bars, ${ticks} ticks`, ox + 8, oy + 22);
    ctx.beginPath();
    ctx.rect(ox, oy + 24, CW, CH);
    ctx.clip();
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(ox, oy + 24, CW, CH);
    ctx.translate(ox, oy + 24);

    const bw = CW / view.length;
    const xOf = (i) => i * bw;
    const yOf = (p) => ((hi - p) / (hi - lo)) * CH;
    for (let k = 0; k < view.length; k++) {
      const b = view[k];
      const col = b.close >= b.open ? PALETTE.candleUp : PALETTE.candleDown;
      const cx = Math.round(xOf(k) + bw / 2) + 0.5;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, Math.round(yOf(b.high)) + 0.5);
      ctx.lineTo(cx, Math.round(yOf(b.low)) + 0.5);
      ctx.stroke();
      const bwid = Math.max(1, Math.floor(bw * 0.62));
      ctx.fillRect(Math.round(cx - bwid / 2), Math.round(Math.min(yOf(b.open), yOf(b.close))),
        bwid, Math.max(1, Math.round(Math.abs(yOf(b.close) - yOf(b.open)))));
    }
    const d = {
      id: `r${si}_${ci}`, type: 'frvp', frvpRowSize: rows, frvpRowsLayout: layout,
      points: [{ t: view[F].timeStart, price: 0 }, { t: view[T].timeStart, price: 0 }],
    };
    const pts = [{ x: xOf(F), y: 0 }, { x: xOf(T), y: 0 }];
    const g = {
      plotW: CW, priceH: CH, tickSize: 10, priceDecimals: 1, tfMs: 900_000, yOf,
      bars: view, allBars: view, priceOfY: (y) => hi - (y / CH) * (hi - lo), cursor: null,
    };
    drawFrvp(ctx, d, pts, g, { layer: 'under' });
    drawFrvp(ctx, d, pts, g, { layer: 'over' });
    const dg = globalThis.window.__frvpDiag || {};
    ctx.restore();
    ctx.fillStyle = '#5d6570';
    ctx.font = '10px sans-serif';
    ctx.fillText(`drew ${dg.rows}`, ox + CW - 58, oy + 22);
  });
});

writeFileSync(OUT, canvas.toBuffer('image/png'));
console.log(`${OUT}  ${SPANS.length} spans x ${RULES.length} rules, axis fitted to the ${FIT}`);
