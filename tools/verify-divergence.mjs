/* Delta divergence: it must never throw, and it must find one when one is there.
 *
 * WHY THIS EXISTS. The pivot walk's last index was length - loose, and a pivot at i reads the bar
 * at i + loose - so on its final turn it asked for bars[length] and the test read `.high` of
 * undefined. It only bit with repaint ON, because the no-repaint branch subtracted the extra one
 * that happened to make it safe. So the crash sat behind the second switch of a feature that ships
 * off: turn on Delta divergence, turn off Disable repaint, and draw() threw on every frame from
 * then on - no candles, no axes, nothing. The call in app.js is inside a try now as well, because
 * an indicator that throws must not take the chart with it.
 *
 *   node tools/verify-divergence.mjs
 */
import { deltaDivergence } from '../web/lib/fallbacks.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* A plain series: no divergence intended, just shapes to walk over. */
const flat = (n) => Array.from({ length: n }, (_, i) => ({
  timeStart: i * 60_000, timeEnd: i * 60_000 + 60_000,
  open: 100, high: 100 + (i % 5), low: 99 - (i % 3), close: 100 + (i % 2),
  delta: (i % 7) - 3, cvdClose: i, volume: 10, cells: [],
}));

const MODES = ['D', 'HH-D', 'LH-D', 'LH-CVD'];
let threw = 0;
let combos = 0;
for (const n of [0, 1, 2, 3, 5, 12, 20, 80, 500]) {
  for (const mode of MODES) {
    for (const noRepaint of [true, false]) {
      for (const loose of [1, 2, 3, 9]) {
        combos++;
        try {
          const out = deltaDivergence(flat(n), { mode, loose, lookback: 60, noRepaint });
          if (!out || !Array.isArray(out.perBar) || out.perBar.length !== n) {
            failed++;
            console.log(` FAIL  ${mode} n=${n}: perBar is not one entry per bar`);
          }
        } catch (e) {
          threw++;
          console.log(` FAIL  ${mode} n=${n} loose=${loose} noRepaint=${noRepaint}: ${e.message}`);
        }
      }
    }
  }
}
check(`no shape throws (${combos} combinations of length, mode, repaint and pivot width)`, threw === 0);

/* A price high that is HIGHER than the previous one while delta is LOWER: the textbook bearish
   divergence the HH-D mode names. Built with clear pivots so no threshold argument can hide it. */
const bars = [];
const push = (high, low, delta) => bars.push({
  timeStart: bars.length * 60_000, timeEnd: bars.length * 60_000 + 60_000,
  open: 100, close: 100, high, low, delta, cvdClose: delta, volume: 10, cells: [],
});
for (let i = 0; i < 6; i++) push(100, 90, 0);
push(120, 95, 900);                     // first swing high, strong delta
for (let i = 0; i < 6; i++) push(100, 90, 0);
push(130, 95, 100);                     // higher high, weaker delta - the divergence
for (let i = 0; i < 8; i++) push(100, 90, 0);

const found = deltaDivergence(bars, { mode: 'HH-D', loose: 3, lookback: 120, noRepaint: false });
check('a higher high on weaker delta is found', found.signals.length >= 1,
  `${found.signals.length} signal(s) over ${bars.length} bars`);
check('and it is marked on a bar the pane can tint', found.perBar.some(Boolean),
  `${found.perBar.filter(Boolean).length} marked`);
check('the plain D mode marks a bar that closed down on positive delta',
  deltaDivergence([{ open: 100, close: 99, high: 101, low: 98, delta: 50, cvdClose: 50 },
    { open: 100, close: 101, high: 102, low: 99, delta: -50, cvdClose: 0 }],
  { mode: 'D', noRepaint: false }).perBar.filter(Boolean).length === 2);

console.log(failed ? `\n${failed} failing` : '\ndivergence: no shape throws, and a real one is found');
process.exitCode = failed ? 1 : 0;
