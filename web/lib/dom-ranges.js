/* HOW BIG ONE LADDER ROW IS - the values, and nothing else.
 *
 * These live apart from the ladder that uses them because the SETTINGS TREE needs them, and the
 * settings tree is imported by the Node-side audits. The moment the ladder grew a right-click
 * menu it also grew a path to window.js, which calls addEventListener at module scope - so
 * importing the ladder to read one array took the whole audit down with a ReferenceError in a
 * file nothing had touched.
 *
 * A module that exists to be read by both a browser and a build tool must not drag a document
 * behind it. Constants have no dependencies; that is most of what makes them constants.
 *
 * THE UNIT IS THE PRICE STEP, and that was the whole complaint about this panel.
 *
 * It used to be a REACH, in per cent: you asked for "±1%" and the row size fell out of it. No
 * order book anywhere is operated that way. Bybit's control is a dropdown reading 0.1 / 1 / 10 /
 * 50 / 100; Binance's is 0.01 upward; OKX's is a minus/plus stepper with 0.1 between the arrows;
 * Exocharts' DOM groups by a tick multiple. Every one of them names the size of a row, in the
 * currency prices are quoted in, and lets the reach be whatever the column happens to be tall
 * enough to hold - which is the answer to "how far does it reach" that cannot be wrong.
 *
 * So the stored value is a TICK MULTIPLE and the surface shows the price it works out to: on a
 * 0.5-tick contract x2 is "1", x250 is "125". Zero means fit the whole published book into the
 * column, which is the one thing an exchange book cannot do and the reason this panel keeps it.
 */

/* Tick multiples on a 1-2-5 decade ladder, which is what makes the RESULTING prices round: on a
   0.5 tick they come out 0.5, 1, 2.5, 5, 10, 25, 50 ... and on a 0.1 tick 0.1, 0.2, 0.5, 1, 2 -
   the same rungs the exchanges themselves offer. */
export const STEP_MULTS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];

/** The ticks-per-row rung nearest `mult`, so the stepper can start from an auto-chosen size. */
export function nearestStepIndex(mult) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < STEP_MULTS.length; i++) {
    const d = Math.abs(Math.log(STEP_MULTS[i] / Math.max(mult, 1e-9)));
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/* What the settings dialog offers, as static strings - the price a multiple works out to depends
   on the instrument, so the tree can only carry the multiple and the toolbar resolves it. `Fit`
   sizes the row so the whole published book lands in the column; `Chart` takes the chart's own
   tick, so one ladder row is one footprint row and the two can be read against each other. */
export const GROUP_OPTIONS = ['Auto', 'Fit', 'Chart', ...STEP_MULTS.map((m) => `x${m}`)];

/* THE DECIMALS A ROW SIZE IS PRINTED TO, taken from the size ITSELF.
 *
 * The old rule was "anything a dollar or more prints whole", and it made a correct ladder look
 * broken: a 2.5-wide row printed 78,685 / 78,683 / 78,680 / 78,678 - a column of uneven gaps,
 * the one thing a price ladder must never show - and the stepper above it read "3" for a row
 * that is two and a half. It was wrong under a dollar too: a 0.25 row rounded to one decimal and
 * printed the same price twice running.
 *
 * A row size is a number off a list, so the answer is the shortest form that still IS that
 * number. It lives here rather than in the ladder because it is arithmetic with no document
 * behind it - which is what lets `npm run verify:domstep` hold it to its word.
 */
export function stepDecimals(s) {
  for (let d = 0; d <= 6; d++) if (Math.abs(s - Number(s.toFixed(d))) < 1e-9) return d;
  return 6;
}
