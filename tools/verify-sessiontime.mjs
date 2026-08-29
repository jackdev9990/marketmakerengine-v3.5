/* THE SESSION BOUNDARY, CHECKED ON THE DAYS IT USED TO BE WRONG.
 *
 * web/lib/session-time.js replaced a fixed hours-from-UTC number per session with a zone and a
 * local opening time, because the number was only ever right for half the year. A gate for it has
 * to do the thing the old model could not: be evaluated on dates either side of a clock change,
 * and on the clock-change days themselves, where an hour happens twice or never.
 *
 * The strongest available check needs no table of expected answers. Ask for a session start, then
 * read the clock in the venue's own zone at that instant: it must say the opening time, to the
 * minute, on every date of the year. A fixed offset cannot satisfy that and a correct rule cannot
 * fail it.
 *
 * Run: npm run verify:sessiontime
 */
import {
  SESSION_ZONES, sessionSpec, sessionStartOf, sessionPeriodStartOf,
  sessionOffsetHoursAt, zoneOffsetMsAt,
} from '../web/lib/session-time.js';

let failures = 0;
const fail = (m) => { failures++; console.log(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  ok    ${m}`);

const DAY = 86_400_000;
const NAMES = Object.keys(SESSION_ZONES);

/** The wall clock an observer in `zone` reads at `ms`, as "YYYY-MM-DD HH:MM". */
function wall(zone, ms) {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(ms);
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}`;
}

/* The dates that matter: high summer, deep winter, both clock changes on both continents, and the
   fortnight between them where Europe has moved and America has not. */
const DATES = [
  ['high summer', '2026-07-15'],
  ['deep winter', '2026-12-15'],
  ['EU falls back', '2026-10-25'],
  ['the fortnight between', '2026-10-28'],
  ['US falls back', '2026-11-01'],
  ['US springs forward', '2027-03-14'],
  ['EU springs forward', '2027-03-28'],
  ['a leap day', '2028-02-29'],
];

/* --------------------------------------------------- the open really is the open */

console.log('\nthe session opens when the venue says it does, on every date');
for (const [label, date] of DATES) {
  const bad = [];
  for (const name of NAMES) {
    const spec = sessionSpec(name);
    const want = `${String(spec.open[0]).padStart(2, '0')}:${String(spec.open[1]).padStart(2, '0')}`;
    /* Several instants through the day: the answer must be the same open for all of them, and it
       is the crossing of the open itself that a naive implementation gets wrong. */
    for (const h of [0, 6, 9, 12, 15, 21, 23]) {
      const ts = Date.parse(`${date}T${String(h).padStart(2, '0')}:17:00Z`);
      const start = sessionStartOf(name, ts);
      const got = wall(spec.zone, start).slice(11);
      if (got !== want) bad.push(`${name} at ${h}:17Z -> opens ${got}, should be ${want}`);
      if (start > ts) bad.push(`${name} at ${h}:17Z -> open is AFTER the instant it contains`);
    }
  }
  (bad.length ? fail : ok)(`${label} (${date})${bad.length ? ': ' + bad[0] : ''}`);
}

/* --------------------------------------------------- the old numbers, in summer */

console.log('\nand summer still answers exactly what the old fixed offsets did');
{
  /* If this drifts, every chart moves for reasons unrelated to the clocks. */
  const SUMMER = { 'Default UTC': 0, Crypto: 0, 'Tokyo TSE': 0, 'Hong Kong HKEX': 2, 'London LSE': 7, 'NASDAQ USA': 13.5, 'CME USA': 13.5 };
  const ts = Date.parse('2026-07-15T12:00:00Z');
  const bad = NAMES.filter((n) => sessionOffsetHoursAt(n, ts) !== SUMMER[n]);
  (bad.length ? fail : ok)(`the seven presets are unchanged in July${bad.length ? ': ' + bad.join(', ') : ''}`);
}
console.log('\nand winter answers the hour that was missing');
{
  const WINTER = { 'Default UTC': 0, Crypto: 0, 'Tokyo TSE': 0, 'Hong Kong HKEX': 2, 'London LSE': 8, 'NASDAQ USA': 14.5, 'CME USA': 14.5 };
  const ts = Date.parse('2026-12-15T12:00:00Z');
  const bad = NAMES.filter((n) => sessionOffsetHoursAt(n, ts) !== WINTER[n]);
  (bad.length ? fail : ok)(`London, NASDAQ and CME each gain their hour${bad.length ? ': ' + bad.join(', ') : ''}`);
}

/* --------------------------------------------------- no day lost, none doubled */

console.log('\nacross a clock change every day is still exactly one session');
for (const name of NAMES) {
  const bad = [];
  for (const [label, from] of [['autumn', '2026-10-22'], ['spring', '2027-03-11']]) {
    const t0 = Date.parse(`${from}T00:00:00Z`);
    const seen = new Set();
    let prev = -Infinity;
    let monotonic = true;
    /* Ten days at ten-minute steps - fine enough to land inside the changed hour itself. */
    for (let t = t0; t < t0 + 10 * DAY; t += 600_000) {
      const s = sessionStartOf(name, t);
      if (s < prev) monotonic = false;
      prev = s;
      seen.add(s);
      if (s > t) bad.push(`${label}: an open after the instant it contains`);
    }
    if (!monotonic) bad.push(`${label}: the boundary went backwards`);
    /* Ten UTC days spans ten or eleven sessions depending on where the opens fall, never nine and
       never twelve - a lost or doubled day is the classic DST bucketing failure. */
    if (seen.size < 10 || seen.size > 11) bad.push(`${label}: ${seen.size} sessions in ten days`);
  }
  (bad.length ? fail : ok)(`${name}${bad.length ? ': ' + bad[0] : ''}`);
}

/* --------------------------------------------------- against an uncached reference */

console.log('\nand the cache never answers for a neighbouring session');
{
  /* The module caches, and a cache is a second implementation. Its first version keyed on the UTC
     day, which is precisely wrong here: a NASDAQ day runs 13:30 to 13:30, so one UTC day holds the
     tail of one session and the head of the next and both hashed to the same slot. Every boundary
     silently collapsed onto UTC's. The checks above did not see it - they walk one session forward
     in time, which is the access pattern a broken cache still gets right.
     
     So: a reference that computes the same thing with no cache at all, queried in an interleaved
     order across presets and across each session's own boundary. */
  const slow = (name, ts) => {
    const spec = sessionSpec(name);
    const [oh, om] = spec.open;
    const f = (ms) => new Intl.DateTimeFormat('en-US', {
      timeZone: spec.zone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(ms);
    const at = (ms) => { const p = f(ms); const g = (t) => Number(p.find((x) => x.type === t).value);
      return { y: g('year'), mo: g('month'), d: g('day'), h: g('hour'), mi: g('minute'), s: g('second') }; };
    const offAt = (ms) => { const w = at(ms); return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000; };
    const wallTo = (y, mo, d) => { const naive = Date.UTC(y, mo - 1, d, oh, om);
      let t = naive - offAt(naive); return naive - offAt(t); };
    const w = at(ts);
    let start = wallTo(w.y, w.mo, w.d);
    if (start > ts) { const pv = new Date(Date.UTC(w.y, w.mo - 1, w.d) - DAY);
      start = wallTo(pv.getUTCFullYear(), pv.getUTCMonth() + 1, pv.getUTCDate()); }
    return start > ts ? ts : start;
  };

  /* Interleaved, so any per-name state has to be right for a caller that switches between them. */
  const bad = [];
  const t0 = Date.parse('2026-10-23T00:00:00Z');
  for (let i = 0; i < 6 * 24 * 12 && bad.length < 3; i++) {
    const ts = t0 + i * 300_000;
    for (const name of NAMES) {
      const got = sessionStartOf(name, ts);
      const want = slow(name, ts);
      if (got !== want) bad.push(`${name} at ${new Date(ts).toISOString()}: ${new Date(got).toISOString()} vs ${new Date(want).toISOString()}`);
    }
  }
  (bad.length ? fail : ok)(`six days, five-minute steps, all seven presets interleaved${bad.length ? ': ' + bad[0] : ''}`);

  /* And the specific shape of that bug, named so a regression reads as itself. */
  const day = Date.parse('2026-08-17T00:00:00Z');
  const seen = new Set();
  for (let t = day; t < day + DAY; t += 900_000) seen.add(sessionStartOf('NASDAQ USA', t));
  (seen.size === 2 ? ok : fail)(seen.size === 2
    ? 'one UTC day holds two NASDAQ sessions'
    : `one UTC day should hold two NASDAQ sessions, not ${seen.size}`);
}

/* --------------------------------------------------- weeks and months */

console.log('\nweeks begin at Monday\'s open and months at the first\'s');
for (const name of NAMES) {
  const spec = sessionSpec(name);
  const bad = [];
  for (const [, date] of DATES) {
    const ts = Date.parse(`${date}T12:00:00Z`);
    const wk = sessionPeriodStartOf(name, ts, 'Week');
    const mo = sessionPeriodStartOf(name, ts, 'Month');
    const want = `${String(spec.open[0]).padStart(2, '0')}:${String(spec.open[1]).padStart(2, '0')}`;
    const wkw = wall(spec.zone, wk);
    const mow = wall(spec.zone, mo);
    if (wkw.slice(11) !== want) bad.push(`${date}: week starts ${wkw}, not at the open`);
    if (mow.slice(11) !== want) bad.push(`${date}: month starts ${mow}, not at the open`);
    if (!mow.startsWith(mow.slice(0, 8) + '01')) bad.push(`${date}: month starts on ${mow}, not the 1st`);
    if (wk > ts || mo > ts) bad.push(`${date}: a period starting after the instant in it`);
    if (wk < ts - 7 * DAY - 3_600_000) bad.push(`${date}: week start is more than a week back (${wkw})`);
    /* Monday, read in the venue's own calendar. */
    const dow = new Intl.DateTimeFormat('en-US', { timeZone: spec.zone, weekday: 'short' })
      .format(wk + 60_000);
    if (dow !== 'Mon') bad.push(`${date}: the week begins on a ${dow}`);
  }
  (bad.length ? fail : ok)(`${name}${bad.length ? ': ' + bad[0] : ''}`);
}

/* --------------------------------------------------- the zone offset itself */

console.log('\nzoneOffsetMsAt agrees with the runtime');
{
  const bad = [];
  for (const [zone, at, want] of [
    ['UTC', '2026-12-15T12:00:00Z', 0],
    ['Europe/London', '2026-07-15T12:00:00Z', 3_600_000],
    ['Europe/London', '2026-12-15T12:00:00Z', 0],
    ['America/New_York', '2026-07-15T12:00:00Z', -4 * 3_600_000],
    ['America/New_York', '2026-12-15T12:00:00Z', -5 * 3_600_000],
    ['Asia/Tokyo', '2026-12-15T12:00:00Z', 9 * 3_600_000],
    ['Asia/Kolkata', '2026-12-15T12:00:00Z', 5.5 * 3_600_000],
  ]) {
    const got = zoneOffsetMsAt(zone, Date.parse(at));
    if (got !== want) bad.push(`${zone} at ${at}: ${got / 3_600_000}h, want ${want / 3_600_000}h`);
  }
  /* A half-hour zone is in there deliberately: an implementation that parses "GMT-4" with a plain
     integer read gets every one of those wrong, and India is a lot of people. */
  (bad.length ? fail : ok)(`seven zones including a half-hour one${bad.length ? ': ' + bad[0] : ''}`);
}

/* --------------------------------------------------- cost */

console.log('\nand it is cheap enough to call per bar');
{
  /* Intl.formatToParts costs microseconds, which is nothing once and everything across 200k bars
     a frame. The caches are the reason this can sit inside a render loop at all, so their absence
     has to be a gate failure and not a mystery about why the chart went sticky. */
  const t0 = Date.now();
  let acc = 0;
  const base = Date.parse('2026-10-20T00:00:00Z');
  for (let i = 0; i < 200_000; i++) acc += sessionStartOf('NASDAQ USA', base + i * 60_000);
  const ms = Date.now() - t0;
  (ms < 400 ? ok : fail)(`200,000 lookups in ${ms}ms`);
  if (!acc) fail('the loop was optimised away; the timing means nothing');
}

console.log(failures ? `\n${failures} FAILING` : '\nthe boundary follows the clocks');
process.exitCode = failures ? 1 : 0;
