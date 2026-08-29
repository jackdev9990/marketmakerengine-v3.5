import { tpo } from '../../web/lib/profile.js';
import { drawTpoSessions, buildTpoConfig } from '../../web/lib/tpo-render.js';
import { defaults } from '../../web/lib/settings.js';
import { v } from '../../web/lib/settings.js';

const S = defaults();
const cfg = (p) => v(S, p);

// two synthetic days of 5m bars with cells
const bars = [];
let t = Date.UTC(2026, 7, 17, 0, 0);
let px = 64000;
for (let i = 0; i < 480; i++) {
  px += Math.sin(i / 7) * 12 + (i % 13 === 0 ? 30 : -5);
  const cells = [];
  for (let k = -6; k <= 6; k++) {
    const price = Math.round((px + k * 10) / 10) * 10;
    cells.push({ price, bidVol: Math.abs(Math.sin(i + k)) * 900 + 5, askVol: Math.abs(Math.cos(i - k)) * 900 + 5, trades: 3 + (k + 6) });
  }
  cells.sort((a, b) => b.price - a.price);
  const hi = cells[0].price + 10, lo = cells[cells.length - 1].price;
  bars.push({ timeStart: t, open: px, close: px + 5, high: hi, low: lo, delta: 10, cells });
  t += 5 * 60_000;
}

let ops = 0;
const ctx = new Proxy({}, {
  get(_, k) {
    if (k === 'canvas') return { width: 1200, height: 700 };
    if (['globalAlpha','fillStyle','strokeStyle','lineWidth','font','textAlign','textBaseline'].includes(k)) return 1;
    // a real 2D context answers measureText with a TextMetrics; the stub owes callers the same shape
    if (k === 'measureText') return (t) => ({ width: String(t).length * 6 });
    return (...a) => {
      for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(`non-finite arg to ${String(k)}: ${a.join(',')}`);
      if (['fillRect','strokeRect','fillText','stroke','fill'].includes(k)) ops++;
    };
  },
  set() { return true; },
});

const geom = {
  yOf: (p) => 700 - ((p - 63000) / 3000) * 700,
  barX: (i) => i * 3 + 1.5,
  barW: 3, barsW: 1400, tick: 10, clipTop: 0, clipBottom: 700,
};

const modes = ['TPO Mono Color', 'TPO VA Color', 'TPO Session Color', 'TPO HeatMap', 'TPO Volume Grade'];
const letterModes = ['TPO Letters VA Color', 'TPO Letters Mono Color', 'TPO Letters Session Color', 'TPO Letters HeatMap'];
const splits = ['Session', 'UTC+00', 'Week', 'Month'];

let checked = 0, failed = 0;
const setAll = (on) => {
  for (const g of ['tpoSingle','tpoTails','tpoPoor','tpoIb','tpoVp','tpoMp','tpoMp2','tpoVa','tpoPoc','tpoSess','tpoSet']) {
    for (const [k, f] of Object.entries(S[g].fields)) if (f.kind === 'bool' && !f.disabled) f.value = on;
  }
};

for (const on of [false, true]) {
  setAll(on);
  for (const split of splits) {
    S.tpo.fields.splitBy.value = split;
    for (const m of modes) {
      S.tpoBlocks.fields.colorMode.value = m;
      for (const lm of letterModes) {
        S.tpoBlocks.fields.letterColorMode.value = lm;
        for (const letters of [true, false]) {
          S.tpoBlocks.fields.showLetters.value = letters;
          const model = tpo(bars, {
            periodMs: 30 * 60_000, splitBy: split, tickSize: 10,
            ticksPerBar: cfg('tpoSet.ticksPerBarMult'), valueAreaPct: 0.68,
            useVolumeForVa: cfg('tpoVa.useVolumeForVa'), ibCandles: cfg('tpoIb.candles'),
            singleMinRows: 1, buyTailMinRows: 1, sellTailMinRows: 1,
            poorHighMinBlocks: 2, poorLowMinBlocks: 2,
          });
          const before = ops;
          try {
            drawTpoSessions(ctx, model, geom, buildTpoConfig(cfg, 'monospace'));
          } catch (e) {
            failed++; console.log(`FAIL ${split}/${m}/${lm}/letters=${letters}: ${e.message}`); continue;
          }
          checked++;
          if (on && ops === before) { failed++; console.log(`DREW NOTHING ${split}/${m}/${lm}`); }
        }
      }
    }
  }
}
console.log(`\n${checked} TPO render paths, ${failed} failing, ${ops} total ops`);
process.exitCode = failed ? 1 : 0;
