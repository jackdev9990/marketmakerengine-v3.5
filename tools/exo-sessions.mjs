// Print his session presets in full. Ours models a session as ONE offset in hours from UTC
// midnight; his has up to three ranges, each with hours AND minutes, a timeZone and a separate
// refTimeZone. If the two disagree the session grid and every TPO split drawn against it are wrong,
// which is not a cosmetic difference.
import { readFileSync } from 'node:fs';

const objs = JSON.parse(readFileSync('parsed.json', 'utf8'));
const holder = objs.find((o) => Array.isArray(o.sessions) && o.sessions.length > 5);
if (!holder) { console.log('no sessions blob found'); process.exit(1); }

for (const s of holder.sessions) {
  const ranges = (s.ranges || []).map((r) => {
    const f = String(r.fromHours).padStart(2, '0') + ':' + String(r.fromMinutes).padStart(2, '0');
    const t = String(r.toHours).padStart(2, '0') + ':' + String(r.toMinutes).padStart(2, '0');
    return (r.name || '(unnamed)') + ' ' + f + '-' + t + (r.isFirst ? ' [first]' : '');
  });
  console.log(
    s.name.padEnd(16) +
    ' tz=' + String(s.timeZone).padEnd(18) +
    ' ref=' + String(s.refTimeZone).padEnd(18) +
    ' merge=' + s.mergeBoth,
  );
  for (const r of ranges) console.log('                 ' + r);
}
