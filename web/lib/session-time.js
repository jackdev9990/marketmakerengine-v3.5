/* WHERE A TRADING DAY STARTS, according to the clock the venue actually keeps.
 *
 * Every session preset used to be one number: hours from UTC midnight. That is only ever right
 * for half the year. London opens 08:00 local, which is 07:00 UTC in summer and 08:00 UTC in
 * winter; NASDAQ opens 09:30 local, 13:30 UTC in summer and 14:30 UTC in winter. We held the
 * summer numbers, so from the October clock change until the March one every London, NASDAQ and
 * CME session on the chart began an hour early - silently, because the profiles, the markers and
 * the session grid all read the same wrong number and therefore agreed with each other. Tokyo and
 * Hong Kong keep no DST at all, so the three that broke would have looked like isolated glitches
 * rather than one cause. See tools/verify-sessions.mjs, which is what found it.
 *
 * So a session is a ZONE and a LOCAL OPENING TIME, and the boundary is computed per instant from
 * the tz database that ships with the runtime. There is no table of offsets to keep up to date and
 * nothing to edit twice a year - a rule that is evaluated cannot go stale the way a number does.
 *
 * `sessionKeyOf` in profile.js is the one definition of "the day" for the whole application and
 * now calls in here; cpr.js and levels.js had each grown their own copy of the same shift-and-
 * bucket arithmetic, which is how three answers to one question get shipped.
 *
 * THE KEY IS THE OPEN. Under the old model a day key was a UTC midnight that no session actually
 * began at, and every caller that wanted to draw the boundary added the offset back on. Here the
 * key a bucket is filed under IS the instant the session opened, so there is nothing to add.
 */

const DAY_MS = 86_400_000;

/**
 * The zone and local opening time behind each preset, read off Exocharts' own store on
 * 2026-08-24: his [first] range, the one he anchors the session day to.
 *
 * Not offsets. The moment this becomes a number of hours it is wrong for half the year again.
 */
export const SESSION_ZONES = {
  'Default UTC': { zone: 'UTC', open: [0, 0] },
  Crypto: { zone: 'UTC', open: [0, 0] },
  'Tokyo TSE': { zone: 'Asia/Tokyo', open: [9, 0] },
  'Hong Kong HKEX': { zone: 'Asia/Hong_Kong', open: [10, 0] },
  'London LSE': { zone: 'Europe/London', open: [8, 0] },
  'NASDAQ USA': { zone: 'America/New_York', open: [9, 30] },
  'CME USA': { zone: 'America/Chicago', open: [8, 30] },
};

const DEFAULT = SESSION_ZONES['Default UTC'];

/** The preset's definition, falling back to UTC midnight for a name we do not know. */
export function sessionSpec(session) {
  if (!session) return DEFAULT;
  if (typeof session === 'object' && session.zone) return session;
  /* A number here is the old model calling: some site still passes hours-from-UTC. Falling back to
     UTC would draw a plausible chart with the wrong day boundary, which is precisely the silence
     this file was written to end, so it is an error instead. */
  if (typeof session === 'number') {
    throw new TypeError(
      `session must be a preset name, not the ${session}-hour offset - see web/lib/session-time.js`);
  }
  return SESSION_ZONES[session] || DEFAULT;
}

/* Intl formatters are expensive to construct and cheap to reuse, and these run per bar over
   thousands of bars a frame. One per zone, forever. */
const fmts = new Map();
function fmtFor(zone) {
  let f = fmts.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmts.set(zone, f);
  }
  return f;
}

/** The wall-clock fields an observer in `zone` reads at instant `ms`. */
function wallOf(zone, ms) {
  const parts = fmtFor(zone).formatToParts(ms);
  const out = { y: 0, mo: 1, d: 1, h: 0, mi: 0, s: 0 };
  for (const p of parts) {
    if (p.type === 'year') out.y = Number(p.value);
    else if (p.type === 'month') out.mo = Number(p.value);
    else if (p.type === 'day') out.d = Number(p.value);
    else if (p.type === 'hour') out.h = Number(p.value);
    else if (p.type === 'minute') out.mi = Number(p.value);
    else if (p.type === 'second') out.s = Number(p.value);
  }
  return out;
}

/** Milliseconds `zone` is ahead of UTC at instant `ms`. */
export function zoneOffsetMsAt(zone, ms) {
  if (zone === 'UTC') return 0;
  const w = wallOf(zone, ms);
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000;
}

/**
 * The instant at which `zone` reads the given wall-clock time.
 *
 * Two passes, because the offset needed to do the conversion is itself a function of the answer:
 * the first guess uses the offset in force at the naive instant, the second uses the offset in
 * force at the guess. That converges everywhere except inside a clock change, where the wall time
 * either happens twice or never - see `sessionStartOf` for what is done about that.
 */
function instantOfWall(zone, y, mo, d, h, mi) {
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  if (zone === 'UTC') return naive;
  let t = naive - zoneOffsetMsAt(zone, naive);
  t = naive - zoneOffsetMsAt(zone, t);
  return t;
}

/* Sessions are asked for in long sequential runs - every bar of a scan lands in the same one - so
   remembering the last few ANSWERED WINDOWS makes nearly every call free.
   
   Each entry is an interval that was computed, not a bucket that was guessed. The first version
   of this cached on `floor(ts / DAY_MS)`, which is wrong for exactly the sessions this file
   exists for: a NASDAQ day runs 13:30 to 13:30, so one UTC day holds the tail of one session and
   the head of the next, both hashing to the same slot. Every boundary collapsed onto UTC's and
   the module quietly returned the answer it was written to replace. Caching a computed interval
   cannot make that mistake - a lookup either falls inside a window or is computed. */
const windows = [];
const MAX_WINDOWS = 16;

/**
 * The instant the session containing `ts` opened, for the preset named `session`.
 *
 * This is the canonical day bucket: two timestamps belong to the same trading day exactly when
 * this returns the same number for both.
 */
export function sessionStartOf(session, ts) {
  const spec = sessionSpec(session);
  const name = spec.zone + '|' + spec.open[0] + ':' + spec.open[1];

  /* UTC midnight needs none of the machinery, and it is the default, so it is worth the branch. */
  if (spec.zone === 'UTC' && !spec.open[0] && !spec.open[1]) return Math.floor(ts / DAY_MS) * DAY_MS;

  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    if (w.name === name && ts >= w.from && ts < w.to) {
      /* Keep the run's own window at the front so the common case is the first compare. */
      if (i) { windows[i] = windows[0]; windows[0] = w; }
      return w.from;
    }
  }

  const [oh, om] = spec.open;
  const w = wallOf(spec.zone, ts);
  let start = instantOfWall(spec.zone, w.y, w.mo, w.d, oh, om);
  if (start > ts) {
    /* Before today's open, so this belongs to the previous session. Stepping back through the
       LOCAL calendar rather than subtracting 24h: on a clock-change day the local day is 23 or 25
       hours long, and subtracting a fixed day lands on the wrong date twice a year. */
    const prev = new Date(Date.UTC(w.y, w.mo - 1, w.d) - DAY_MS);
    start = instantOfWall(spec.zone, prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate(), oh, om);
  }

  /* A wall time inside a spring-forward gap does not exist, and the two-pass conversion lands just
     past it - which would put the open AFTER a bar that really is in the session. Answer with the
     instant itself so the boundary stays monotonic, and do not cache it: that answer is true of
     this timestamp and of no interval around it. */
  if (start > ts) return ts;

  /* The window runs to the next open, one LOCAL day on - not `start + 24h`, which is a different
     instant on the two days a year the clocks move.
     
     Counted from the wall date of the OPEN, not of the timestamp asked about. Those differ for
     every instant before the open, which is most of a session: counting from the timestamp made
     the window run to tomorrow's open instead of today's, so a 48-hour window swallowed the very
     boundary it was meant to end at and the next session's first bars were answered with the
     previous session. */
  const sw = wallOf(spec.zone, start + 60_000);
  const nd = new Date(Date.UTC(sw.y, sw.mo - 1, sw.d + 1));
  let next = instantOfWall(spec.zone, nd.getUTCFullYear(), nd.getUTCMonth() + 1, nd.getUTCDate(), oh, om);
  if (next <= start) next = start + DAY_MS;
  windows.unshift({ name, from: start, to: next });
  if (windows.length > MAX_WINDOWS) windows.length = MAX_WINDOWS;
  return start;
}

/**
 * The instant the week or month containing `ts` opened, on this session's clock.
 *
 * A week begins at Monday's open and a month at the first of the month's open - in the venue's own
 * calendar, so a month boundary is not dragged into the previous month by a timezone.
 */
export function sessionPeriodStartOf(session, ts, mode) {
  if (mode !== 'Week' && mode !== 'Month') return sessionStartOf(session, ts);
  const spec = sessionSpec(session);
  const [oh, om] = spec.open;
  /* Anchored on the SESSION day, not the calendar day: an instant an hour before Monday's open is
     still part of Sunday's session and therefore of the previous week. */
  const dayStart = sessionStartOf(session, ts);
  const w = wallOf(spec.zone, dayStart + 60_000);
  if (mode === 'Month') return instantOfWall(spec.zone, w.y, w.mo, 1, oh, om);
  const dow = (new Date(Date.UTC(w.y, w.mo - 1, w.d)).getUTCDay() + 6) % 7;
  const mon = new Date(Date.UTC(w.y, w.mo - 1, w.d - dow));
  return instantOfWall(spec.zone, mon.getUTCFullYear(), mon.getUTCMonth() + 1, mon.getUTCDate(), oh, om);
}

/**
 * The instant the session, week or month containing `ts` ENDS - which is the next one's open.
 *
 * Not "the start plus 24 hours". A local day that contains a clock change is twenty-three or
 * twenty-five hours long, and a period whose end is measured with a fixed span reports the hour it
 * moved by as missing data - which in levels.js is the difference between a level marked complete
 * and one marked developing.
 */
export function sessionPeriodEndOf(session, ts, mode) {
  const spec = sessionSpec(session);
  const [oh, om] = spec.open;
  const start = sessionPeriodStartOf(session, ts, mode);
  /* A minute past the open, so the local date read here is unambiguous even on a change day. */
  const w = wallOf(spec.zone, start + 60_000);
  if (mode === 'Month') return instantOfWall(spec.zone, w.y, w.mo + 1, 1, oh, om);
  const step = mode === 'Week' ? 7 : 1;
  const d = new Date(Date.UTC(w.y, w.mo - 1, w.d + step));
  return instantOfWall(spec.zone, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), oh, om);
}

/**
 * How many hours ahead of UTC midnight this session opens, at instant `ts`.
 *
 * Kept for the places that genuinely want a scalar - a request parameter, a caption - and for the
 * gate. Anything that BUCKETS should call `sessionStartOf` instead: a scalar taken at one instant
 * and applied across a range is the whole bug this file exists to end.
 */
export function sessionOffsetHoursAt(session, ts = Date.now()) {
  const start = sessionStartOf(session, ts);
  return (start - Math.floor(start / DAY_MS) * DAY_MS) / 3_600_000;
}

/** Same, in milliseconds. */
export function sessionOffsetMsAt(session, ts = Date.now()) {
  return sessionOffsetHoursAt(session, ts) * 3_600_000;
}
