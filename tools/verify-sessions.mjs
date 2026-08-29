/* OUR SESSION PRESETS AGAINST HIS.
 *
 *   npm run verify:sessions
 *
 * This gate was written on 2026-08-24 to catch a bug it could only see for half the year: session
 * boundaries were fixed offsets in hours from UTC midnight, holding the SUMMER values, so London,
 * NASDAQ and CME would each have opened an hour early from the October clock change until March.
 * It compared those numbers to the tz database for today, and was therefore designed to start
 * failing in October as a reminder.
 *
 * The reminder is no longer needed: web/lib/session-time.js holds a zone and a local opening time
 * per preset and resolves the boundary per instant, and verify:sessiontime checks that arithmetic
 * on both clock-change days on both continents. There is no offset left to go stale.
 *
 * What is still worth checking every run is the thing a rule cannot verify about itself: that the
 * presets we offer are the ones HE offers, opening when his open. A zone typo or a preset quietly
 * dropped is invisible to every other gate - the arithmetic would be perfectly correct about the
 * wrong venue.
 */
import { SESSION_ZONES } from '../web/lib/session-time.js';

/* His [first] range - the one Exocharts anchors the session day to - read from his own store on
 * 2026-08-24, as local time in the session's own zone. */
const HIS = {
  'Default UTC': { zone: 'UTC', open: [0, 0] },
  Crypto: { zone: 'UTC', open: [0, 0] },
  'Tokyo TSE': { zone: 'Asia/Tokyo', open: [9, 0] },
  'Hong Kong HKEX': { zone: 'Asia/Hong_Kong', open: [10, 0] },
  'London LSE': { zone: 'Europe/London', open: [8, 0] },
  'NASDAQ USA': { zone: 'America/New_York', open: [9, 30] },
  'CME USA': { zone: 'America/Chicago', open: [8, 30] },
};

let failures = 0;
const fail = (m) => { failures++; console.log(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  ok    ${m}`);
const hhmm = (o) => `${String(o[0]).padStart(2, '0')}:${String(o[1]).padStart(2, '0')}`;

console.log('\nthe presets we offer are the ones he offers');
for (const name of Object.keys(HIS)) {
  const ours = SESSION_ZONES[name];
  if (!ours) { fail(`${name}: he has this preset and we do not`); continue; }
  if (ours.zone !== HIS[name].zone) {
    fail(`${name}: we say ${ours.zone}, he says ${HIS[name].zone}`);
  } else if (hhmm(ours.open) !== hhmm(HIS[name].open)) {
    fail(`${name}: we open ${hhmm(ours.open)}, he opens ${hhmm(HIS[name].open)} ${ours.zone}`);
  } else {
    ok(`${name.padEnd(16)} ${hhmm(ours.open)} ${ours.zone}`);
  }
}
for (const name of Object.keys(SESSION_ZONES)) {
  if (!HIS[name]) fail(`${name}: we offer a preset he does not, with no reference to check it against`);
}

/* Every zone has to be one the runtime knows, or the boundary silently falls back to UTC on the
   machine that does not have it - which is the original bug wearing a different hat. */
console.log('\nand every zone is one the runtime actually knows');
for (const [name, spec] of Object.entries(SESSION_ZONES)) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: spec.zone }).format(0);
    ok(`${name.padEnd(16)} ${spec.zone} resolves`);
  } catch {
    fail(`${name}: ${spec.zone} is not a zone this runtime has`);
  }
}

if (failures) {
  console.log(`\n${failures} FAILING`);
  console.log('His nine presets in full, with every range: reference/EXO-SESSIONS.md.');
  process.exit(1);
}
console.log('\nPASS - same venues, same opens, all zones resolve.');
