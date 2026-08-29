/* A CONTACT SHEET of the profile under several palettes, in one image.
 *
 * Colour cannot be judged one render at a time. A palette that looks reasonable alone looks loud
 * the moment a quieter one is beside it, and the question here - does the profile read as one
 * object behind price, or as a second chart fighting the first - is only answerable by comparison.
 *
 *   node tools/frvp-sheet.mjs out.png [scale]
 */
import { createCanvas } from 'canvas';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawFrvp, axisLevelsOf } from '../web/lib/frvp.js';
import { PALETTE } from '../web/lib/draw.js';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? 'sheet.png';
const SCALE = Number(process.argv[3] ?? 2);

const CACHE = join(here, 'fixtures', 'frvp-lab-bars.json');
if (!existsSync(CACHE)) throw new Error('run tools/frvp-lab.mjs once first to cache bars');
const all = JSON.parse(readFileSync(CACHE, 'utf8'));

/* Each candidate is a WHOLE palette, named for what it is trying to be. */
/* GREY AND BLUE, plainly, and no lines. The warm pair that went in last round was the owner's
   own desktop palette - correct for his install, wrong as the thing every user meets the first
   time they drop the tool on a chart. What is being judged here is a DEFAULT: quiet enough to be
   nobody's opinion, and clear enough that the shape reads without anything drawn over it. */
const NOLINES = { frvpShowVah: false, frvpShowVal: false, frvpShowPoc: false, frvpShowInfo: false };
const CANDIDATES = [
  ['A  current: warm, with lines', { frvpShowInfo: false }],
  ['B  grey tails, one blue value area', {
    ...NOLINES,
    frvpUpColor: '#7c879926', frvpDownColor: '#6c768826',
    frvpVaUpColor: '#5b8db8cc', frvpVaDownColor: '#4a6f96cc',
  }],
  ['C  grey tails, lighter blue', {
    ...NOLINES,
    frvpUpColor: '#7c879926', frvpDownColor: '#6c768826',
    frvpVaUpColor: '#7aa7cfcc', frvpVaDownColor: '#5b83abcc',
  }],
  ['D  all one blue-grey family', {
    ...NOLINES,
    frvpUpColor: '#8b98ad30', frvpDownColor: '#78859a30',
    frvpVaUpColor: '#8fb4d6d0', frvpVaDownColor: '#6d92b6d0',
  }],
  ['E  grey tails, steel blue, no up/down split', {
    ...NOLINES,
    frvpVolume: 'Total',
    frvpUpColor: '#7c879926', frvpDownColor: '#6c768826',
    frvpVaUpColor: '#6a9ac2cc', frvpVaDownColor: '#6a9ac2cc',
  }],
  ['F  cool grey only, value area brighter grey', {
    ...NOLINES,
    frvpUpColor: '#8892a626', frvpDownColor: '#77808f26',
    frvpVaUpColor: '#aab6c9cc', frvpVaDownColor: '#8895a8cc',
  }],
];

const COLS = 2;
const CW = 620;
const CH = 400;
const AXIS = 56;
const PLOT_W = CW - AXIS;
const ROWS = Math.ceil(CANDIDATES.length / COLS);

const canvas = createCanvas(CW * COLS * SCALE, (CH + 26) * ROWS * SCALE);
const ctx = canvas.getContext('2d');
ctx.scale(SCALE, SCALE);
ctx.fillStyle = '#0b0e14';
ctx.fillRect(0, 0, CW * COLS, (CH + 26) * ROWS);

const view = all.slice(14, 74);
const rangeFrom = 12;
const rangeTo = 40;
let lo = Infinity;
let hi = -Infinity;
for (const b of view) {
  if (b.low < lo) lo = b.low;
  if (b.high > hi) hi = b.high;
}
const pad = (hi - lo) * 0.07;
lo -= pad;
hi += pad;

CANDIDATES.forEach(([name, extra], idx) => {
  const ox = (idx % COLS) * CW;
  const oy = Math.floor(idx / COLS) * (CH + 26) + 26;
  ctx.save();
  ctx.translate(ox, oy);

  const bw = PLOT_W / view.length;
  const xOf = (i) => i * bw;
  const yOf = (p) => ((hi - p) / (hi - lo)) * CH;

  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, CW, CH);

  const d = {
    id: 'c' + idx, type: 'frvp',
    points: [
      { t: view[rangeFrom].timeStart, price: view[rangeFrom].close },
      { t: view[rangeTo].timeStart, price: view[rangeTo].close },
    ],
    frvpShowInfo: false,
    ...extra,
  };
  const pts = [{ x: xOf(rangeFrom), y: 0 }, { x: xOf(rangeTo), y: 0 }];
  const g = {
    plotW: PLOT_W, priceH: CH, tickSize: 10, priceDecimals: 1, tfMs: 900_000, yOf,
    bars: view, allBars: view,
  };

  drawFrvp(ctx, d, pts, g, { layer: 'under' });
  for (let i = 0; i < view.length; i++) {
    const b = view[i];
    const up = b.close >= b.open;
    const col = up ? PALETTE.candleUp : PALETTE.candleDown;
    const cx = Math.round(xOf(i) + bw / 2) + 0.5;
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, Math.round(yOf(b.high)) + 0.5);
    ctx.lineTo(cx, Math.round(yOf(b.low)) + 0.5);
    ctx.stroke();
    const yo = yOf(b.open);
    const yc = yOf(b.close);
    const bodyW = Math.max(1, Math.floor(bw * 0.6));
    ctx.fillRect(Math.round(cx - bodyW / 2), Math.round(Math.min(yo, yc)),
      bodyW, Math.max(1, Math.round(Math.abs(yc - yo))));
  }
  drawFrvp(ctx, d, pts, g, { layer: 'over' });

  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(PLOT_W, 0, AXIS, CH);
  ctx.strokeStyle = PALETTE.line;
  ctx.beginPath();
  ctx.moveTo(PLOT_W + 0.5, 0);
  ctx.lineTo(PLOT_W + 0.5, CH);
  ctx.stroke();
  for (const t of axisLevelsOf(d) || []) {
    const h = 15;
    const top = Math.round(yOf(t.price) - h / 2);
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(PLOT_W + 1, top, AXIS - 3, h);
    ctx.strokeStyle = t.color;
    ctx.strokeRect(PLOT_W + 1.5, top + 0.5, AXIS - 4, h - 1);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `10px ${PALETTE.uiNum || PALETTE.ui}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.round(t.price).toLocaleString('en-US'), PLOT_W + 5, top + h / 2);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();

  ctx.fillStyle = PALETTE.ink;
  ctx.font = `600 12px ${PALETTE.ui}`;
  ctx.fillText(name, ox + 10, oy - 9);
});

writeFileSync(OUT, canvas.toBuffer('image/png'));
console.log(`${OUT}  ${CANDIDATES.length} candidates @${SCALE}x`);
