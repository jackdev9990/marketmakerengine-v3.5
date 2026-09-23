/* 21z.3 DIAGNOSTIC - where does drawMarkers put the 'Last candle' plate, really?
 * Stub canvas records fillRects; one level; future-panned geom (lastX 700 of plotW 1200).
 *   node tools/_diag21z3.mjs
 */
import { periodLevels } from '../web/lib/levels.js';
import { drawMarkers, buildMarkerConfig, resolvePos } from '../web/lib/markers.js';
import { defaults, v } from '../web/lib/settings.js';

const S = defaults();
const cfg = (p) => v(S, p);
console.log('shipped default mrk.labelSide =', JSON.stringify(v(S, 'mrk.labelSide')));

const bars = [];
let t = Date.UTC(2026, 5, 1);
let px = 64000;
for (let i = 0; i < 900; i++) {
  px += Math.sin(i / 11) * 40;
  const cells = [];
  for (let k = -4; k <= 4; k++) cells.push({ price: Math.round((px + k * 10) / 10) * 10, bidVol: 100 + k * 3, askVol: 120 - k * 2, trades: 5 });
  cells.sort((a, b) => b.price - a.price);
  bars.push({ timeStart: t, open: px, close: px + 3, high: cells[0].price + 10, low: cells[8].price, delta: 5, cells });
  t += 3_600_000;
}

S.mrk.fields.labelSide.value = 'Last candle';
const mcfg = buildMarkerConfig(cfg, 10, 'monospace');
console.log('mcfg.labelSide =', JSON.stringify(mcfg.labelSide));
console.log('resolvePos(Default, mcfg.labelSide) =', JSON.stringify(resolvePos('Default', mcfg.labelSide, 'Above the line')));

const rects = [];
const texts = [];
const segs = [];
const ctx = new Proxy({}, {
  get(_, k) {
    if (k === 'measureText') return (s) => ({ width: 40 + String(s).length * 6, actualBoundingBoxAscent: 8 });
    if (['globalAlpha', 'fillStyle', 'strokeStyle', 'lineWidth', 'font', 'textAlign', 'lineDashOffset'].includes(k)) return 1;
    return (...a) => {
      if (k === 'fillRect' || k === 'roundRect') rects.push({ x: a[0], y: a[1], w: a[2], h: a[3] });
      if (k === 'fillText') texts.push({ text: a[0], x: a[1], y: a[2] });
      if (k === 'moveTo') segs.push([a[0], a[1]]);
      if (k === 'lineTo') segs.push([a[0], a[1]]);
    };
  },
  set() { return true; },
});

const geom = { yOf: (p) => 700 - ((p - 60000) / 8000) * 700, barsW: 1200, plotW: 1200, clipTop: 0, clipBottom: 700, lastX: 700, dpr: 1, legendW: 0, legendH: 0 };
const levels = periodLevels(bars, { valueAreaCount: 0.68, valueAreaPct: 0.68, tickSize: 10, rawPoc: mcfg.rawPoc });
drawMarkers(ctx, levels, geom, mcfg);

const boxes = rects.filter((r) => r.w > 40 && r.h > 8 && r.h < 60);
console.log('plate-ish boxes (x..x+w):');
for (const b of boxes.slice(0, 12)) console.log('  ', b.x, '..', b.x + b.w, ' y', b.y);
console.log('texts (x = plate left + PAD_X):');
for (const tt of texts.slice(0, 12)) console.log('  ', JSON.stringify(tt.text), '@ x', tt.x);
const dashYs = segs.filter((p) => p[1] > 10 && p[1] < 690).map((p) => p[0]);
console.log('dash segment x range:', dashYs.length ? Math.min(...dashYs) : '-', '..', dashYs.length ? Math.max(...dashYs) : '-');
console.log('expected plate right edge = lastX = 700 (the tip). Axis-standoff answer would be ~1188.');
