/* The integrity check's hour is the same hour, seeked or scanned.
 *
 * journalHourVolume used to read a whole day journal and split it to add up sixty minutes. It now
 * binary-searches both ends of the hour and reads only what lies between them. That is only a safe
 * trade if the number does not move, which is what this checks - against a REAL journal, for every
 * hour of the day it covers, including the ones that make a seek awkward:
 *
 *   the first hour     the offset search answers 0 because the file already starts in range
 *   the last hour      the far end is past EOF
 *   an empty hour      before recording began, or after it stopped: must stay null, not zero
 *   a boundary hour    a print landing exactly on the hour goes to the hour that starts there
 *
 * COMPLETED HOURS ONLY, and not to be lenient. Today's journal is being appended to by a live
 * socket while this runs, so the hour in progress is a different hour by the time the second
 * implementation reads it - the two answers differed by 226 units on the first run purely because
 * one read the file later than the other. checkSymbol only ever asks for the last COMPLETED hour,
 * so an open one is a case that never happens in use.
 *
 * A wrong answer here is not a wrong chart - it is a false "the record disagrees with the venue"
 * warning, or a real one that stops being printed.
 *
 *   node tools/verify-hourvol.mjs                 # picks the largest journal it can find
 *   node tools/verify-hourvol.mjs BTCUSD 2026-08-24
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { journalHourVolume } from '../src/live/integrity.ts';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* Exactly what it did before, kept here so the comparison is against the old behaviour rather
   than against my idea of it. */
function wholeFileHourVolume(file, hourStart) {
  if (!existsSync(file)) return null;
  const end = hourStart + 3_600_000;
  let sum = 0;
  let any = false;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const c1 = line.indexOf(',');
    const ts = Number(line.slice(0, c1));
    if (!(ts >= hourStart && ts < end)) continue;
    const c2 = line.indexOf(',', c1 + 1);
    const c3 = line.indexOf(',', c2 + 1);
    const qty = Number(line.slice(c2 + 1, c3));
    if (Number.isFinite(qty)) { sum += qty; any = true; }
  }
  return any ? sum : null;
}

let symbol = process.argv[2];
let day = process.argv[3];
if (!symbol || !day) {
  /* The biggest bybit journal on disk: the seek is worth the most where the file is largest, and
     a small one would pass this without exercising anything. */
  const root = join('data', 'journal', 'bybit');
  let best = null;
  for (const s of existsSync(root) ? readdirSync(root) : []) {
    for (const f of readdirSync(join(root, s))) {
      if (!f.endsWith('.csv')) continue;
      const size = statSync(join(root, s, f)).size;
      if (!best || size > best.size) best = { symbol: s, day: f.replace(/\.csv$/, ''), size };
    }
  }
  if (!best) {
    console.log('no bybit journal on disk - nothing to check against');
    process.exit(0);
  }
  symbol = best.symbol;
  day = best.day;
}

const file = join('data', 'journal', 'bybit', symbol, `${day}.csv`);
if (!existsSync(file)) {
  console.log(`no journal at ${file} - nothing to check against`);
  process.exit(0);
}
const mb = (statSync(file).size / 1048576).toFixed(1);
console.log(`bybit ${symbol} ${day}  ${mb}MB\n`);

const dayStart = Date.parse(`${day}T00:00:00Z`);
let seekedMs = 0;
let wholeMs = 0;
let compared = 0;
let withData = 0;

const now = Date.now();
let skipped = 0;
for (let h = 0; h < 24; h++) {
  const hourStart = dayStart + h * 3_600_000;
  if (hourStart + 3_600_000 > now) { skipped++; continue; }   // still being written; see the note
  const t0 = Date.now();
  const seeked = journalHourVolume(symbol, hourStart);
  seekedMs += Date.now() - t0;
  const t1 = Date.now();
  const whole = wholeFileHourVolume(file, hourStart);
  wholeMs += Date.now() - t1;
  compared++;
  if (whole !== null) withData++;
  /* Exact equality: the same lines added in the same order give the same float. A tolerance here
     would hide the case this exists to catch, which is a boundary line counted or missed. */
  const same = seeked === whole;
  if (!same) {
    check(`${String(h).padStart(2, '0')}:00 sums the same`, false,
      `seeked ${seeked}, whole-file ${whole}`);
  }
}

check(`all ${compared} completed hours sum the same, seeked or scanned (${withData} with data`
  + `${skipped ? `, ${skipped} still open` : ''})`, failed === 0);
/* An hour nowhere near the file must be null rather than 0 - a 0 would read as "we recorded
   nothing that hour", which is a warning, where null means "no comparison to make". */
check('an hour the journal does not cover stays null',
  journalHourVolume(symbol, dayStart - 30 * 86_400_000) === null);
console.log(`\n        ${compared} hours: seeked ${seekedMs}ms, whole-file ${wholeMs}ms`
  + `${wholeMs > 0 ? ` - ${(wholeMs / Math.max(seekedMs, 1)).toFixed(0)}x` : ''}`);

console.log(failed ? `\n${failed} check(s) failed` : '\nthe seeked hour is the same hour');
process.exitCode = failed ? 1 : 0;
