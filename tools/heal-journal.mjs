/* Heal a journal day that restart re-seeds duplicated.
 *
 * Before the seed floor existed, every process boot re-appended its thousand-trade REST seed to
 * a file that already held that tape. The block announces itself the only way it can: TIME JUMPS
 * BACKWARD at its first line. Legitimate identical prints exist (one taker sweeping eight equal
 * maker slices is eight real lines), so content dedupe would destroy real volume - the heal
 * drops exactly the lines that sit in the past, and keeps everything at or past the running
 * front, which is the same rule the live floor now enforces at write time.
 *
 *   node tools/heal-journal.mjs [YYYY-MM-DD]     (defaults to today UTC)
 */
import { readFileSync, writeFileSync, renameSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const day = process.argv[2] || new Date().toISOString().slice(0, 10);
const root = join('data', 'journal');
let files = 0;
for (const venue of existsSync(root) ? readdirSync(root) : []) {
  for (const symbol of readdirSync(join(root, venue))) {
    const file = join(root, venue, symbol, `${day}.csv`);
    if (!existsSync(file)) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    const kept = [];
    let front = 0;
    let dropped = 0;
    for (const line of lines) {
      if (!line) continue;
      const ts = Number(line.slice(0, line.indexOf(',')));
      if (!Number.isFinite(ts)) continue;
      if (ts < front) { dropped++; continue; }  // strictly in the past = a re-seeded block
      front = ts;
      kept.push(line);
    }
    if (dropped) {
      writeFileSync(file + '.tmp', kept.join('\n') + '\n');
      renameSync(file + '.tmp', file);
      console.log(`${venue}/${symbol} ${day}: dropped ${dropped} re-seeded lines, kept ${kept.length}`);
    } else {
      console.log(`${venue}/${symbol} ${day}: clean (${kept.length} lines)`);
    }
    files++;
  }
}
if (!files) console.log('no journal files for', day);
