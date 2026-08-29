/* Where do duplicate prints sit relative to each other? Adjacent means one batch wrote a line
 * twice; far apart means two different writers (a REST seed re-recording the socket's tape). */
import { readFileSync } from 'node:fs';
const raw = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean);
const first = new Map();
const gaps = [];
let adjacent = 0;
for (let i = 0; i < raw.length; i++) {
  const prev = first.get(raw[i]);
  if (prev === undefined) { first.set(raw[i], i); continue; }
  const g = i - prev;
  gaps.push(g);
  if (g <= 2) adjacent++;
  first.set(raw[i], i);
}
gaps.sort((a, b) => a - b);
const pct = (p) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] ?? 0;
console.log(`${process.argv[2]}`);
console.log(`  ${gaps.length} duplicate occurrences`);
console.log(`  adjacent (gap<=2): ${adjacent}  (${(adjacent / Math.max(1, gaps.length) * 100).toFixed(1)}%)`);
console.log(`  gap p10=${pct(0.1)} p50=${pct(0.5)} p90=${pct(0.9)} max=${gaps[gaps.length - 1] ?? 0}`);
/* And is the file time-ordered? A seed appends OLDER tape after newer, which is what makes
   "the last line" the wrong thing to floor a later seed against. */
let backsteps = 0, maxBack = 0;
let prevTs = -Infinity;
for (const l of raw) {
  const t = Number(l.slice(0, l.indexOf(',')));
  if (t < prevTs) { backsteps++; maxBack = Math.max(maxBack, prevTs - t); }
  prevTs = Math.max(prevTs, t);
}
console.log(`  out-of-order lines: ${backsteps}, largest backstep ${(maxBack / 1000).toFixed(1)}s`);
