/* 21z.52 one-off: extract ONLY this round's hunks from `git diff -- web/app.js` into a patch
   file, so they can be applied to the index while the other session's uncommitted hunks stay
   out of the commit. */
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const diff = execSync('git diff -- web/app.js', { maxBuffer: 1 << 26 }).toString('utf8');
const lines = diff.split('\n');
const out = [];
let keep = false;
let mine = 0;
for (const l of lines) {
  if (l.startsWith('@@')) {
    keep = /SEED_ZONE_PX|ALERT SEED LIVES ON THE CHART|ALERT SEED CHIP \(21z\.43, re-anchored|small \+ stands against the\s*$/.test(l) ||
      (false);
    /* hunk headers carry no body - peek ahead is complex; simpler: decide on the PREVIOUS pass.
       Instead: buffer hunks and filter. */
  }
}
/* Simpler robust route: split into hunks, keep those whose body mentions my markers. */
const header = [];
const hunks = [];
let cur = null;
for (const l of lines) {
  if (l.startsWith('@@')) {
    cur = [l];
    hunks.push(cur);
  } else if (cur) {
    cur.push(l);
  } else {
    header.push(l);
  }
}
const MINE = /SEED_ZONE_PX|ALERT SEED LIVES ON THE CHART|ALERT SEED CHIP \(21z\.43, re-anchored|small \+ stands against the/;
const kept = hunks.filter((h) => h.some((l) => (l.startsWith('+') || l.startsWith('-')) && MINE.test(l)));
if (kept.length !== 4) { console.error('expected 4 of my hunks, got ' + kept.length); process.exit(1); }
for (const h of kept) out.push(...h);
writeFileSync(process.env.TEMP + '\\app52.patch', header.join('\n') + '\n' + out.join('\n') + '\n');
console.log('patch written: ' + kept.length + ' hunks');