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
import { buildMarkerConfig, roundTo, partialPeriods, labelBox, resolvePos, isUnsupported, withheldPeriods,
  chosenLevels } from '../web/lib/markers.js';
import { markerColorFollowers } from '../web/lib/settings-exo.js';
import { markerPresetValues, MARKER_PRESETS, MARKER_PERIODS } from '../web/lib/settings-exo.js';
import { defaults } from '../web/lib/settings.js';
import { POS_VALUES, readPos, posLabel } from '../web/lib/pos-field.js';
import { valueAreaOf } from '../web/lib/profile.js';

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
  /* The rounding applied when a level is DRAWN has to be the grid it was MEASURED on, and only
     the caller knows that - it needs the instrument's finest grid. Handing in the resolver is how
     it says so; without one, the old chart-tick behaviour stands. */
  const measured = buildMarkerConfig(cfg, 10, 'monospace',
    (kind) => ({ day: 1, week: 5, month: 10 }[kind]));
  check('the draw grid is the grid the caller measured on',
    measured.periods.d.tickStep === 1 && measured.periods.w.tickStep === 5
      && measured.periods.m.tickStep === 10,
    `d ${measured.periods.d.tickStep} w ${measured.periods.w.tickStep} m ${measured.periods.m.tickStep}`);
  check('and a caller that names none still gets a usable step', mcfg.periods.d.tickStep > 0);
  check('every period carries its nine level switches',
    Object.values(mcfg.periods).every((p) => Object.keys(p.levels).length === 9));
}

/* ---------------------------------------------------- where a tag sits */

{
  check('every position value is one the widget offers',
    POS_VALUES.length === 7 && POS_VALUES[0] === 'Default');
  check('a real position reads back as a side and an alignment',
    readPos('Left below').side === 'left' && readPos('Left below').align === 'below');
  check('the default reads back as nothing, so the fallback is used',
    readPos('Default') === null && readPos('nonsense') === null);
  check('a position says what it is in words', posLabel('Right on') === 'Right end, on the line');
  check('and the default says it is following', /following/i.test(posLabel('Default')));

  check('an unset level follows the chart-wide side and alignment',
    resolvePos('Default', 'Left end', 'Below the line').side === 'left'
      && resolvePos('Default', 'Left end', 'Below the line').align === 'below');
  check('a level with its own answer keeps it',
    resolvePos('Right on', 'Left end', 'Below the line').side === 'right'
      && resolvePos('Right on', 'Left end', 'Below the line').align === 'on');

  /* Six combinations, ONE geometry. The bordered box, the bare knockout and the text each used to
     compute their own offsets, and they had drifted two pixels apart. */
  const F = { fontSize: 11 };
  const right = labelBox(100, 500, 200, 40, { ...F, labelSide: 'Right end', labelAlign: 'Above the line' });
  const left = labelBox(100, 500, 200, 40, { ...F, labelSide: 'Left end', labelAlign: 'Above the line' });
  /* FLUSH. A tag meets its line and the line meets the axis - no air at either join, which is
     what turned one level into three floating pieces. */
  check('a right-hand tag ends exactly on the line’s right end',
    right.bx + right.bw === 500, `${right.bx}..${right.bx + right.bw}, wanted ..500`);
  /* FLUSH AT THE START (21m, owner: the label "isnt on the utter left edge of the dashed
     line... it looks glitched"; re-confirmed 21z.37, re-confirmed 21z.50). The 21k.5 centring
     put the plate halfway along the dash - neither one end nor the other - which is exactly the
     not-quite-attached look he described. The plate's left edge IS the dash's left edge. */
  check('a left-hand tag sits on the dash’s left end, flush',
    left.bx === 100, `bx ${left.bx}, dash 100..500`);
  const short = labelBox(460, 500, 200, 40, { ...F, labelSide: 'Left end', labelAlign: 'Above the line' });
  check('a dash barely the plate width docks the plate flush at the frame',
    short.bx === 450, `bx ${short.bx} on a dash that clamps to 450..500`);
  check('the two are the same size', left.bw === right.bw && left.bh === right.bh);

  /* LAST CANDLE (21y), RE-ANCHORED (21z.3): cfg.tipX carries the DASH's own left end - the tip
     the 20x fold parks at the column and the plate rides. 21z.64 took the 18px step away (the
     owner: the labels "sit like center of the dash line when they should sit more to the left,
     so it covers the end of the left horizontal ray" - the step left a stub of dash showing
     LEFT of every plate), so the plate sits ON the tip, the same flush answer the 'Left end'
     side gives, and the line is cut at the box: the ray ends under the label. */
  const tip = labelBox(100, 500, 200, 40, { ...F, labelSide: 'Last candle', tipX: 200, labelAlign: 'Above the line' });
  check('a last-candle plate sits ON the line’s own left end, flush',
    tip.bx === 200 && tip.bx + tip.bw === 250, `bx ${tip.bx}..${tip.bx + tip.bw}, tip at 200`);
  const tipDocked = labelBox(100, 500, 200, 40, { ...F, labelSide: 'Last candle', tipX: 900, labelAlign: 'Above the line' });
  check('a last-candle plate past the frame docks at it',
    tipDocked.bx + tipDocked.bw === 500, `bx ${tipDocked.bx}..${tipDocked.bx + tipDocked.bw} on x1 500`);

  const above = labelBox(0, 500, 200, 40, { ...F, labelSide: 'Right end', labelAlign: 'Above the line' });
  const on = labelBox(0, 500, 200, 40, { ...F, labelSide: 'Right end', labelAlign: 'On the line' });
  const below = labelBox(0, 500, 200, 40, { ...F, labelSide: 'Right end', labelAlign: 'Below the line' });
  check('above the line rests ON it', above.by + above.bh === 200, `bottom ${above.by + above.bh}`);
  check('on the line straddles it', on.by < 200 && on.by + on.bh > 200, `${on.by}..${on.by + on.bh}`);
  check('below the line hangs FROM it', below.by === 200, `top ${below.by}`);
  check('so a tag never floats away from its own level',
    above.by + above.bh === below.by, 'the two must meet the line from opposite sides');
  check('all three are the same height', above.bh === on.bh && on.bh === below.bh);
  check('the text is centred in its own box', Math.abs(above.ty - (above.by + above.bh / 2)) < 1e-9);
  check('and inset from its left edge', above.tx > above.bx && above.tx < above.bx + 6);

  const t = defaults();
  const posFields = Object.keys(t.mrkDay.fields).filter((k) => /(Label|Price)Pos$/.test(k));
  check('every level has a name-tag and a price-tag position', posFields.length === 18,
    `${posFields.length} position fields on mrkDay`);
  check('they ship following the chart-wide default',
    posFields.every((k) => t.mrkDay.fields[k].value === 'Default'));
  /* THE LEFT END, above the line (21z.37, owner: the tags "like daily POC... don't sit on the
     [line] the way they used to, before when it was correct" - back where they were). The whole
     round-the-houses history sits beside the pick in settings-exo. */
  check('name tags ship at the left end, above the line',
    t.mrk.fields.labelSide.value === 'Left end' && t.mrk.fields.labelAlign.value === 'Above the line',
    `${t.mrk.fields.labelSide.value} / ${t.mrk.fields.labelAlign.value}`);
  check('and a price tag, when shown, does not land on top of the name',
    t.mrk.fields.priceSide.value !== t.mrk.fields.labelSide.value
      || t.mrk.fields.priceAlign.value !== t.mrk.fields.labelAlign.value,
    `name ${t.mrk.fields.labelSide.value}/${t.mrk.fields.labelAlign.value}, `
      + `price ${t.mrk.fields.priceSide.value}/${t.mrk.fields.priceAlign.value}`);
  check('the boxes are rounded and set at the size the reference runs',
    t.mrk.fields.roundedBorders.value === true && t.mrk.fields.fontSize.value === 13,
    `rounded ${t.mrk.fields.roundedBorders.value}, ${t.mrk.fields.fontSize.value}px`);
}

/* ------------------------------------- the value area is the markers' own */

{
  const t = defaults();
  check('the markers carry their own value-area percentage',
    !!t.mrk.fields.vaPercent && t.mrk.fields.vaPercent.value === 60,
    'it used to read the FOOTPRINT’s va.vaPerc, so shading one bar moved yesterday’s VAH; 60 is '
    + 'the reference terminal’s, measured on a completed day - see npm run verify:va');

  /* A shelf below the point of control and one fat row above it. The one-at-a-time walk keeps
     taking that row and drifts the upper edge outward - the drift measured against the reference
     terminal, where our band came out wider on both sides. */
  const rows = [];
  for (let i = 0; i < 40; i++) rows.push({ price: 200 - i, total: i === 8 ? 60 : (i > 20 ? 30 : 1) });
  rows.sort((a, b) => b.price - a.price);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const held = (v) => rows.filter((r) => r.price >= v.val && r.price <= v.vah)
    .reduce((s, r) => s + r.total, 0) / total;
  const single = valueAreaOf(rows, 0.68, 'total', false);
  const paired = valueAreaOf(rows, 0.68, 'total', true);

  check('both walks find the same point of control', single.poc === paired.poc);
  for (const [name, v] of [['one row at a time', single], ['two rows at a time', paired]]) {
    check(`${name}: the band brackets the point of control`, v.val <= v.poc && v.poc <= v.vah,
      `${v.val}..${v.vah} around ${v.poc}`);
    check(`${name}: the band holds at least what was asked for`, held(v) >= 0.68 - 1e-9,
      `holds ${(held(v) * 100).toFixed(1)}%`);
  }
  /* The paired walk takes BOTH rows of the winning pair, so it can overshoot the target by one
     row where the single walk would have stopped - that is the method, not a defect. What must
     not happen is it running past the whole profile. */
  check('two rows at a time does not overshoot by more than one step',
    (paired.vah - paired.val) <= (single.vah - single.val) + 2,
    `pairs ${paired.val}..${paired.vah} against singles ${single.val}..${single.vah}`);
  check('and every other caller keeps the walk it was tuned against',
    valueAreaOf(rows, 0.68).vah === single.vah,
    'pairs must default to off, or the footprint value area moves under everyone');
}

/* ------------------------------ each family computed on its own series */

{
  const dayOnly = periodLevels(bars, { valueAreaPct: 0.68, tickSize: 10, now: NOW, kinds: ['day'] });
  check('a call for one family returns only that family',
    dayOnly.length > 0 && dayOnly.every((l) => l.kind === 'day'),
    [...new Set(dayOnly.map((l) => l.kind))].join(', '));
  check('and it is the same answer that family gets in a full call',
    dayOnly.find((l) => l.id === 'dhigh')?.price === price('d', 'high'));
  const split = ['day', 'week', 'month']
    .flatMap((k) => periodLevels(bars, { valueAreaPct: 0.68, tickSize: 10, now: NOW, kinds: [k] }));
  check('three single-family calls cover exactly what one call does', split.length === levels.length,
    `${split.length} against ${levels.length}`);
}

/* ------------------------------------------- a hole in the TAPE, which is a different hole

 * A period can be covered in time and still have a profile built from a fraction of itself: the
 * minutes the recorder missed come back as candle fills, which carry an exact open, high, low and
 * close and no cells at all. Measured on 2026-08-23, a day missing nine and a half hours put every
 * extreme within a cent of the reference terminal and its point of control a thousand dollars
 * away. */
{
  /* Yesterday, with its first eight hours filled from candles rather than heard from the tape.
     tapeMs is what the server publishes per bar; the fixture states it the same way. */
  const filled = bars.map((b) => {
    const d = new Date(b.timeStart);
    const candle = d.getUTCDate() === 18 && d.getUTCHours() < 8;
    return candle ? { ...b, cells: [], tapeMs: 0 } : { ...b, tapeMs: b.timeEnd - b.timeStart };
  });
  const lv = periodLevels(filled, { valueAreaPct: 0.68, tickSize: 10, now: NOW });
  const at = (prefix, level) => lv.find((l) => l.prefix === prefix && l.level === level);
  const EXTREMES = ['open', 'high', 'low', 'close', 'eq'];
  const SHAPE = ['poc', 'vah', 'val', 'vwap'];

  check('a period whose hours were filled from candles still reports whole TIME coverage',
    at('pd', 'high').coverage === 1, `coverage ${at('pd', 'high').coverage}`);
  check('and reports two thirds TAPE coverage, which is the number that matters',
    near(at('pd', 'high').profileCoverage, 2 / 3, 1e-9),
    `profileCoverage ${at('pd', 'high').profileCoverage}`);

  check('an extreme stands on a candle, so it is still drawn',
    EXTREMES.every((k) => !isUnsupported(at('pd', k))),
    EXTREMES.map((k) => `${k}=${isUnsupported(at('pd', k))}`).join(' '));
  check('a distribution does not, so it is withheld',
    SHAPE.every((k) => isUnsupported(at('pd', k))),
    SHAPE.map((k) => `${k}=${isUnsupported(at('pd', k))}`).join(' '));

  const held = withheldPeriods(lv);
  check('the period is named, so the legend can say which one', held.has('pd'),
    [...held.keys()].join(', '));
  check('and the periods that are whole are left alone', !held.has('pw') && !held.has('d'),
    [...held.keys()].join(', '));

  /* A series that says nothing about its tape must not raise an alarm it has no evidence for:
     every install running against a server older than this field would otherwise lose its value
     areas overnight. */
  /* A series that cannot SAY what its tape did is still believed: an old server publishes no
     tapeMs, but its bars carry cells, and since "cells ARE the distribution" (levels.js,
     recorder-restart fix) the cells answer for the whole span - so the value areas survive the
     upgrade intact instead of reading "0% recorded" and being withheld overnight. */
  const silent = periodLevels(
    bars.map((b) => ({ ...b, tapeMs: undefined })),
    { valueAreaPct: 0.68, tickSize: 10, now: NOW });
  check('a series that cannot say is believed rather than doubted',
    silent.every((l) => l.profileCoverage !== null) && withheldPeriods(silent).size === 0,
    `${withheldPeriods(silent).size} periods withheld from a series with no tape figure`);
}

/* ------------------------------- what is WITHHELD is only what would have been drawn

 * Every level of every period is computed whether or not it is switched on. Counting all of them
 * made the legend announce a shortfall for lines nobody had asked to see - the whole month
 * switched off, and the chart still said the month was short of tape. */
{
  const filled = bars.map((b) => {
    const d = new Date(b.timeStart);
    const candle = d.getUTCDate() === 18 && d.getUTCHours() < 8;
    return candle ? { ...b, cells: [], tapeMs: 0 } : { ...b, tapeMs: b.timeEnd - b.timeStart };
  });
  const lv = periodLevels(filled, { valueAreaPct: 0.68, tickSize: 10, now: NOW });

  const cfgOf = (enable, on) => ({
    periods: Object.fromEntries(['d', 'pd', 'w', 'pw', 'm', 'pm'].map((p) => [p, {
      enable,
      levels: Object.fromEntries(['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']
        .map((k) => [k, on])),
    }])),
  });

  check('with no config, every computed level counts', withheldPeriods(lv).has('pd'));
  check('a period switched OFF withholds nothing',
    withheldPeriods(lv, cfgOf(false, true)).size === 0,
    [...withheldPeriods(lv, cfgOf(false, true)).keys()].join(', '));
  check('nor does a period whose levels are all switched off',
    withheldPeriods(lv, cfgOf(true, false)).size === 0,
    [...withheldPeriods(lv, cfgOf(true, false)).keys()].join(', '));
  check('and a period that IS on still says so', withheldPeriods(lv, cfgOf(true, true)).has('pd'));

  check('no levels chosen counts as none', chosenLevels(cfgOf(true, false)) === 0);
  check('and every level chosen counts them all', chosenLevels(cfgOf(true, true)) === 54,
    `${chosenLevels(cfgOf(true, true))} of 54`);
  check('a config that does not exist is none, not a throw', chosenLevels(null) === 0);
}


/* ------------------------------------------- THE SHIPPED LOOK, which is the owner s own answer

 * Every line of this was decided by looking at a real chart and saying so, more than once and in
 * both directions on the same night. It is written down here because the next person to touch it
 * will have a good reason, and a good reason is exactly what put each of these the other way
 * round for an hour at a time.
 *
 *   ON, and nine lines - "not every single one at the same time, but just the dailys and maybe
 *   some previous days". Today and yesterday; the week and the month ship off.
 *   LAST candle (21y), astride the line - the right end was tried, against the scale, and
 *   rejected on sight ("it is not like it was before when it was correct"); the dash's left end
 *   carried it until panning slid the tags along the screen, and the plates glue to the newest
 *   bar now.
 *   ONE COLUMN part way across - the staircase was wrong ("they should all be on the same
 *   vertical") and so was edge to edge ("a dash is a horizontal ray through my whole left side").
 *   DOTTED, because a dash reads as a drawn object and a level is a rule. */
{
  const t = defaults();
  check('auto-markers ship ON', t.markers.fields.show.value === true);
  check('eleven levels, today and yesterday only', (() => {
    const LV = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
    const on = ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']
      .filter((g) => t[g].fields.enable.value)
      .reduce((n, g) => n + LV.filter((k) => t[g].fields[k].value).length, 0);
    return on === 11;
  })(), 'the shipped set is day open/high/low/poc/vah/val plus pd open/high/low/vah/val; weeks and months ship off');
  check('the tags sit at the left end, above the line',
    t.mrk.fields.labelSide.value === 'Left end' && t.mrk.fields.labelAlign.value === 'Above the line');
  check('every line starts at the same point, part way across',
    t.mrk.fields.lineStart.value === 'The same point on every line'
      && ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']
        .every((g) => t[g].fields.extendLeft.value === false));
  check('and they are drawn dotted', t.mrk.fields.lineStyle.value === 'Dotted');
}


/* ------------------------------------ a period's colour is a DEFAULT, not a decoration

 * Every level carries its own line colour and its own label colour, and the renderer reads the
 * level's copy first - so the swatch beside "Show today" could never change a pixel. It behaves
 * like the default it is now: levels still holding the old period colour follow the new one, and a
 * level somebody coloured by hand keeps what they chose. */
{
  const t = defaults();
  const before = t.mrkDay.fields.color.value;
  t.mrkDay.fields.pocLine.value = '#123456';          // one level, coloured by hand
  const follow = markerColorFollowers(t, 'mrkDay', '#ff00ff', before);
  check('changing a period colour moves the levels that were following it',
    follow && follow['mrkDay.openLine'] === '#ff00ff' && follow['mrkDay.vahLabel'] === '#ff00ff',
    follow ? `${Object.keys(follow).length} followers` : 'null');
  check('and leaves a level that was coloured by hand alone',
    follow && !('mrkDay.pocLine' in follow), 'pocLine was hand-picked');
  check('seventeen of the eighteen follow, since one was taken',
    follow && Object.keys(follow).length === 17, `${follow ? Object.keys(follow).length : 0}`);
  check('a group that is not a marker period is left alone',
    markerColorFollowers(t, 'colors', '#ff00ff', before) === null);
  check('and so is a colour that did not change',
    markerColorFollowers(t, 'mrkDay', before, before) === null);
}


console.log(failed ? `\n${failed} check(s) failed` : '\nlevels are the period’s, and say when they are not');
process.exitCode = failed ? 1 : 0;
