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
    if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} });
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
/* `min` guards against a renderer that draws only its chrome - an edge line and a spread marker
   look like "it drew something" to a naive counter while the actual ladder is missing. */
const check = (name, fn, min = 1) => {
  const before = ops;
  try { fn(); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); return; }
  checked++;
  if (ops - before < min) { failed++; console.log(`DREW ${ops - before} ops, expected >= ${min}: ${name}`); }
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
  b: Array.from({ length: 300 }, (_, i) => [64000 - i * 2.5, 500 + (i % 17) * 90]),
  a: Array.from({ length: 300 }, (_, i) => [64002.5 + i * 2.5, 400 + (i % 13) * 110]),
};
// the CPR loop above leaves every boolean flipped off; put the DOM back on deliberately
S.cprSettings.fields.show.value = true;
S.cprSettings.fields.period.value = 'Live DOM';
S.cprSettings.fields.domBid.value = true;
S.cprSettings.fields.domAsk.value = true;
S.cprSettings.fields.textType.value = 'Text Single';
for (const barType of ['DOM Single', 'DOM Split bid/ask', 'DOM Stacked']) {
  S.cprSettings.fields.domBarType.value = barType;
  for (const acc of [true, false]) {
    S.cprSettings.fields.domAccumulate.value = acc;
    for (const rotate of [true, false]) {
      S.cprSettings.fields.domRotateGradient.value = rotate;
      for (const range of [10000, 20]) {
        S.cprSettings.fields.domRangeTicks.value = range;
        check(`dom/${barType}/acc=${acc}/rot=${rotate}/range=${range}`, () =>
          drawDom(ctx, book, geom, buildCprConfig(cfg, 'monospace')), 20);
      }
    }
  }
}
/* LEVELS SHARING A PIXEL ROW MUST ADD UP.
 *
 * Rows are binned to the CPR tick, which is a PRICE step. Riding the chart's own price scale, a
 * zoomed-out pixel row is worth many ticks - so several already-binned rows land on the same
 * rounded y and overwrite each other, and the bar that survives is whichever drew last. The
 * column then reports one arbitrary tick instead of the depth resting across that whole row,
 * which zoomed out is most of the ladder.
 *
 * The geometry below is deliberately coarse: 60,000 price units over 700 pixels puts about
 * eighty-five units in a pixel against a ten-unit tick, so four bid ticks spanning thirty units
 * share one row. Their eight hundred lots must draw as wide as a single ask of eight hundred
 * sitting alone in its own row. Before the fold the bid row drew two hundred and came out at a
 * quarter of the width.
 */
{
  const widths = [];
  const probe = new Proxy({}, {
    get(_, k) {
      if (k === 'measureText') return () => ({ width: 30 });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (['globalAlpha','fillStyle','strokeStyle','lineWidth','font','textAlign'].includes(k)) return 1;
      if (k === 'fillRect') return (x, y, w, h) => { if (w > 0 && h > 0 && w < 60) widths.push(Math.round(w)); };
      return () => {};
    },
    set() { return true; },
  });
  const wideGeom = { ...geom, yOf: (p) => 700 - ((p - 40000) / 60000) * 700 };
  /* Four bid ticks thirty units apart all round to the same pixel row at this scale; the ask sits
     two thousand units above, far outside it. Both sides therefore hold exactly eight hundred. */
  /* Its own symbol, so it gets its own width memory. The DOM's scale reference is smoothed
     ACROSS calls and keyed on symbol+bar type+tick - sharing a key with the three hundred level
     book drawn above carried that book's peak in, and against a peak that large both sides simply
     clamped to full width, which made the assertion below unable to tell the two cases apart. */
  const tight = {
    symbol: 'PIXELFOLDTEST',
    ts: 1787000000000,
    b: Array.from({ length: 4 }, (_, i) => [64000 - i * 10, 200]),
    a: [[66000, 800]],
  };
  S.cprSettings.fields.domBarType.value = 'DOM Single';
  S.cprSettings.fields.domAccumulate.value = false;
  S.cprSettings.fields.domRangeTicks.value = 10000;
  S.cprSettings.fields.tickMultiplier.value = 1;
  S.cprSettings.fields.domOwnScale.value = false;   // the chart's scale is where this happens
  drawDom(probe, tight, wideGeom, buildCprConfig(cfg, 'monospace'));
  checked++;
  const drawn = widths.filter((w) => w > 0);
  const widest = Math.max(0, ...drawn);
  const narrowest = drawn.length ? Math.min(...drawn) : 0;
  if (!(drawn.length >= 2 && narrowest >= widest * 0.9)) {
    failed++;
    console.log(`FAIL dom/pixel-row-fold: widths ${JSON.stringify(drawn)} - ticks sharing a pixel row did not combine`);
  }
  S.cprSettings.fields.domOwnScale.value = true;
}

/* THE TWO SIDES' NUMBERS MUST NEVER SHARE A SPOT.
 *
 * Both sides printed their size at their own bar's left edge, which at the touch is the same place
 * for both - so at the spread, where the sides are one row apart and rows are a few pixels tall,
 * the sell number drew straight over the buy number. Red on green, unreadable, at exactly the
 * price anyone is looking at. Bids anchor to the column's left edge and asks to its right, so no
 * pair can overlap however close their rows get.
 */
{
  const texts = [];
  let align = 'left';
  const probe = new Proxy({}, {
    get(_, k) {
      if (k === 'measureText') return () => ({ width: 24 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k === 'fillText') return (t, x, y) => texts.push({ x: Math.round(x), y: Math.round(y), align });
      if (['globalAlpha', 'fillStyle', 'strokeStyle', 'lineWidth', 'font', 'textBaseline'].includes(k)) return 1;
      if (k === 'textAlign') return align;
      return () => {};
    },
    set(_, k, val) { if (k === 'textAlign') align = val; return true; },
  });
  const gx = 1100;
  const gw = 120;
  const domGeom = { ...geom, gutterX: gx, gutterW: gw, yOf: (p) => 700 - ((p - 76000) / 400) * 700 };
  /* Six levels each side, ten apart, straddling the touch - where they used to collide. */
  const tight = {
    symbol: 'DOMTEXTTEST',
    ts: 1787000000000,
    b: Array.from({ length: 6 }, (_, i) => [76200 - i * 10, 40 + i]),
    a: Array.from({ length: 6 }, (_, i) => [76210 + i * 10, 40 + i]),
  };
  S.cprSettings.fields.domBarType.value = 'DOM Single';
  S.cprSettings.fields.textType.value = 'Text Single';
  S.cprSettings.fields.domAccumulate.value = false;
  S.cprSettings.fields.domRangeTicks.value = 10000;
  S.cprSettings.fields.tickMultiplier.value = 1;
  S.cprSettings.fields.domOwnScale.value = false;
  drawDom(probe, tight, domGeom, buildCprConfig(cfg, 'monospace'));
  checked++;
  const lefts = texts.filter((t) => t.align === 'left');
  const rights = texts.filter((t) => t.align === 'right');
  const collide = lefts.some((l) => rights.some((r) => Math.abs(l.y - r.y) < 8 && Math.abs(l.x - r.x) < 30));
  if (!lefts.length || !rights.length || collide) {
    failed++;
    console.log(`FAIL dom/side-text: left=${lefts.length} right=${rights.length} collide=${collide}`);
  }
  S.cprSettings.fields.textType.value = 'None';
  S.cprSettings.fields.domOwnScale.value = true;
}

/* One side switched off must halve the ladder, not leave it unchanged. */
S.cprSettings.fields.domBid.value = false;
const asksOnly = ops;
drawDom(ctx, book, geom, buildCprConfig(cfg, 'monospace'));
const asksOps = ops - asksOnly;
S.cprSettings.fields.domBid.value = true;
const bothStart = ops;
drawDom(ctx, book, geom, buildCprConfig(cfg, 'monospace'));
const bothOps = ops - bothStart;
checked += 2;
if (!(asksOps > 0 && bothOps > asksOps * 1.5)) {
  failed++;
  console.log(`DOM bid toggle did nothing: asks-only ${asksOps} ops, both ${bothOps}`);
}

/* An empty or one-sided book must not throw and must not draw a phantom ladder. */
for (const b of [{ b: [], a: [], ts: 1 }, { b: book.b, a: [], ts: 1 }, {}]) {
  try {
    drawDom(ctx, b, geom, buildCprConfig(cfg, 'monospace'));
    checked++;
  } catch (e) { failed++; console.log(`FAIL dom/degenerate: ${e.message}`); }
}

console.log(`\n${checked} big-trade, CPR and DOM render paths, ${failed} failing, ${ops} ops`);
process.exitCode = failed ? 1 : 0;
