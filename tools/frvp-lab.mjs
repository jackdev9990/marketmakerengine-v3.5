/* THE PROFILE'S DESIGN BENCH: draw it to a PNG, over real candles, in about a second.
 *
 * Detailed visual work needs a loop measured in seconds, not in browser boots. Driving the app to
 * judge a one-pixel change means forty seconds a look, a chart whose zoom and cluster mode depend
 * on whatever the last session left behind, and a screenshot at a scale where the fault is smaller
 * than a pixel. None of that is a design loop.
 *
 * So the painter is rendered straight onto a node canvas with REAL bars behind it - fetched from
 * the running server and cached, so the same day draws the same picture every time - at 3x, with
 * the candles drawn the way the chart draws them. What comes out is what the tool looks like.
 *
 * It is a bench, not a gate: verify:frvp is what proves the thing correct. This proves it looks
 * right, which no assertion can.
 *
 *   node tools/frvp-lab.mjs out.png [preset] [scale]
 *
 * Presets are combinations worth looking at, not a menu of features - see PRESETS.
 */
import { createCanvas } from 'canvas';
import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawFrvp, axisLevelsOf } from '../web/lib/frvp.js';
import { PALETTE } from '../web/lib/draw.js';

/* The painter leaves its diagnostic on `window`, and node has none. The loupe below crops by it,
   so standing one up is what makes the bench able to find its own subject. */
globalThis.window = globalThis.window || {};

const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? 'lab.png';
const PRESET = process.argv[3] ?? 'default';
const SCALE = Number(process.argv[4] ?? 3);
/* The chrome a profile wears while it is being worked on is a different picture with different
   faults, and one nobody looks at because it only exists under the cursor. */
const SEL = process.argv[5] === 'sel';
/* The app ships eleven grounds and four of them are LIGHT. A profile tuned only against a near
   black is a profile that is broken for a quarter of the people who open it, and the only way to
   know is to draw it there. */
const LIGHT = process.argv[6] === 'light';
if (LIGHT) {
  Object.assign(PALETTE, {
    bg: '#ffffff', panel: '#f6f7f9', panel2: '#eceef2', line: '#dfe2e8', grid: '#eef0f4',
    ink: '#131722', inkDim: '#5d6570', inkFaint: '#8a919c', va: '#eef0f4',
  });
}

/* ------------------------------------------------------------------- data */

const CACHE = join(here, 'fixtures', 'frvp-lab-bars.json');
async function bars() {
  if (existsSync(CACHE)) return JSON.parse(readFileSync(CACHE, 'utf8'));
  const url = 'http://localhost:8080/api/bars?venue=bybit&symbol=BTCUSD&tf=15&tick=10'
    + '&from=2026-08-22&to=2026-08-22';
  const r = await fetch(url).then((x) => x.json());
  if (!r.bars || !r.bars.length) throw new Error('no bars: is the server running?');
  mkdirSync(dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(r.bars));
  return r.bars;
}

/* --------------------------------------------------------------- presets */

const PRESETS = {
  default: {},
  values: { frvpShowValues: true },
  ladder: { frvpVolume: 'Bid-Ask Ladder' },
  total: { frvpVolume: 'Total' },
  delta: { frvpVolume: 'Delta' },
  developing: { frvpShowDevPoc: true, frvpShowDevVa: true },
  right: { frvpPlacement: 'Right' },
  wide: { frvpWidthPct: 60 },
  fine: { frvpRowSize: 90 },
  coarse: { frvpRowSize: 12 },
  candle: { frvpCandleType: 'Color Candle' },
  boxed: { frvpBorderColor: '#3a4152', frvpHistogramBox: '#ffffff08' },
  noinfo: { frvpShowInfo: false },
  gradient: { frvpGradient: true },
  hover: {},
  front: { frvpBehindPrice: false },
};

/* ------------------------------------------------------------- the chart */

/* The app runs on phones, and a readout tuned only for a desktop panel is a readout that spills
   off half the screens it ships to. */
const W = Number(process.argv[7] || 1180);
const H = Number(process.argv[8] || 700);
const AXIS = W < 620 ? 48 : 62;
const PLOT_W = W - AXIS;

/** The candles, drawn the way the chart draws them, because the profile is judged OVER them. */
function drawCandles(ctx, list, xOf, yOf, bw) {
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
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
    const bodyW = Math.max(1, Math.floor(bw * 0.62));
    ctx.fillRect(Math.round(cx - bodyW / 2), Math.round(Math.min(yo, yc)),
      bodyW, Math.max(1, Math.round(Math.abs(yc - yo))));
  }
}

function drawGrid(ctx, lo, hi, yOf) {
  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  const step = 200;
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
    const y = Math.round(yOf(p)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(PLOT_W, y);
    ctx.stroke();
  }
}

/* ----------------------------------------------------------------- main */

const all = await bars();
/* One fixed window, so two runs of the bench are the same picture. */
const view = all.slice(10, 86);
const rangeFrom = 18;
const rangeTo = 48;

let lo = Infinity;
let hi = -Infinity;
for (const b of view) {
  if (b.low < lo) lo = b.low;
  if (b.high > hi) hi = b.high;
}
const pad = (hi - lo) * 0.08;
lo -= pad;
hi += pad;

const bw = PLOT_W / view.length;
const xOf = (i) => i * bw;
const yOf = (p) => ((hi - p) / (hi - lo)) * H;

const canvas = createCanvas(W * SCALE, H * SCALE);
const ctx = canvas.getContext('2d');
ctx.scale(SCALE, SCALE);
ctx.fillStyle = PALETTE.bg;
ctx.fillRect(0, 0, W, H);

const d = {
  id: 'lab', type: 'frvp',
  points: [
    { t: view[rangeFrom].timeStart, price: view[rangeFrom].close },
    { t: view[rangeTo].timeStart, price: view[rangeTo].close },
  ],
  ...(PRESETS[PRESET] || {}),
};
const pts = [{ x: xOf(rangeFrom), y: 0 }, { x: xOf(rangeTo), y: 0 }];
const g = {
  plotW: PLOT_W,
  priceH: H,
  tickSize: 10,
  priceDecimals: 1,
  tfMs: 900_000,
  yOf,
  bars: view,
  allBars: view,
  priceOfY: (y) => hi - (y / H) * (hi - lo),
  /* The pointer, parked on a value-area row, so the hover readout is part of what gets judged
     rather than a path nobody looks at until a user finds it. */
  cursor: PRESET === 'hover' ? { x: xOf(rangeFrom) + 30, y: yOf(77050) } : null,
  oiSeries: view.map((b, i) => ({ ts: b.timeStart, open: 1e6 + i * 900, close: 1e6 + (i + 1) * 900 })),
  rekt: view.slice(rangeFrom, rangeTo).flatMap((b, i) => (i % 7 ? [] : [
    { ts: b.timeStart + 1000, price: b.low, usd: 40_000 + i * 9000, side: i % 2 ? 'long' : 'short' },
  ])),
};

/* THE SAME TWO PASSES THE CHART USES. Judging the profile drawn over the candles would be judging
   a picture the product does not paint. */
drawGrid(ctx, lo, hi, yOf);
drawFrvp(ctx, d, pts, g, { layer: 'under', selected: SEL });
drawCandles(ctx, view, xOf, yOf, bw);
drawFrvp(ctx, d, pts, g, { layer: 'over', selected: SEL });

/* The axis column, so the profile's levels have something to speak to. */
ctx.fillStyle = PALETTE.panel;
ctx.fillRect(PLOT_W, 0, AXIS, H);
ctx.strokeStyle = PALETTE.line;
ctx.beginPath();
ctx.moveTo(PLOT_W + 0.5, 0);
ctx.lineTo(PLOT_W + 0.5, H);
ctx.stroke();
ctx.font = `11px ${PALETTE.uiNum || PALETTE.ui}`;
ctx.fillStyle = PALETTE.inkDim;
ctx.textAlign = 'left';
for (let p = Math.ceil(lo / 200) * 200; p <= hi; p += 200) {
  ctx.fillText(p.toLocaleString('en-US'), PLOT_W + 8, Math.round(yOf(p)) + 4);
}

/* The chart's own tag, copied here so the bench shows what the axis will actually print: a dark
   chip with a 1px border in the level's colour and white text. */
function axisTag(price, colour) {
  const size = 10;
  const h = 16;
  const w = AXIS - 3;
  const top = Math.round(yOf(price) - h / 2);
  ctx.font = `${size}px ${PALETTE.uiNum || PALETTE.ui}`;
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(PLOT_W + 1, top, w, h);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1;
  ctx.strokeRect(PLOT_W + 1.5, top + 0.5, w - 1, h - 1);
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(price.toLocaleString('en-US', { maximumFractionDigits: 1 }), PLOT_W + 6, top + h / 2);
  ctx.textBaseline = 'alphabetic';
}
for (const t of axisLevelsOf(d) || []) axisTag(t.price, t.color);


writeFileSync(OUT, canvas.toBuffer('image/png'));

/* A LOUPE, cropped by the bench rather than by hand. The faults worth chasing live at the size of
   a pixel, and hunting for the profile's coordinates by eye in a 3540-wide render is how an
   afternoon disappears. The window is the profile's own extent, padded, at whatever scale the
   render used - so nothing is resampled and what is shown is what was drawn. */
{
  const dg = globalThis.window && globalThis.window.__frvpDiag;
  if (dg) {
    const pad = 40;
    const x = Math.max(0, Math.round((dg.x0 - pad) * SCALE));
    const y = Math.max(0, Math.round((yOf(dg.hi) - 120) * SCALE));
    const w2 = Math.min(canvas.width - x, Math.round((dg.maxW + pad * 4) * SCALE));
    const h2 = Math.min(canvas.height - y, Math.round((yOf(dg.lo) - yOf(dg.hi) + 180) * SCALE));
    const cut = createCanvas(w2, h2);
    cut.getContext('2d').drawImage(canvas, x, y, w2, h2, 0, 0, w2, h2);
    writeFileSync(OUT.replace(/\.png$/, '-loupe.png'), cut.toBuffer('image/png'));
  }
}

console.log(`${OUT}  preset=${PRESET}  ${W}x${H}@${SCALE}x  bars=${view.length} range=${rangeTo - rangeFrom}`);
