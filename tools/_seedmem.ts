/* WHAT THE SEED COSTS, in bytes, before it is allowed near a box with 210MB of headroom.
 *
 * The first version of this feature was measured on nothing and took the site down. This runs the
 * seed the way production would - every recorded symbol, one room each, back to back - and reports
 * the peak heap it moves.
 */
import { journalReplay } from '../src/live/tapeJournal.js';
import { FootprintAccumulator } from '../src/aggregate/accumulator.js';
import { readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const TF_MS = 30 * 60_000;
const pairs: Array<[string, string]> = [];
const isDir = (p: string) => { try { return statSync(p).isDirectory(); } catch { return false; } };
for (const venue of readdirSync(join('data', 'journal'))) {
  const dir = join('data', 'journal', venue);
  if (!isDir(dir)) continue;              // the recorder lock file lives here too
  for (const symbol of readdirSync(dir)) {
    if (isDir(join(dir, symbol))) pairs.push([venue, symbol]);
  }
}
console.log(`${pairs.length} symbol(s) with a journal\n`);

const mb = (n: number) => (n / 1024 / 1024).toFixed(1) + 'MB';
global.gc?.();
const base = process.memoryUsage().heapUsed;
let peak = base;
let total = 0;
const t0 = Date.now();

for (const [venue, symbol] of pairs) {
  const acc = new FootprintAccumulator(10, TF_MS);
  const barStart = Math.floor(Date.now() / TF_MS) * TF_MS;
  const started = Date.now();
  const n = journalReplay(venue, symbol, barStart, (t) => acc.add(t));
  total += n;
  const now = process.memoryUsage().heapUsed;
  if (now > peak) peak = now;
  const { bars } = acc.finish(0);
  const bar = bars.find((b) => b.timeStart === barStart);
  console.log(`${venue}/${symbol}`.padEnd(28)
    + `${String(n).padStart(6)} prints  ${String(Date.now() - started).padStart(4)}ms  `
    + `vol=${bar ? Math.round(bar.volume) : 0}  heap ${mb(now)}`);
}

global.gc?.();
const after = process.memoryUsage().heapUsed;
console.log(`\n${total} prints replayed in ${Date.now() - t0}ms`);
console.log(`heap: base ${mb(base)}  peak ${mb(peak)}  after ${mb(after)}`);
console.log(`peak above base: ${mb(peak - base)}   retained: ${mb(after - base)}`);
/* The box has about 210MB of headroom above its idle 500MB, shared with atjliquidity. Anything
   that moves the heap by tens of megabytes for a seed does not belong on it. */
const ok = peak - base < 40 * 1024 * 1024 && after - base < 8 * 1024 * 1024;
console.log(ok ? '\nfits the box' : '\nTOO BIG FOR THE BOX - do not ship');
process.exitCode = ok ? 0 : 1;
