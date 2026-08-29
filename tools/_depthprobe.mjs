/* What does a day of recorded book actually cost, and does the whole path work on live data?
 *
 * Estimating this was not good enough: the answer depends on how many bins a real ladder fills at
 * the step the recorder picks, which is a property of Bybit's book and not of arithmetic.
 *
 *   npx tsx tools/_depthprobe.mjs [seconds]
 *
 * It writes WITHOUT taking the recorder lock, which is what makes it a probe and not a recorder:
 * do not run it while a server on this machine holds the lock, or two writers interleave in one
 * file and every row before the second header is skipped on the way back in.
 */
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { recordDepth, setDepthRecording, depthJournalStatus, readDepthGrid, decodeRow } from '../src/live/depthJournal.js';

const SECONDS = Number(process.argv[2] ?? 60);
const SYMBOL = 'BTCUSD';
const day = new Date().toISOString().slice(0, 10);
const file = join('data', 'depth', 'bybit', SYMBOL, `${day}.csv`);
const before = existsSync(file) ? statSync(file).size : 0;
const t0 = Date.now();

setDepthRecording(true);
recordDepth('bybit', SYMBOL);
console.log(`recording ${SYMBOL} for ${SECONDS}s at DEPTH_SNAP_MS=${process.env.DEPTH_SNAP_MS ?? 10000}...`);

await new Promise((r) => setTimeout(r, SECONDS * 1000));

const st = depthJournalStatus()[0];
/* The writer may have opened a NEW SEGMENT - a day whose step changed is more than one file - so
   the bytes it reports are the truth and a stat of the base file is not. */
const size = existsSync(file) ? statSync(file).size : 0;
const grew = st?.bytes ?? (size - before);
const secs = (Date.now() - t0) / 1000;

console.log('\nstatus     ', JSON.stringify(st));
console.log('file       ', st?.file ?? file);
console.log(`rows       ${st?.rows ?? 0} in ${secs.toFixed(0)}s`);
console.log(`bytes      ${grew} (${(grew / Math.max(1, st?.rows ?? 1) / 1024).toFixed(2)} KB/row)`);
console.log(`per day    ${((grew / secs) * 86400 / 1e6).toFixed(1)} MB/symbol-day`);

if (size) {
  const text = readFileSync(file, 'utf8');
  const lines = text.trim().split('\n');
  console.log('header     ', lines[0]);
  const last = decodeRow(lines[lines.length - 1]);
  console.log(`last row   mid ${last?.mid}  ${last?.cells.length} bins`);

  const grid = await readDepthGrid({
    venue: 'bybit', symbol: SYMBOL,
    from: t0 - 1000, to: Date.now(),
    priceLo: (last?.mid ?? 0) * 0.985, priceHi: (last?.mid ?? 0) * 1.015,
    rows: 300, cols: 60,
  });
  const lit = grid ? grid.grid.reduce((n, q) => n + (q ? 1 : 0), 0) : 0;
  console.log(`grid       ${grid?.cols}x${grid?.rows}, ${grid?.filled} recorded columns, ${lit} lit cells, max ${Math.round(grid?.max ?? 0)}`);
  console.log(`step       $${grid?.fileStep}/bin, cadence ${grid?.cadenceMs}ms`);
}
process.exit(0);
