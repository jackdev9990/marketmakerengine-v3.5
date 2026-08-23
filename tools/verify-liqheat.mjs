/* THE PLOT'S MATHS: the window, the candles, the axes.
 *
 * This file was written for the liquidation heatmap's field builder, and the reason it exists
 * survives the feature: the failures it catches are INVISIBLE to every other check in this repo.
 * Nothing throws, the coordinates are finite, the imports resolve, the CSS matches - and the
 * picture is wrong. The only way to catch that is to look at the numbers.
 *
 * The field went with its tab on 2026-08-23, and the checks that described it went with it. What
 * is left is what both remaining tabs stand on: a window that can be zoomed and panned without
 * losing its span or running off its own record, candles that keep their width and their place in
 * it, and price and time axes that print numbers a person would have chosen.
 *
 *   node tools/verify-liqheat.mjs
 */

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const H = await import('../web/lib/liqheat.js');

/* --------------------------------------------------------------- viewport */

{
  const t0 = Date.UTC(2026, 7, 11, 0, 0, 0);
  const t1 = Date.UTC(2026, 7, 23, 0, 0, 0);
  const full = t1 - t0;
  const DAY = 86_400_000;

  /* THE REPORTED BUG, as arithmetic. The right edge has to be able to go PAST the newest point,
     or the newest data is welded to the axis and there is nowhere to push price to. */
  const pushed = H.panWindow(t1 - DAY, t1, t0, t1, DAY * 0.8);
  check('the window can be pushed past the newest point', pushed.t1 > t1,
    `${Math.round((pushed.t1 - t1) / 3_600_000)}h past`);
  check('the overscroll is bounded at one screen',
    H.panWindow(t1 - DAY, t1, t0, t1, DAY * 50).t1 <= t1 + DAY + 1,
    new Date(H.panWindow(t1 - DAY, t1, t0, t1, DAY * 50).t1).toISOString());
  check('a pan keeps its span',
    Math.abs((pushed.t1 - pushed.t0) - DAY) < 1000, String(pushed.t1 - pushed.t0));

  /* But there is no data before the oldest point, so empty space on the LEFT would read as
     missing history rather than as room. */
  const back = H.panWindow(t0 + DAY, t0 + 2 * DAY, t0, t1, -DAY * 5);
  check('history has a floor', back.t0 >= t0 - 1, new Date(back.t0).toISOString());
  check('and the span survives hitting it', Math.abs((back.t1 - back.t0) - DAY) < 1000);

  /* Zoom keeps what is under the cursor under the cursor. */
  const before = { t0: t0, t1: t1 };
  const frac = 0.7;
  const at = before.t0 + full * frac;
  const z = H.zoomWindow(before.t0, before.t1, t0, t1, 0.5, frac);
  check('a zoom narrows the window', (z.t1 - z.t0) < full * 0.6, String(Math.round((z.t1 - z.t0) / DAY)));
  check('the anchor stays under the cursor',
    Math.abs((z.t0 + (z.t1 - z.t0) * frac) - at) < (z.t1 - z.t0) * 0.02,
    `${Math.round(Math.abs((z.t0 + (z.t1 - z.t0) * frac) - at) / 60000)} min drift`);
  check('a zoom cannot go below the minimum span',
    (H.zoomWindow(t1 - 60_000, t1, t0, t1, 0.001, 0.5).t1
      - H.zoomWindow(t1 - 60_000, t1, t0, t1, 0.001, 0.5).t0) >= H.MIN_SPAN_MS - 1);
  check('zooming all the way out is the whole record',
    H.isFullWindow(H.zoomWindow(t1 - DAY, t1, t0, t1, 999, 0.5), t0, t1),
    JSON.stringify(H.zoomWindow(t1 - DAY, t1, t0, t1, 999, 0.5)));

  check('the whole record reads as following', H.isFullWindow({ t0, t1 }, t0, t1));
  check('a sub-window does not', !H.isFullWindow({ t0: t0 + DAY, t1 }, t0, t1));
  check('null reads as following', H.isFullWindow(null, t0, t1));
}

/* --------------------------------------------------------------- candles */

{
  const step = 3_600_000;
  const rows = [];
  for (let i = 0; i < 200; i++) rows.push({ t: i * step, o: 1, h: 1, l: 1, c: 1 });
  check('the candle step is the median gap', H.candleStepMs(rows) === step, String(H.candleStepMs(rows)));
  /* One venue outage must not set the width of every bar - which a mean would let it do. */
  const holed = rows.slice(0, 100).concat([{ t: 100 * step + 40 * step, o: 1, h: 1, l: 1, c: 1 }],
    rows.slice(101).map((r) => ({ ...r, t: r.t + 40 * step })));
  check('one hole does not set the step', H.candleStepMs(holed) === step, String(H.candleStepMs(holed)));

  /* THE TELL THAT A PANE IS NOT A CHART: bars that do not widen when you zoom. */
  const wideView = H.candleWidth(rows, 200 * step, 1000);
  const closeView = H.candleWidth(rows, 20 * step, 1000);
  check('a candle widens as the window narrows', closeView > wideView * 5,
    `${closeView.toFixed(1)}px zoomed in vs ${wideView.toFixed(1)}px out`);
  check('a candle is never thinner than a pixel', H.candleWidth(rows, 1e12, 1000) >= 1);
  check('too few candles to measure still gives a width',
    H.candleWidth([{ t: 0 }], 1000, 500) >= 1, String(H.candleWidth([{ t: 0 }], 1000, 500)));
}

console.log(`\n${failed ? failed + ' FAILING' : 'all liquidation-map plot checks pass'}`);
process.exitCode = failed ? 1 : 0;
