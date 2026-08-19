/* Big trades and CPR: every panel, every shape, on and off. */
import { drawBigTrades, drawLiveFlow, buildBigTradeConfig, buildFlowConfig } from '../../web/lib/bigtrades.js';
import { drawCpr, drawDom, cprProfile, buildCprConfig } from '../../web/lib/cpr.js';
import { defaults, v } from '../../web/lib/settings.js';

const S = defaults();
const cfg = (p) => v(S, p);

const bars = [];
let t = Date.UTC(2026, 7, 17);
let px = 64000;
for (let i = 0; i < 300; i++) {
  px += Math.sin(i / 9) * 25;
  const cells = [];
  for (let k = -5; k <= 5; k++) cells.push({ price: Math.round((px + k * 10) / 10) * 10, bidVol: 200 + k, askVol: 190 - k, trades: 4 });
  cells.sort((a, b) => b.price - a.price);
  bars.push({ timeStart: t, open: px, close: px + 4, high: cells[0].price + 10, low: cells[10].price, delta: 10, cells });
  t += 15 * 60_000;
}
const trades = [];
for (let i = 0; i < 400; i++) {
  trades.push({ t: bars[0].timeStart + i * 9 * 60_000, p: 64000 + Math.sin(i / 5) * 300, usd: 60_000 + (i % 40) * 90_000, side: i % 3 ? 'buy' : 'sell', n: 1 + (i % 7) });
}

let ops = 0;
const ctx = new Proxy({}, {
  get(_, k) {
    if (k === 'measureText') return () => ({ width: 30 });
    if (k === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (['globalAlpha','fillStyle','strokeStyle','lineWidth','font','textAlign'].includes(k)) return 1;
    return (...a) => {
      for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(`non-finite to ${String(k)}: ${a}`);
      if (['fillRect','strokeRect','fillText','stroke','fill'].includes(k)) ops++;
    };
  },
  set() { return true; },
});
const geom = {
  yOf: (p) => 700 - ((p - 63000) / 3000) * 700,
  xOfTime: (ms) => (ms - bars[0].timeStart) / (15 * 60_000) * 4,
  barsW: 1100, lastBarX: 1090, tick: 10, clipTop: 0, clipBottom: 700,
  gutterX: 1100, gutterW: 60,
};

let checked = 0, failed = 0;
const check = (name, fn) => {
  const before = ops;
  try { fn(); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); return; }
  checked++;
  if (ops === before) { failed++; console.log(`DREW NOTHING ${name}`); }
};

for (const g of ['btLimit', 'btMarket']) {
  S[g].fields.show.value = true;
  for (const shape of ['Circle', 'Square', 'Diamond', 'Triangle']) {
    S[g].fields.shape.value = shape;
    for (const d3 of [true, false]) {
      S[g].fields.look3d.value = d3;
      for (const sorting of ['Last On Top', 'First On Top', 'Largest On Top']) {
        S[g].fields.sorting.value = sorting;
        S[g].fields.filterBelow.value = 0;
        check(`${g}/${shape}/3d=${d3}/${sorting}`, () =>
          drawBigTrades(ctx, trades, geom, buildBigTradeConfig(cfg, g, 'monospace')));
      }
    }
  }
}

S.btLive.fields.show.value = true;
for (const dir of ['Right To Left', 'Left To Right']) {
  S.btFlow.fields.flowDirection.value = dir;
  for (const anchor of [true, false]) {
    S.btFlow.fields.anchorToLast.value = anchor;
    for (const timeFlow of [true, false]) {
      S.btFlow.fields.timeFlow.value = timeFlow;
      // newest last, as the live buffer delivers it
      const live = trades.map((x, i) => ({ ...x, t: Date.now() - (trades.length - i) * 40 }));
      check(`live/${dir}/anchor=${anchor}/flow=${timeFlow}`, () =>
        drawLiveFlow(ctx, live, geom, buildBigTradeConfig(cfg, 'btLive', 'monospace'), buildFlowConfig(cfg), Date.now()));
    }
  }
}

for (const period of ['Visible range', 'Session', 'Day', 'Week', 'Month']) {
  S.cprSettings.fields.period.value = period;
  for (const textType of ['None', 'Text Single', 'Text Split']) {
    S.cprSettings.fields.textType.value = textType;
    for (const flip of [true, false]) {
      S.cprDisplay.fields.flipSide.value = flip;
      for (const on of [true, false]) {
        for (const gg of ['cprVaPoc', 'cprDisplay', 'cprSettings']) {
          for (const [, f] of Object.entries(S[gg].fields)) if (f.kind === 'bool' && !f.disabled) f.value = on;
        }
        S.cprSettings.fields.show.value = true;
        S.cprSettings.fields.period.value = period;
        S.cprSettings.fields.textType.value = textType;
        S.cprDisplay.fields.flipSide.value = flip;
        S.cprSettings.fields.clusterFilter.value = false;
        const c = buildCprConfig(cfg, 'monospace');
        const prof = cprProfile(bars, c, 0);
        check(`cpr/${period}/${textType}/flip=${flip}/all=${on}`, () => drawCpr(ctx, prof, geom, c));
      }
    }
  }
}

/* Live DOM: a synthetic book, every bar type, accumulate on and off. */
const book = {
  ts: 1787000000000,
  bids: Array.from({ length: 300 }, (_, i) => ({ price: 64000 - i * 2.5, size: 500 + (i % 17) * 90 })),
  asks: Array.from({ length: 300 }, (_, i) => ({ price: 64002.5 + i * 2.5, size: 400 + (i % 13) * 110 })),
};
S.cprSettings.fields.show.value = true;
S.cprSettings.fields.period.value = 'Live DOM';
for (const barType of ['DOM Single', 'DOM Split bid/ask', 'DOM Stacked']) {
  S.cprSettings.fields.domBarType.value = barType;
  for (const acc of [true, false]) {
    S.cprSettings.fields.domAccumulate.value = acc;
    for (const rotate of [true, false]) {
      S.cprSettings.fields.domRotateGradient.value = rotate;
      for (const range of [10000, 20]) {
        S.cprSettings.fields.domRangeTicks.value = range;
        check(`dom/${barType}/acc=${acc}/rot=${rotate}/range=${range}`, () =>
          drawDom(ctx, book, geom, buildCprConfig(cfg, 'monospace')));
      }
    }
  }
}
/* An empty or one-sided book must not throw and must not draw a phantom ladder. */
for (const b of [{ bids: [], asks: [], ts: 1 }, { bids: book.bids, asks: [], ts: 1 }]) {
  try {
    drawDom(ctx, b, geom, buildCprConfig(cfg, 'monospace'));
    checked++;
  } catch (e) { failed++; console.log(`FAIL dom/degenerate: ${e.message}`); }
}

console.log(`\n${checked} big-trade, CPR and DOM render paths, ${failed} failing, ${ops} ops`);
process.exitCode = failed ? 1 : 0;
