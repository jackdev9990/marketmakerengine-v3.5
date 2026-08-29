/* REKT bubbles: every option, plus the degenerate inputs a live feed actually produces. */
import { drawRekt, buildRektConfig } from '../../web/lib/rekt.js';
import { defaults, v } from '../../web/lib/settings.js';

const S = defaults();
const cfg = (p) => v(S, p);
S.rekt.fields.show.value = true;

const t0 = Date.UTC(2026, 7, 18);
const list = Array.from({ length: 120 }, (_, i) => ({
  ts: t0 + i * 60_000,
  price: 64000 + Math.sin(i / 4) * 250,
  size: 1000 + i * 37,
  usd: 20_000 + (i % 25) * 180_000,
  side: i % 3 ? 'long' : 'short',
}));

let ops = 0;
const ctx = new Proxy({}, {
  get(_, k) {
    if (k === 'measureText') return () => ({ width: 34 });
    if (['globalAlpha','fillStyle','strokeStyle','lineWidth','font','textAlign'].includes(k)) return 1;
    return (...a) => {
      for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(`non-finite to ${String(k)}: ${a}`);
      if (['fillRect','fillText','stroke','fill'].includes(k)) ops++;
    };
  },
  set() { return true; },
});
const geom = {
  yOf: (p) => 700 - ((p - 63000) / 3000) * 700,
  xOfTime: (ms) => (ms - t0) / 60_000 * 9,
  priceAt: () => 64100,
  barsW: 1100, clipTop: 0, clipBottom: 700,
};

let checked = 0, failed = 0;
const check = (name, fn, min = 1) => {
  const before = ops;
  try { fn(); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); return; }
  checked++;
  if (ops - before < min) { failed++; console.log(`DREW ${ops - before} ops, expected >= ${min}: ${name}`); }
};

for (const mapLast of [true, false]) {
  S.rekt.fields.mapToLastPrice.value = mapLast;
  for (const auto of [true, false]) {
    S.rekt.fields.circleAutoSize.value = auto;
    for (const box of [true, false]) {
      S.rekt.fields.boxBehindText.value = box;
      for (const shortNum of [true, false]) {
        S.rekt.fields.shortNumbers.value = shortNum;
        check(`rekt/map=${mapLast}/auto=${auto}/box=${box}/short=${shortNum}`, () =>
          drawRekt(ctx, list, geom, buildRektConfig(cfg, 'monospace')), 20);
      }
    }
  }
}

/* The threshold has to actually remove prints, not just be read. */
S.rekt.fields.hideOrdersLessThan.value = 10_000_000;
const before = ops;
drawRekt(ctx, list, geom, buildRektConfig(cfg, 'monospace'));
checked++;
if (ops !== before) { failed++; console.log('threshold did not filter: still drew'); }
S.rekt.fields.hideOrdersLessThan.value = 0;

/* Empty and off-screen feeds must not throw. */
for (const bad of [[], null, undefined, [{ ts: NaN, price: 1, usd: 1, side: 'long' }]]) {
  try { drawRekt(ctx, bad, geom, buildRektConfig(cfg, 'monospace')); checked++; }
  catch (e) { failed++; console.log(`FAIL degenerate: ${e.message}`); }
}

console.log(`\n${checked} rekt render paths, ${failed} failing, ${ops} ops`);
process.exitCode = failed ? 1 : 0;
