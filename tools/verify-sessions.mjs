/* Our session day-boundaries against the real clocks, TODAY.
 *
 *   npm run verify:sessions
 *
 * `SESSIONS` in web/lib/settings.js maps each preset to a fixed offset in hours from UTC midnight.
 * Exocharts stores a real IANA timezone per session instead, so his boundaries follow the clock
 * changes on their own and ours cannot. The numbers we hold are the SUMMER ones.
 *
 * This check computes where each session actually opens in UTC **today**, from the tz database,
 * and compares. It therefore passes all summer and begins failing at the October clock change,
 * which is the point: the bug is invisible until then, and a comment would be read by nobody.
 *
 * When it does fail, the fix is not to edit the numbers - that just moves the wrongness to the
 * other half of the year. It is to make the boundary timezone-aware. See reference/EXO-SESSIONS.md
 * for his nine presets in full and for what the offset reaches: the auto-markers in levels.js,
 * profile.js, cpr.js and the session grid.
 */
import { SESSIONS } from '../web/lib/settings.js';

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

/** Hours that `zone` is ahead of UTC at instant `d`, from the tz database. */
function zoneOffset(zone, d) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
    .formatToParts(d).find((p) => p.type === 'timeZoneName').value;
  const m = name.match(/GMT([+-]\d{1,2})(?::(\d{2}))?/);
  if (!m) return 0; // bare "GMT" is UTC
  const h = Number(m[1]);
  return h + (m[2] ? Math.sign(h || 1) * Number(m[2]) / 60 : 0);
}

// A check that only ever passes has not been shown to work. SESSIONS_AT lets the alarm be fired
// on demand - `SESSIONS_AT=2026-12-15 npm run verify:sessions` must fail on London, NASDAQ and CME
// - so we know it will go off in October rather than hoping it does.
const now = process.env.SESSIONS_AT ? new Date(process.env.SESSIONS_AT + 'T12:00:00Z') : new Date();
if (Number.isNaN(now.getTime())) { console.log('SESSIONS_AT is not a date'); process.exit(2); }
const fails = [];
const rows = [];

for (const [name, ours] of Object.entries(SESSIONS)) {
  const his = HIS[name];
  if (!his) { rows.push([name, ours, null, 'no reference definition']); continue; }
  const [h, mi] = his.open;
  const correct = (h + mi / 60) - zoneOffset(his.zone, now);
  const ok = Math.abs(correct - ours) < 1e-9;
  rows.push([name, ours, correct, ok ? 'ok' : 'WRONG TODAY']);
  if (!ok) fails.push({ name, ours, correct, zone: his.zone, open: h + ':' + String(mi).padStart(2, '0') });
}

console.log('session boundaries, checked against the tz database for ' + now.toISOString().slice(0, 10));
console.log('');
for (const [name, ours, correct, note] of rows) {
  console.log('  ' + name.padEnd(18) + 'ours ' + String(ours).padStart(5)
    + '   correct ' + String(correct === null ? '-' : correct).padStart(5) + '   ' + note);
}

if (fails.length) {
  console.log('\nTHE CLOCKS HAVE MOVED AND OUR OFFSETS HAVE NOT');
  for (const f of fails) {
    console.log('  ' + f.name + ': opens ' + f.open + ' ' + f.zone
      + ', which is ' + f.correct + ' UTC today, but we hold ' + f.ours);
  }
  console.log('\nDo NOT just edit the numbers - that moves the error to the other half of the year.');
  console.log('The boundary needs to be timezone-aware. It reaches the auto-markers (levels.js),');
  console.log('profile.js, cpr.js and the session grid. See reference/EXO-SESSIONS.md.');
  process.exit(1);
}

console.log('\nPASS - every session boundary matches the real clocks today.');
