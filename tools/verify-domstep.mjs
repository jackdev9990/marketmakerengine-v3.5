/* THE LADDER'S ROW SIZE HAS TO BE A NUMBER YOU CAN READ DOWN A COLUMN.
 *
 * A book is a table of prices with a constant gap between them, and the gap is the whole reading:
 * the eye counts rows, not values. Print those prices to too few decimals and the constant gap
 * becomes 78,685 / 78,683 / 78,680 / 78,678 - two, three, two, three - which is a ladder that
 * looks broken while being perfectly correct underneath. It shipped that way on 2026-08-25,
 * because the rule was "a dollar or more prints whole" and the auto sizer had chosen two and a
 * half.
 *
 * So this holds the arithmetic to its word, over every rung the stepper offers against every tick
 * this product has met:
 *
 *   1. the printed step IS the step - no rounding, in either direction;
 *   2. consecutive rows differ by exactly the step once printed, which is the thing the reader
 *      actually checks;
 *   3. the stepper's rungs are strictly increasing and each one is reachable from its neighbours,
 *      so minus and plus always move by exactly one.
 */
import { STEP_MULTS, nearestStepIndex, stepDecimals, GROUP_OPTIONS } from '../web/lib/dom-ranges.js';

let bad = 0;
const fail = (m) => { console.log(`  FAIL  ${m}`); bad++; };
const ok = (m) => console.log(`   ok   ${m}`);

/* Every tick this build has actually been pointed at: bybit inverse and linear, hyperliquid's
   coarse and fine coins, and a cent-priced one. */
const TICKS = [0.0001, 0.001, 0.01, 0.1, 0.5, 1, 5];

let cases = 0;
for (const tick of TICKS) {
  for (const m of STEP_MULTS) {
    const step = tick * m;
    const dp = stepDecimals(step);
    cases++;
    /* 1. the number printed on the stepper is the row size, exactly. */
    if (Math.abs(Number(step.toFixed(dp)) - step) > 1e-9) {
      fail(`tick ${tick} x${m}: a ${step} row prints as ${step.toFixed(dp)}`);
      continue;
    }
    /* 2. and twenty rows down the column, every gap is still the same. */
    const base = Math.floor(78_000 / step) * step;
    let prevShown = null;
    for (let i = 0; i < 20; i++) {
      const p = base - i * step;
      const shown = Number(p.toFixed(dp));
      if (prevShown != null && Math.abs(prevShown - shown - step) > 1e-9) {
        fail(`tick ${tick} x${m}: rows print ${prevShown} then ${shown}, a gap of ${(prevShown - shown).toFixed(dp)} not ${step}`);
        break;
      }
      prevShown = shown;
    }
  }
}
if (!bad) ok(`${cases} row sizes print to their own precision, and every gap down the column matches`);

/* 3. The stepper: one press, one rung. */
for (let i = 0; i < STEP_MULTS.length; i++) {
  if (i && STEP_MULTS[i] <= STEP_MULTS[i - 1]) fail(`the rungs are not increasing at x${STEP_MULTS[i]}`);
  if (nearestStepIndex(STEP_MULTS[i]) !== i) fail(`x${STEP_MULTS[i]} does not find itself on the ladder`);
}
if (!bad) ok(`${STEP_MULTS.length} rungs, each its own nearest`);

/* The two answers that are not a number still have to be offered, and exactly once. */
for (const word of ['Auto', 'Fit', 'Chart']) {
  if (GROUP_OPTIONS.filter((o) => o === word).length !== 1) fail(`${word} is not offered exactly once`);
}
if (!bad) ok('Auto, Fit and Chart are each offered once');

console.log(bad ? `\n${bad} row-size problem(s)` : '\nthe row size reads as the number it is');
process.exit(bad ? 1 : 0);
