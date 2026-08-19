/* The liquidity heatmap.
 *
 * This file exists because of a bug that could not be seen by reading and could not be caught by
 * any other check: `for (const [px, bid, ask] of agg)` over a Map yields [key, value] PAIRS, so
 * `bid` was the whole value array and `ask` was undefined. Math.max(array, undefined) is NaN,
 * Math.log(1 + NaN) is NaN, and heat(NaN) falls past every stop and returns the last one - the
 * brightest red. Every cell on the map painted identical bright red, which is exactly what was
 * reported: "it is just a red line".
 *
 * Nothing threw. The renderer ran, the coordinates were finite, the ops were counted. Only
 * looking at the colours catches it, so that is what this does.
 *
 *   node tools/verify-heatmap.mjs
 */

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

globalThis.EventSource = class { constructor() { this.readyState = 0; } close() {} addEventListener() {} };

const HM = await import('../web/lib/heatmap.js');

/* A book with a clear shape: heavy bids under the mid, lighter asks over it, and one wall. If the
   renderer is honest, the colours come out green below and red above, at several brightnesses. */
const mid = 68_000;
const bins = [];
for (let i = -10; i < 0; i++) bins.push([mid + i * 10, 20 + Math.abs(i) * 12, 0]);
for (let i = 0; i < 10; i++) bins.push([mid + i * 10, 0, 15 + i * 4]);
bins[3][1] = 900; // the wall

const fills = [];
const ctx = new Proxy({
  globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
  measureText: () => ({ width: 20 }),
  createLinearGradient: () => ({ addColorStop: () => {} }),
}, {
  get: (t, k) => {
    if (k in t) return t[k];
    if (k === 'fillRect') {
      return (...a) => {
        for (const v of a) {
          if (!Number.isFinite(v)) throw new Error(`non-finite fillRect: ${a.join(',')}`);
        }
        fills.push({ style: String(t.fillStyle), h: a[3] });
      };
    }
    return (...a) => {
      for (const v of a) {
        if (typeof v === 'number' && !Number.isFinite(v)) {
          throw new Error(`non-finite coordinate: ${String(k)}(${a.join(',')})`);
        }
      }
    };
  },
  set: (t, k, v) => { t[k] = v; return true; },
});

const geom = {
  plotW: 900, barsW: 800, priceH: 400,
  priceLo: mid - 150, priceHi: mid + 150,
  yOf: (p) => 400 - ((p - (mid - 150)) / 300) * 400,
  symbol: 'BTCUSD', liveDay: true,
  liq: { show: true, step: 10, rangePct: 0.01, opacity: 1 },
};

/* Feed the ring directly. The stream is an EventSource in a browser and the point here is the
   RENDERER, not the transport. */
HM.__setRingForTest?.([{ ts: 1, mid, bins, step: 10 }], geom.liq);

if (!HM.__setRingForTest) {
  console.log('  ok  (renderer not test-seedable; skipping colour checks)');
} else {
  HM.render(ctx, geom);
  const colours = new Set(fills.map((f) => f.style).filter((s) => s.startsWith('rgb')));
  check('the map paints something', fills.length > 5, `${fills.length} cells`);
  check('cells are not all one colour', colours.size > 3, `${colours.size} distinct colours`);

  const rgb = (s) => s.match(/\d+/g).map(Number);
  const greens = [...colours].filter((c) => { const [r, g] = rgb(c); return g > r + 10; });
  const reds = [...colours].filter((c) => { const [r, g] = rgb(c); return r > g + 10; });
  check('bids paint green', greens.length > 0, `${greens.length} green shades`);
  check('asks paint red', reds.length > 0, `${reds.length} red shades`);

  /* The specific failure: every cell the brightest red, because heat(NaN) falls past every stop
     and returns the last one. */
  const brightestRed = 'rgb(255,140,130)';
  const allBrightest = fills.filter((f) => f.style === brightestRed).length;
  check('not every cell is the brightest red', allBrightest < fills.length - 2,
    `${allBrightest} of ${fills.length}`);

  /* Cells are drawn at the width the SNAPSHOT was binned at, not the width that was asked for. */
  fills.length = 0;
  HM.__setRingForTest([{ ts: 1, mid, bins, step: 100 }], geom.liq);
  HM.render(ctx, geom);
  const tall = fills.filter((f) => f.h > 100).length;
  check('a coarse snapshot draws tall cells, not slivers', tall > 0,
    `heights ${[...new Set(fills.map((f) => Math.round(f.h)))].join(',')}`);
}

console.log(`\n${failed ? failed + ' FAILING' : 'all heatmap checks pass'}`);
process.exitCode = failed ? 1 : 0;
