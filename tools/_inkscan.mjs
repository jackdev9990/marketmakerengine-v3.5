/* Which cluster/text pairings print SIDE-COLOURED digits, and which print neutral ink?
 *
 *   node tools/_inkscan.mjs
 *
 * "Can you make the numbers white instead of red or green" is only actionable once it is known
 * where the red and the green come from - the fill pass, the imbalance marks, or the fallback a
 * mode uses when it leaves its cells unpainted. Renders every pairing into a recording context
 * and reports the distinct ink colours each one used.
 */
import { PALETTE, applyPalette, drawClusterText, shadeBasis } from '../web/lib/draw.js';
import { CLUSTER_MODES, TEXT_MODES } from '../web/lib/settings.js';
import * as FB from '../web/lib/fallbacks.js';

applyPalette({});

function recordCtx() {
  const c = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic',
    texts: [], fills: [],
    fillRect: () => c.fills.push(c.fillStyle),
    fillText: (t) => c.texts.push({ t, color: c.fillStyle }),
    strokeRect: () => {}, beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => {},
    fill: () => {}, closePath: () => {}, save: () => {}, restore: () => {}, rect: () => {}, clip: () => {},
    setLineDash: () => {}, measureText: (t) => ({ width: t.length * 6 }), arc: () => {},
  };
  return c;
}

/* A bar with both sides on every level, so no cell is blank and every pairing has something to
   print. Deliberately lopsided so the delta has a sign to carry. */
const cells = [];
for (let i = 0; i < 14; i++) {
  const bidVol = 1000 + (i % 5) * 4000 + (i > 8 ? 30000 : 0);
  const askVol = 1000 + ((i + 2) % 5) * 4000 + (i < 4 ? 30000 : 0);
  cells.push({ price: 100 - i, bidVol, askVol, delta: askVol - bidVol, trades: 10 + i });
}
const BAR = {
  timeStart: 0, open: 95, high: 100, low: 87, close: 92, cells,
  totalBid: cells.reduce((a, c) => a + c.bidVol, 0),
  totalAsk: cells.reduce((a, c) => a + c.askVol, 0),
  volume: cells.reduce((a, c) => a + c.bidVol + c.askVol, 0),
  trades: 200, poc: 95, cvdClose: 0,
};
BAR.delta = BAR.totalAsk - BAR.totalBid;

const H = 24;
const geom = {
  x: 40, w: 150, cellH: H, tick: 1, clipTop: 0, clipBottom: 14 * H + 40, dpr: 2, crisp: true,
  yOf: (p) => (100 - p) * H + 10,
};
const cfg = {
  font: 'Mono', clusterMaxFontSize: 11, minClusterHeightForText: 7,
  tintSteps: 20, tintStop: 90, autoLowColor: true,
  colorHighPos: '#22c55e', colorHighNeg: '#ef4444', volumeColor: '#3f74ee',
  calcMode: 'Volume based', barWidthMode: 'Current rotation', barWidthSensitivity: 3,
  showVa: false, hideZeroCells: true,
  overrideTextColor: process.env.OVERRIDE === '1', clusterTextColor: '#ffffff',
};
const basisFor = shadeBasis([BAR], 'Adaptive', 0, 50);

const SIDE = new Set([PALETTE.buy, PALETTE.buyHi, PALETTE.sell, PALETTE.sellHi].map((s) => s.toLowerCase()));
const rows = [];
for (const clusterMode of CLUSTER_MODES) {
  if (clusterMode === 'Void') continue;
  for (const textMode of TEXT_MODES) {
    if (textMode === 'None') continue;
    const ctx = recordCtx();
    const marks = FB.stackedImbalances(BAR, { ratio: 2.5, minStack: 3 });
    drawClusterText(ctx, BAR, geom, { ...cfg, clusterMode, textMode, showImbalanceBoxes: true }, marks, basisFor(BAR));
    const inks = [...new Set(ctx.texts.map((t) => String(t.color).toLowerCase()))];
    const sided = inks.filter((i) => SIDE.has(i));
    rows.push({ clusterMode, textMode, n: ctx.texts.length, inks, sided });
  }
}
const pad = (s, n) => String(s).padEnd(n);
console.log(pad('cluster mode', 24) + pad('text', 11) + pad('digits', 8) + 'ink colours');
for (const r of rows) {
  console.log(pad(r.clusterMode, 24) + pad(r.textMode, 11) + pad(r.n, 8)
    + r.inks.join(' ') + (r.sided.length ? `   <- SIDE-COLOURED (${r.sided.length})` : ''));
}
const bad = rows.filter((r) => r.sided.length);
console.log(`\n${bad.length} of ${rows.length} pairings print side-coloured digits`);
