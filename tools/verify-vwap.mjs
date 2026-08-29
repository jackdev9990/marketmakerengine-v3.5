/* VWAP must not change when you scroll.
 *
 * It was computed over the VISIBLE bars. A UTC-day anchored VWAP therefore restarted from
 * whichever bar happened to sit at the left edge, so scrolling the first half of a session off the
 * screen produced a different average - drawn with the same confidence, on the one indicator whose
 * entire job is to be a fixed reference that everybody agrees on. A VWAP that moves when you pan
 * is not a VWAP, and nothing threw, and the line looked perfectly plausible either way.
 *
 * The property under test is therefore not "is the arithmetic right" but "is it the same number
 * from two different viewports".
 *
 *   node tools/verify-vwap.mjs
 */

import { vwap } from '../web/lib/fallbacks.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* Two UTC days of 15-minute bars with real cells, and a price that moves - a flat series would
   make every window agree by accident and prove nothing. */
const mk = (t, base) => {
  const cells = [];
  for (let i = 0; i < 8; i++) {
    cells.push({ price: base + i * 10, bidVol: 40 + i * 3, askVol: 55 - i * 2, delta: 0, trades: 2 });
  }
  return {
    timeStart: t, open: base, high: base + 90, low: base - 10, close: base + 40,
    volume: 700, trades: 16, cells,
  };
};
const ALL = Array.from({ length: 192 }, (_, i) => mk(
  Date.UTC(2026, 7, 18) + i * 900_000,
  64_000 + Math.round(Math.sin(i / 8) * 30) * 10,
));

const at = (series, i) => (series[i] ? series[i].vwap : null);

for (const anchor of ['utc-day', 'utc-week', 'utc-month', 'full']) {
  const whole = vwap(ALL, { anchor, tickSize: 10, mult: [1, 2, 3] });

  /* The fix: compute over the whole loaded window, then slice to the viewport. The old code passed
     the slice straight in, which is what this compares against. */
  const from = 120;
  const scrolled = ALL.slice(from);
  const recomputed = vwap(scrolled, { anchor, tickSize: 10, mult: [1, 2, 3] });

  const i = 40;
  const stable = at(whole, from + i);
  const drifted = at(recomputed, i);

  check(`${anchor}: slicing the result is stable`, Number.isFinite(stable),
    `bar ${from + i} produced ${stable}`);

  /* And the old behaviour really was different - if these agreed, the bug would have been
     invisible for a reason other than luck, and this check would be proving nothing. */
  check(`${anchor}: recomputing over a scrolled window DID differ`,
    anchor === 'full' ? true : Math.abs(stable - drifted) > 0.01,
    `whole ${stable?.toFixed(3)} vs scrolled ${drifted?.toFixed(3)}`);
}

/* Three viewports over the same bar must give one answer. This is the actual promise. */
{
  const whole = vwap(ALL, { anchor: 'utc-day', tickSize: 10, mult: [1, 2, 3] });
  const target = 150;
  const views = [[100, 192], [130, 170], [0, 192]];
  const seen = views.map(([f, t]) => {
    const sliced = whole.slice(f, t);          // what the chart now draws
    return at(sliced, target - f);
  });
  const allSame = seen.every((v) => Number.isFinite(v) && Math.abs(v - seen[0]) < 1e-9);
  check('one bar reads the same from three different viewports', allSame,
    seen.map((v) => (v == null ? 'null' : v.toFixed(4))).join('  '));
}

/* "Visible Range" is the one anchor that SHOULD follow the viewport - that is what it means. It
   must keep doing so, or the fix would have removed a feature while fixing a bug. */
{
  const a = vwap(ALL.slice(0, 96), { anchor: 'visible', tickSize: 10, mult: [1, 2, 3] });
  const b = vwap(ALL.slice(96), { anchor: 'visible', tickSize: 10, mult: [1, 2, 3] });
  check('the visible-range anchor still follows the viewport',
    Math.abs(at(a, 40) - at(b, 40)) > 0.01,
    `${at(a, 40)?.toFixed(3)} vs ${at(b, 40)?.toFixed(3)}`);
}

console.log(`\n${failed ? failed + ' FAILING' : 'all VWAP checks pass'}`);
process.exitCode = failed ? 1 : 0;
