/* Markers: every period, every level, on and off, against a counting canvas stub. */
import { periodLevels } from '../../web/lib/levels.js';
import { drawMarkers, drawLastPrice, buildMarkerConfig } from '../../web/lib/markers.js';
import { defaults, v } from '../../web/lib/settings.js';

const S = defaults();
const cfg = (p) => v(S, p);

const bars = [];
let t = Date.UTC(2026, 5, 1);
let px = 64000;
for (let i = 0; i < 900; i++) {           // ~ two months of 1h bars
  px += Math.sin(i / 11) * 40;
  const cells = [];
  for (let k = -4; k <= 4; k++) {
    cells.push({ price: Math.round((px + k * 10) / 10) * 10, bidVol: 100 + k * 3, askVol: 120 - k * 2, trades: 5 });
  }
  cells.sort((a, b) => b.price - a.price);
  bars.push({ timeStart: t, open: px, close: px + 3, high: cells[0].price + 10, low: cells[8].price, delta: 5, cells });
  t += 3_600_000;
}

let ops = 0;
const ctx = new Proxy({}, {
  get(_, k) {
    if (k === 'measureText') return () => ({ width: 40 });
    if (['globalAlpha','fillStyle','strokeStyle','lineWidth','font','textAlign'].includes(k)) return 1;
    return (...a) => {
      for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(`non-finite to ${String(k)}: ${a}`);
      if (['fillRect','strokeRect','fillText','stroke','fill'].includes(k)) ops++;
    };
  },
  set() { return true; },
});
const geom = { yOf: (p) => 700 - ((p - 60000) / 8000) * 700, barsW: 1200, clipTop: 0, clipBottom: 700 };

const GROUPS = ['mrkDay','mrkPrevDay','mrkWeek','mrkPrevWeek','mrkMonth','mrkPrevMonth'];
const LEVELS = ['open','high','low','close','vwap','eq','poc','vah','val'];
let checked = 0, failed = 0;

for (const g of GROUPS) {
  for (const lv of LEVELS) {
    // isolate: only this period, only this level
    for (const gg of GROUPS) {
      S[gg].fields.enable.value = gg === g;
      for (const l of LEVELS) S[gg].fields[l].value = gg === g && l === lv;
    }
    for (const bordered of [true, false]) {
      S[g].fields.labelsBordered.value = bordered;
      S[g].fields.prices.value = bordered;
      const mcfg = buildMarkerConfig(cfg, 10, 'monospace');
      const levels = periodLevels(bars, { valueAreaPct: 0.68, tickSize: 10, rawPoc: mcfg.rawPoc });
      const before = ops;
      try {
        drawMarkers(ctx, levels, geom, mcfg);
        drawLastPrice(ctx, bars[bars.length - 1].close, geom, mcfg);
      } catch (e) { failed++; console.log(`FAIL ${g}.${lv}: ${e.message}`); continue; }
      checked++;
      if (ops === before) { failed++; console.log(`DREW NOTHING ${g}.${lv} bordered=${bordered}`); }
    }
  }
}
// raw POC path and tick sync
for (const which of ['daily','weekly','monthly']) {
  S.mrk.fields[`${which}RawPoc`].value = true;
  S.mrk.fields[`${which}TickSync`].value = true;
}
for (const g of GROUPS) { S[g].fields.enable.value = true; for (const l of LEVELS) S[g].fields[l].value = true; }
const mcfg = buildMarkerConfig(cfg, 10, 'monospace');
const before = ops;
drawMarkers(ctx, periodLevels(bars, { valueAreaPct: 0.68, tickSize: 10, rawPoc: mcfg.rawPoc }), geom, mcfg);
checked++;
if (ops === before) { failed++; console.log('DREW NOTHING all-on'); }

console.log(`\n${checked} marker render paths, ${failed} failing, ${ops} ops`);
process.exitCode = failed ? 1 : 0;
