/* The Auto-Markers levels: are they the PERIOD's numbers, and do they say when they are not.
 *
 * This gate exists because the feature failed the only test that matters and nothing noticed. Put
 * beside the reference terminal on the same instrument at the same second, dOpen and pdHigh
 * matched to the cent while mHigh was out by thousands - because the month group held whatever
 * bars the chart had loaded, which on a 15m chart is a week. Six periods went in, four came out,
 * and the four were confident. Every gate in the build was green.
 *
 * So the checks here are the ones a screenshot comparison would have made:
 *
 *   - a month is the month, not the loaded window, and the previous week and month EXIST
 *   - a traded price is never rounded, and a row-grid price is marked as one that may be
 *   - a period missing part of its history reports that, in proportion to what is missing
 *   - the fetch window reaches the earliest day any of the six periods can need
 *   - joining the daily series to the live bars counts no day twice
 *   - every preset names only real fields, and turns off everything it does not name
 *
 *   node tools/verify-levels.mjs
 */

import { periodLevels, markerWindow, mergeMarkerSeries } from '../web/lib/levels.js';
import { buildMarkerConfig, roundTo, partialPeriods } from '../web/lib/markers.js';
import { markerPresetValues, MARKER_PRESETS, MARKER_PERIODS } from '../web/lib/settings-exo.js';
import { defaults } from '../web/lib/settings.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

/* ------------------------------------------------------------------ fixture

 * One bar per hour across two calendar months, with a deliberate shape: each day's price band is
 * driven off the day number, so the month's high and the last week's high are DIFFERENT numbers
 * and a level taken from the wrong group cannot accidentally be right. */

const HOUR = 3_600_000;
const bar = (t, base) => ({
  timeStart: t,
  timeEnd: t + HOUR,
  open: base,
  high: base + 40,
  low: base - 40,
  close: base + 5,
  cells: [
    { price: base - 10, bidVol: 20, askVol: 10, trades: 3 },
    { price: base, bidVol: 100, askVol: 120, trades: 30 },
    { price: base + 10, bidVol: 15, askVol: 25, trades: 4 },
  ],
});

/** Hourly bars over [from, to), priced from the day of the month so every day is distinguishable. */
function series(fromMs, toMs) {
  const out = [];
  for (let t = fromMs; t < toMs; t += HOUR) {
    const d = new Date(t);
    out.push(bar(t, 1000 + d.getUTCDate() * 100 + d.getUTCHours()));
  }
  return out;
}

/* A window ending mid-day on Wednesday 2026-08-19, so "this week" starts Monday the 17th, last
   week is the 10th to the 16th, this month is August and last month is July. */
const NOW = Date.UTC(2026, 7, 19, 12, 0, 0);
const bars = series(Date.UTC(2026, 5, 1), NOW);
const levels = periodLevels(bars, { valueAreaPct: 0.68, tickSize: 10, now: NOW });

const byPrefix = {};
for (const l of levels) (byPrefix[l.prefix] ||= {})[l.level] = l;
const price = (p, k) => byPrefix[p]?.[k]?.price;

/* -------------------------------------------------------- every period exists */

check('all six periods are produced',
  ['d', 'pd', 'w', 'pw', 'm', 'pm'].every((p) => byPrefix[p]),
  `got ${Object.keys(byPrefix).join(', ')}`);

check('the settings tree declares a group per period',
  MARKER_PERIODS.every((p) => defaults()[p.id]),
  MARKER_PERIODS.map((p) => p.id).join(', '));

/* ------------------------------------------------- a month is not a week

 * August's high must come from the 19th (the highest day number in the window) and July's from the
 * 31st - a number the "this week" group has never seen. If the month were the loaded window, mHigh
 * and wHigh would be equal, which is exactly the bug this gate is here for. */

const AUG_19_HIGH = 1000 + 19 * 100 + 11 + 40;   // last hour present on the 19th is 11:00
const JUL_31_HIGH = 1000 + 31 * 100 + 23 + 40;
const JUL_1_OPEN = 1000 + 1 * 100 + 0;

check('this month takes its high from the whole month', near(price('m', 'high'), AUG_19_HIGH),
  `mHigh ${price('m', 'high')}, expected ${AUG_19_HIGH}`);
check('last month is last month, not more of this one', near(price('pm', 'high'), JUL_31_HIGH),
  `pmHigh ${price('pm', 'high')}, expected ${JUL_31_HIGH}`);
check('last month opens on its own first bar', near(price('pm', 'open'), JUL_1_OPEN),
  `pmOpen ${price('pm', 'open')}, expected ${JUL_1_OPEN}`);
check('the month and the week are different numbers',
  !near(price('m', 'low'), price('w', 'low')),
  `mLow ${price('m', 'low')} vs wLow ${price('w', 'low')}`);

/* This week is Monday the 17th onward; last week ended Sunday the 16th. */
check('this week starts on its Monday', near(price('w', 'open'), 1000 + 17 * 100 + 0),
  `wOpen ${price('w', 'open')}`);
check('last week ends on its Sunday', near(price('pw', 'high'), 1000 + 16 * 100 + 23 + 40),
  `pwHigh ${price('pw', 'high')}`);

check('today opens on the first bar of today', near(price('d', 'open'), 1000 + 19 * 100 + 0),
  `dOpen ${price('d', 'open')}`);
check('yesterday is yesterday', near(price('pd', 'high'), 1000 + 18 * 100 + 23 + 40),
  `pdHigh ${price('pd', 'high')}`);

/* EQ is the midpoint of the RANGE, which is the one people most often assume is something else. */
check('EQ is the midpoint of the range, not of open and close',
  near(price('d', 'eq'), (price('d', 'high') + price('d', 'low')) / 2),
  `dEQ ${price('d', 'eq')}`);

/* --------------------------------------------------- exact against derived */

const EXACT = ['open', 'high', 'low', 'close', 'vwap', 'eq'];
const DERIVED = ['poc', 'vah', 'val'];
check('traded prices are marked exact', EXACT.every((k) => byPrefix.d[k]?.exact === true),
  EXACT.map((k) => `${k}=${byPrefix.d[k]?.exact}`).join(' '));
check('row-grid prices are not', DERIVED.every((k) => byPrefix.d[k]?.exact === false),
  DERIVED.map((k) => `${k}=${byPrefix.d[k]?.exact}`).join(' '));

/* The renderer's own rule, exercised rather than trusted: a high must survive a coarse step. The
   day's high is 1000 + 1900 + 11 + 40 = 2951, which a $20 step would move to 2960. */
const step = 20;
check('rounding would move a high, which is why a high is not rounded',
  !near(roundTo(price('d', 'high'), step), price('d', 'high')),
  `roundTo(${price('d', 'high')}, ${step}) = ${roundTo(price('d', 'high'), step)}`);

/* ------------------------------------------------------------- coverage */

check('a whole period reports whole coverage', byPrefix.pd.high.coverage === 1,
  `pd coverage ${byPrefix.pd.high.coverage}`);
check('a developing period is measured against the clock, not its full length',
  byPrefix.d.high.coverage === 1,
  `d coverage ${byPrefix.d.high.coverage} - twelve hours in, twelve hours held`);
check('nothing is flagged when nothing is missing', partialPeriods(levels).size === 0,
  [...partialPeriods(levels)].join(', '));

/* Now punch a hole in yesterday - six hours of it - and it has to show. */
const holed = bars.filter((b) => {
  const d = new Date(b.timeStart);
  return !(d.getUTCDate() === 18 && d.getUTCHours() >= 6 && d.getUTCHours() < 12);
});
const holedLevels = periodLevels(holed, { valueAreaPct: 0.68, tickSize: 10, now: NOW });
const pdCov = holedLevels.find((l) => l.prefix === 'pd').coverage;
check('a period missing six of twenty-four hours reports three quarters', near(pdCov, 0.75, 1e-9),
  `coverage ${pdCov}`);
check('and it is flagged', partialPeriods(holedLevels).has('pd'),
  [...partialPeriods(holedLevels)].join(', '));
check('while the periods that are whole are not flagged',
  !partialPeriods(holedLevels).has('pw'),
  [...partialPeriods(holedLevels)].join(', '));

/* --------------------------------------------------------- fetch window */

{
  /* 2026-11-01 is a Sunday, so the previous week starts on Monday 2026-10-26 - six days BEFORE
     the first of the previous month. A window that stops at the 1st loses that week's open. */
  const w = markerWindow(Date.UTC(2026, 11, 3));
  check('the window reaches the first of the previous month', w.from <= '2026-11-01',
    `from ${w.from}`);
  check('and back to the Monday of the previous week when that is earlier', w.from <= '2026-10-26',
    `from ${w.from}, needs to reach 2026-10-26`);
  check('and it ends on the chart date', w.to === '2026-12-03', `to ${w.to}`);

  const mid = markerWindow(Date.UTC(2026, 7, 19));
  check('a mid-month date still reaches the previous month', mid.from <= '2026-07-01',
    `from ${mid.from}`);
}

/* --------------------------------------------------------------- merge */

{
  const daily = [
    { ...bar(Date.UTC(2026, 7, 17, 0), 3000), timeEnd: Date.UTC(2026, 7, 18) },
    { ...bar(Date.UTC(2026, 7, 18, 0), 4000), timeEnd: Date.UTC(2026, 7, 19) },
  ];
  const intraday = series(Date.UTC(2026, 7, 18), Date.UTC(2026, 7, 18, 6));
  const merged = mergeMarkerSeries(daily, intraday);
  check('the merge drops the daily bar for a day the live bars cover',
    merged.filter((b) => new Date(b.timeStart).getUTCDate() === 18 && b.timeEnd - b.timeStart > HOUR).length === 0,
    `${merged.length} bars out`);
  check('and keeps the days before it', merged.some((b) => b.open === 3000));
  check('and keeps every live bar', merged.filter((b) => b.timeEnd - b.timeStart === HOUR).length === intraday.length);
  check('an empty daily series leaves the live bars alone',
    mergeMarkerSeries([], intraday).length === intraday.length);
  check('and empty live bars leave the daily series alone',
    mergeMarkerSeries(daily, []).length === daily.length);
}

/* -------------------------------------------------------------- presets */

{
  const tree = defaults();
  const allLevels = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
  check('every preset the menu can offer exists',
    MARKER_PRESETS.every((p) => markerPresetValues(p.id)), MARKER_PRESETS.map((p) => p.id).join(', '));
  check('an unknown preset is null, not a silent no-op', markerPresetValues('nope') === null);

  for (const p of MARKER_PRESETS) {
    const values = markerPresetValues(p.id);
    const bad = Object.keys(values).filter((path) => {
      const [g, k] = path.split('.');
      return !tree[g] || !tree[g].fields[k];
    });
    check(`preset "${p.id}" names only real fields`, bad.length === 0, bad.join(', '));
    /* TOTAL, not additive: a preset that only turns things ON leaves whatever the last one did
       underneath it, and the chart after the click is nobody's idea of anything. */
    const covered = MARKER_PERIODS.every((per) => allLevels.every((k) => `${per.id}.${k}` in values));
    check(`preset "${p.id}" decides every level, not just the ones it wants on`, covered);
  }

  const none = markerPresetValues('none');
  check('"clear every level" clears every level',
    Object.entries(none).every(([path, v]) => (path.endsWith('.enable') ? true : v === false)));
  check('and leaves the period switches alone, so a level ticked next is visible at once',
    !Object.keys(none).some((path) => path.endsWith('.enable')));

  const intra = markerPresetValues('intraday');
  check('"day trading" turns the master switch on', intra['markers.show'] === true);
  check('and turns the month off rather than leaving it', intra['mrkMonth.enable'] === false);
  check('and turns today on', intra['mrkDay.enable'] === true);
}

/* ------------------------------------------------- the config the renderer reads */

{
  const tree = defaults();
  const cfg = (path) => {
    const [g, k] = path.split('.');
    return tree[g]?.fields[k]?.value;
  };
  const mcfg = buildMarkerConfig(cfg, 10, 'monospace');
  check('the builder maps all six periods', Object.keys(mcfg.periods).length === 6,
    Object.keys(mcfg.periods).join(', '));
  /* With the sync switches on - the shipped default - the step IS the chart tick, so a level
     already sitting on that grid cannot be moved by the rounding. */
  check('the shipped defaults round grid levels by nothing at all',
    mcfg.periods.d.tickStep === 10,
    `tickStep ${mcfg.periods.d.tickStep} against a chart tick of 10`);
  check('every period carries its nine level switches',
    Object.values(mcfg.periods).every((p) => Object.keys(p.levels).length === 9));
}

console.log(failed ? `\n${failed} check(s) failed` : '\nlevels are the period’s, and say when they are not');
process.exitCode = failed ? 1 : 0;
