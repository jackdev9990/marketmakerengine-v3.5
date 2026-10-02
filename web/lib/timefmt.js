/* Chart time formatting, in one place.
 *
 * The chart time zone was a setting that only changed a LABEL. Selecting Local relabelled the info
 * row "local" and went on printing a UTC timestamp beside it, which is worse than not offering the
 * control: a wrong number with a confident unit on it is harder to catch than a missing feature.
 *
 * So every time anything displays is formatted here. The zone is a real IANA zone, resolved by
 * Intl - no table of offsets to go stale twice a year, and daylight saving is handled by the
 * platform rather than by us.
 *
 * ONE THING THIS DOES NOT DO: move a session boundary. Display zone and session are separate
 * settings and must stay that way. The session decides which trades belong to which day and
 * therefore what a daily profile, a session VWAP and a session CVD are computed over; changing how
 * a clock is printed must never silently re-cut the data underneath it. Reading a Tokyo clock does
 * not make the exchange day start in Tokyo.
 */

/* Major trading centres plus the two that are not places. A full IANA list is four hundred entries
 * and unusable in a dropdown; these are the zones anyone actually keeps a chart in. */
export const ZONES = [
  'UTC',
  'Local',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Lisbon',
  'Europe/Berlin',
  'Europe/Paris',
  'Europe/Zurich',
  'Europe/Stockholm',
  'Europe/Warsaw',
  'Europe/Istanbul',
  'Europe/Moscow',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Bangkok',
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Sydney',
  'Pacific/Auckland',
];

/* Formatters are expensive to build and the time axis builds a dozen labels a frame, so they are
 * made once per zone and kept. */
const cache = new Map();

function fmt(zone, opts) {
  const key = zone + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-GB', {
        ...opts,
        hour12: false,
        ...(zone && zone !== 'Local' ? { timeZone: zone } : {}),
      });
    } catch {
      // an unknown zone from an older saved workspace must not take the axis down
      f = new Intl.DateTimeFormat('en-GB', { ...opts, hour12: false, timeZone: 'UTC' });
    }
    cache.set(key, f);
  }
  return f;
}

const parts = (zone, ms, opts) => {
  const out = {};
  for (const p of fmt(zone, opts).formatToParts(new Date(ms))) out[p.type] = p.value;
  return out;
};

/** HH:MM in the chosen zone. */
export function hhmm(zone, ms) {
  const p = parts(zone, ms, { hour: '2-digit', minute: '2-digit' });
  return `${p.hour}:${p.minute}`;
}

/** HH:MM:SS in the chosen zone - what the time axis and the crosshair coordinate print.
 *  Owner, twice (21z.53b was misread as the opposite): "the 00 included in there yk on the
 *  coordinates" - a coordinate carries its seconds even when they are :00, the way the
 *  reference's axis reads 15:15:00. */
export function hhmmss(zone, ms) {
  const p = parts(zone, ms, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return `${p.hour}:${p.minute}:${p.second}`;
}

/** MM-DD in the chosen zone. */
export function mmdd(zone, ms) {
  const p = parts(zone, ms, { month: '2-digit', day: '2-digit' });
  return `${p.month}-${p.day}`;
}

/** MM-DD HH:MM:SS - what a crosshair or an object list needs to identify a moment. */
export function stamp(zone, ms, style = 'iso') {
  if (style === 'tv') {
    /* The reference's own crosshair stamp: "Sat, Aug 22, 11:48:00" - weekday first, because the
       question at the axis is usually "which session was that", and the seconds included because
       a coordinate that says 15:15 while the eye expects 15:15:00 reads as truncated. */
    const p = parts(zone, ms, {
      weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    return `${p.weekday}, ${p.month} ${p.day}, ${p.hour}:${p.minute}:${p.second}`;
  }
  const p = parts(zone, ms, {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  return `${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** YYYY-MM-DD HH:MM, for the info row where there is space to be unambiguous. */
export function full(zone, ms) {
  const p = parts(zone, ms, {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** True when the instant falls on midnight in the chosen zone - what the time axis calls a day. */
export function isMidnight(zone, ms) {
  const p = parts(zone, ms, { hour: '2-digit', minute: '2-digit' });
  return p.hour === '00' && p.minute === '00';
}

/**
 * The short label a zone should carry beside a time.
 *
 * "UTC" for UTC, and the offset for anything else - "+02:00" says more in a status bar than
 * "Europe/Stockholm", and it is the part that changes with daylight saving, which is exactly what
 * someone glancing at it is checking.
 */
export function zoneLabel(zone, ms = Date.now()) {
  if (!zone || zone === 'UTC') return 'UTC';
  try {
    const f = new Intl.DateTimeFormat('en-GB', {
      timeZoneName: 'longOffset',
      ...(zone !== 'Local' ? { timeZone: zone } : {}),
    });
    const p = f.formatToParts(new Date(ms)).find((x) => x.type === 'timeZoneName');
    const raw = p ? p.value.replace(/^GMT/, '') : '';
    return raw === '' ? 'UTC' : raw;
  } catch {
    return 'UTC';
  }
}

/* ------------------------------------------------------- the ambient zone

 * The chart has ONE display zone and everything that prints a time uses it. Threading it through
 * five call sites - the replay transport, the object list, the panes, the axis, the info row -
 * would mean five chances for one of them to be forgotten and go on printing UTC, which is the bug
 * this module exists to fix. Modules that already receive a config take it as a parameter; the
 * ones that do not read it from here.
 *
 * Set once per frame from the settings, so it can never disagree with the control. */
let ambient = 'UTC';
export const setDisplayZone = (z) => { ambient = z || 'UTC'; };
export const displayZone = () => ambient;
