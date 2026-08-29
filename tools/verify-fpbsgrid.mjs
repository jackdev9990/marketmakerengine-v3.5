/* THE FPBS STRIP LIVES ON THE DEVICE LATTICE.
 *
 * Its glyphs were snapped and its ground was not, which on a 1.25 or 1.5 display - every scaled
 * Windows laptop, his included - is a half-lit pixel down the side of every cell and column
 * widths that disagree by one as the rounding falls either way. Sharp numbers on soft rectangles
 * that shimmer by a pixel whenever the chart moves: the exact texture of "not crisp".
 *
 * So it is a rule, and rules get gates. Every filled rectangle in the strip must start and end on
 * a whole device pixel; every hairline must be centred on a half device pixel, which is what puts
 * a one-device-pixel line inside one device pixel. Checked at the ratios people actually run.
 */
import { applyPalette } from '../web/lib/draw.js';
import { drawFpbs } from '../web/lib/panes.js';

applyPalette({});
const DPRS = [1, 1.25, 1.5, 2, 2.5];
const EPS = 1e-6;
const whole = (v, dpr) => Math.abs(v * dpr - Math.round(v * dpr)) < EPS;

const mkBar = (ts, vol, delta) => ({
  timeStart: ts, timeEnd: ts + 60000, open: 100, high: 101, low: 99, close: 100, cells: [],
  totalBid: (vol - delta) / 2, totalAsk: (vol + delta) / 2, delta, volume: vol, trades: 50,
  poc: 100, cvdClose: delta, deltaMax: delta * 2, deltaMin: -delta,
});

function run(dpr, barW, rows) {
  const bad = [];
  const seen = { rect: 0, rule: 0 };
  const ctx = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: (x, y, w, h) => {
      seen.rect++;
      if (!whole(x, dpr) || !whole(y, dpr) || !whole(x + w, dpr) || !whole(y + h, dpr)) {
        bad.push(`fillRect ${x.toFixed(3)},${y.toFixed(3)} ${w.toFixed(3)}x${h.toFixed(3)}`);
      }
    },
    strokeRect: (x, y, w, h) => {
      seen.rect++;
      const lw = ctx.lineWidth;
      if (!whole(x - lw / 2, dpr) || !whole(y - lw / 2, dpr)) bad.push(`strokeRect ${x.toFixed(3)},${y.toFixed(3)}`);
    },
    fillText: () => {}, beginPath: () => {}, closePath: () => {}, save: () => {}, restore: () => {},
    stroke: () => {}, fill: () => {}, rect: () => {}, clip: () => {}, setLineDash: () => {},
    arc: () => {}, measureText: (t) => ({ width: String(t).length * 5.4 }),
    moveTo: (x, y) => { ctx._p = [x, y]; },
    lineTo: (x, y) => {
      const [px, py] = ctx._p || [x, y];
      // hairlines only: a diagonal is not a rule and is allowed to be anti-aliased
      /* A hairline is inside one device pixel when its EDGES are whole ones: centre minus half
         its own width. That is one test for both parities - a 1px line at dpr 1.5 is centred on a
         half pixel, a 2px line at dpr 2 on a whole one, and asserting either alone is wrong at
         the other ratio. */
      const lw = ctx.lineWidth;
      if (Math.abs(py - y) < EPS && Math.abs(px - x) > EPS) {
        seen.rule++;
        if (!whole(y - lw / 2, dpr)) bad.push(`h-rule y=${y.toFixed(3)} lw=${lw.toFixed(3)}`);
      } else if (Math.abs(px - x) < EPS && Math.abs(py - y) > EPS) {
        seen.rule++;
        if (!whole(x - lw / 2, dpr)) bad.push(`v-rule x=${x.toFixed(3)} lw=${lw.toFixed(3)}`);
      }
    },
  };
  const bars = [];
  for (let i = 0; i < 30; i++) bars.push(mkBar(i * 60000, 100000 + i * 3137, ((i % 3) - 1) * 20000));
  const geom = {
    plotW: 1201, barW, dpr,
    barX: (i) => 40.37 + i * (barW + 1.13),
    paneHit: () => {},
  };
  drawFpbs(ctx, { y: 300.4, h: 61.7 }, bars, geom, {
    rowSpec: rows, colorGradeSteps: 20, colorGradeStopPct: 90, minTextWidth: 5, zone: 'UTC',
    session: 'Default UTC', textAlign: 'Right', showLabel: true, showLabelBg: true,
  });
  return { bad, seen };
}

const ROWS = [
  { type: 'Volume', on: true },
  { type: 'Delta', on: true, filterOn: true, filterUsd: 1e9, filterBorder: true, filterBorderW: 1 },
  { type: 'CVD', on: true },
];
let fails = 0;
for (const dpr of DPRS) {
  for (const barW of [38.6, 12.4, 1.3]) {
    const { bad, seen } = run(dpr, barW, ROWS);
    const label = `dpr ${dpr}  barW ${barW}`;
    if (bad.length) {
      fails++;
      console.log(`  FAIL  ${label}  ${bad.length} off-lattice of ${seen.rect} rects / ${seen.rule} rules`);
      for (const b of [...new Set(bad)].slice(0, 4)) console.log(`          ${b}`);
    } else {
      console.log(`  ok    ${label}  ${seen.rect} rects, ${seen.rule} rules, all on whole device pixels`);
    }
  }
}
console.log(fails ? `\nFPBS: ${fails} case(s) drawing between pixels` : '\nthe FPBS strip draws on the device lattice at every ratio');
process.exit(fails ? 1 : 0);
