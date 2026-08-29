/* Chart time formatting.
 *
 * The chart time zone was a setting that only changed a LABEL: selecting Local relabelled the info
 * row "local" and went on printing a UTC timestamp beside it. A wrong number wearing a confident
 * unit is harder to catch than a missing feature, and nothing was checking it because nothing
 * throws - the string was well-formed, just not what it claimed to be.
 *
 *   node tools/verify-timefmt.mjs
 */

import * as TF from '../web/lib/timefmt.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* 19 August 2026, 22:30 UTC. Chosen inside northern summer so the European and American zones are
 * on daylight saving - offsets that a hand-written table would get wrong half the year. */
const T = Date.UTC(2026, 7, 19, 22, 30);

check('UTC is unchanged', TF.full('UTC', T) === '2026-08-19 22:30', TF.full('UTC', T));
check('Stockholm is two hours ahead and crosses midnight',
  TF.full('Europe/Stockholm', T) === '2026-08-20 00:30', TF.full('Europe/Stockholm', T));
check('Tokyo is nine hours ahead', TF.full('Asia/Tokyo', T) === '2026-08-20 07:30',
  TF.full('Asia/Tokyo', T));
check('New York is four hours behind on daylight saving',
  TF.full('America/New_York', T) === '2026-08-19 18:30', TF.full('America/New_York', T));

/* Daylight saving, both sides of it. A fixed offset table is wrong for half the year and this is
   the check that would catch it. */
const winter = Date.UTC(2026, 0, 15, 12, 0);
check('Stockholm is +1 in January', TF.zoneLabel('Europe/Stockholm', winter) === '+01:00',
  TF.zoneLabel('Europe/Stockholm', winter));
check('Stockholm is +2 in August', TF.zoneLabel('Europe/Stockholm', T) === '+02:00',
  TF.zoneLabel('Europe/Stockholm', T));
check('New York is -5 in January', TF.zoneLabel('America/New_York', winter) === '-05:00',
  TF.zoneLabel('America/New_York', winter));
check('UTC labels as UTC, not +00:00', TF.zoneLabel('UTC', T) === 'UTC');

/* The time axis puts a DATE on a tick that lands on midnight. That test used to read getUTCHours,
   which is correct only while the chart is in UTC - in any other zone the date appeared at
   whatever local time UTC midnight happened to be, and real local midnight got a bare time. */
const utcMidnight = Date.UTC(2026, 7, 20, 0, 0);
const sthlmMidnight = Date.UTC(2026, 7, 19, 22, 0);
check('UTC midnight is midnight in UTC', TF.isMidnight('UTC', utcMidnight));
check('UTC midnight is NOT midnight in Stockholm', !TF.isMidnight('Europe/Stockholm', utcMidnight));
check('Stockholm midnight is recognised in Stockholm',
  TF.isMidnight('Europe/Stockholm', sthlmMidnight));
check('Stockholm midnight is not midnight in UTC', !TF.isMidnight('UTC', sthlmMidnight));

/* Every zone offered in the dropdown has to actually resolve. One typo would ship a chart whose
   clock silently falls back to UTC while the control says otherwise - the exact bug again. */
let broken = [];
for (const z of TF.ZONES) {
  if (z === 'Local') continue;
  try {
    const probe = new Intl.DateTimeFormat('en-GB', { timeZone: z });
    if (!probe.resolvedOptions().timeZone) broken.push(z);
  } catch { broken.push(z); }
}
check(`all ${TF.ZONES.length} offered zones resolve`, broken.length === 0, broken.join(', '));

/* An unknown zone - from a workspace saved by an older build, or a typo - must fall back rather
   than throw. An axis that cannot draw is worse than an axis in the wrong zone. */
check('an unknown zone falls back instead of throwing',
  TF.hhmm('Mars/Olympus', T) === '22:30', TF.hhmm('Mars/Olympus', T));
check('an unknown zone labels as UTC', TF.zoneLabel('Mars/Olympus', T) === 'UTC');

check('short forms agree with the long one',
  TF.stamp('Asia/Tokyo', T) === '08-20 07:30'
  && TF.hhmm('Asia/Tokyo', T) === '07:30'
  && TF.mmdd('Asia/Tokyo', T) === '08-20');

/* The ambient zone, which the transport and the object list read because they receive no config.
   If it ever stopped tracking the setting they would print a different clock from the axis. */
TF.setDisplayZone('Asia/Tokyo');
check('the ambient zone is what was set', TF.displayZone() === 'Asia/Tokyo');
TF.setDisplayZone(null);
check('a missing ambient zone falls back to UTC', TF.displayZone() === 'UTC');

console.log(`\n${failed ? failed + ' FAILING' : 'all time-format checks pass'}`);
process.exitCode = failed ? 1 : 0;
