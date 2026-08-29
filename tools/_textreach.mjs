/* How narrow can a bar get and still print its numbers?
 *
 *   node tools/_textreach.mjs
 *
 * "I can only see the colours of the bars when I'm kinda far away, but I wanna still be able to
 * see the numbers." That is one number per text mode: the narrowest bar, and the shortest row,
 * at which the pass still draws. Reported against the OLD rule - a fixed worst-case string and a
 * six-pixel floor - so the change is a measurement rather than a claim.
 */
import { applyPalette, drawClusterText, shadeBasis } from '../web/lib/draw.js';
import { TEXT_MODES } from '../web/lib/settings.js';

applyPalette({});
const rec = () => {
  const c = {
    globalAlpha: 1, fillStyle: '', font: '', textAlign: 'left', textBaseline: 'alphabetic',
    n: 0,
    fillText: () => { c.n++; }, fillRect: () => {}, strokeRect: () => {}, beginPath: () => {},
    moveTo: () => {}, lineTo: () => {}, stroke: () => {}, fill: () => {}, closePath: () => {},
    save: () => {}, restore: () => {}, rect: () => {}, clip: () => {}, setLineDash: () => {},
    measureText: (t) => ({ width: t.length * 6 }), arc: () => {},
  };
  return c;
};

const barOf = (scale) => {
  const cells = [];
  for (let i = 0; i < 12; i++) {
    const bidVol = Math.round((300 + (i % 4) * 900) * scale);
    const askVol = Math.round((250 + ((i + 2) % 4) * 800) * scale);
    cells.push({ price: 100 - i, bidVol, askVol, delta: askVol - bidVol, trades: 5 + i });
  }
  const b = {
    timeStart: 0, open: 96, high: 100, low: 89, close: 92, cells,
    totalBid: cells.reduce((a, c) => a + c.bidVol, 0),
    totalAsk: cells.reduce((a, c) => a + c.askVol, 0),
    trades: 120, poc: 96, cvdClose: 0,
  };
  b.volume = b.totalBid + b.totalAsk;
  b.delta = b.totalAsk - b.totalBid;
  return b;
};

const base = {
  font: 'Mono', clusterMaxFontSize: 11, minClusterHeightForText: 7,
  tintSteps: 20, tintStop: 90, autoLowColor: true,
  colorHighPos: '#22c55e', colorHighNeg: '#ef4444', volumeColor: '#3f74ee',
  calcMode: 'Volume based', barWidthMode: 'Current rotation', barWidthSensitivity: 3,
  showVa: false, hideZeroCells: true, clusterMode: 'Delta Cluster',
  overrideTextColor: true, clusterTextColor: '#ffffff', noCenterGutter: true,
};

const draws = (w, cellH, cfg, bar) => {
  const geom = {
    x: 40, w, cellH, tick: 1, clipTop: 0, clipBottom: 12 * cellH + 40, dpr: 2, crisp: true,
    yOf: (p) => (100 - p) * cellH + 10,
  };
  const ctx = rec();
  drawClusterText(ctx, bar, geom, cfg, null, shadeBasis([bar], 'Adaptive', 0, 50)(bar));
  return ctx.n > 0;
};

const narrowest = (cfg, bar, cellH) => {
  for (let w = 6; w <= 200; w += 0.5) if (draws(w, cellH, cfg, bar)) return w;
  return null;
};
const shortest = (cfg, bar, w) => {
  for (let h = 3; h <= 40; h += 0.25) if (draws(w, h, cfg, bar)) return h;
  return null;
};

/* The rule as it was: a fixed worst-case string and a six-pixel floor. */
const OLD = { ...base, clusterMinFontSize: 6, __fixedGlyphs: true };

console.log('values      text mode   narrowest bar (px)        shortest row (px)');
for (const [label, scale] of [['~1k  ', 1], ['~90k ', 90], ['~2.4M', 2400]]) {
  const bar = barOf(scale);
  for (const textMode of TEXT_MODES) {
    if (textMode === 'None') continue;
    const now = narrowest({ ...base, textMode, clusterMinFontSize: 5 }, bar, 14);
    const old = narrowest({ ...OLD, textMode }, bar, 14);
    const rNow = shortest({ ...base, textMode, clusterMinFontSize: 5 }, bar, 120);
    const rOld = shortest({ ...OLD, textMode }, bar, 120);
    console.log(`${label}      ${String(textMode).padEnd(11)}`
      + `${String(old ?? '-').padStart(6)} -> ${String(now ?? '-').padEnd(8)}`
      + `${old && now ? `(${Math.round((1 - now / old) * 100)}% narrower)`.padEnd(18) : ''.padEnd(18)}`
      + `${String(rOld ?? '-').padStart(5)} -> ${String(rNow ?? '-')}`);
  }
}
