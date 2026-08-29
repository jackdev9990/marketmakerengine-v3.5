/* Duplicate prints in the tape journal: the same trade written twice is doubled volume that
 * looks exactly like real volume. Keyed on the whole line, which is ts,side,size,price. */
import { readFileSync } from 'node:fs';
const f = process.argv[2];
const raw = readFileSync(f, 'utf8').split('\n').filter(Boolean);
const seen = new Map();
let dup = 0, dupVol = 0, total = 0, vol = 0;
const worst = new Map();
for (const line of raw) {
  const p = line.split(',');
  if (p.length < 4) continue;
  total++; vol += Number(p[2]) || 0;
  const n = (seen.get(line) ?? 0) + 1;
  seen.set(line, n);
  if (n > 1) {
    dup++; dupVol += Number(p[2]) || 0;
    const hh = new Date(Number(p[0])).toISOString().slice(11, 16);
    worst.set(hh, (worst.get(hh) ?? 0) + 1);
  }
}
console.log(`${f}`);
console.log(`  ${total.toLocaleString()} prints, ${dup.toLocaleString()} exact duplicates (${(dup / total * 100).toFixed(2)}%)`);
console.log(`  volume ${Math.round(vol).toLocaleString()}, duplicated ${Math.round(dupVol).toLocaleString()} (${(dupVol / vol * 100).toFixed(2)}%)`);
const top = [...worst].sort((a, b) => b[1] - a[1]).slice(0, 8);
if (top.length) console.log('  worst minutes: ' + top.map(([h, n]) => `${h}:${n}`).join('  '));
