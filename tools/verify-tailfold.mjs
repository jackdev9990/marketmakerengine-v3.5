/* A tail fold writes exactly the bars a full fold writes.
 *
 * WHY THIS HAS TO BE PROVEN RATHER THAN ARGUED. The recorder re-parses every dataset's whole day
 * journal at boot and every fifteen minutes. That cost grows all day - 586MB across fifteen
 * datasets by 06:30 on 2026-08-24, climbing about ninety an hour - and it is what took the site
 * down at 05:47 with a V8 OOM. Folding only the new tail is the fix, and it is the kind of fix
 * that is either exactly right or quietly wrong for a whole trading day.
 *
 * Two ways it can be quietly wrong, and both are checked here against a fully folded reference:
 *
 *  - THE SEAM. The tape replaces every bar it produced (see the merge in importTrades), so a tail
 *    that begins mid-bar replaces a complete bar with a partial one. Whatever the caller does about
 *    that, the bar has to come out whole.
 *  - THE RUNNING TOTAL. CVD chains from the last COMPLETED day, so a tail fold left to itself
 *    restarts the day's delta from yesterday's close at the moment the tail begins. The line would
 *    drop by a day's accumulation and stay wrong until midnight.
 *
 *   node tools/verify-tailfold.mjs
 */
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseTapeCsv, importTrades, journalOffsetFor, tailWindow } from '../src/ingest/importTape.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* The warehouse is addressed relative to the process's working directory, so the whole test runs
   inside a scratch directory and puts the real one back afterwards. */
const root = mkdtempSync(join(tmpdir(), 'tailfold-'));
const cwd = process.cwd();
const VENUE = 'testvenue';
const SYMBOL = 'TESTUSD';
const TICK = 1;
const TF = '1m';
let DAY = '2026-08-24';
let DAY_MS = Date.UTC(2026, 7, 24);

mkdirSync(join(root, 'data', 'bars', VENUE, SYMBOL, `t${TICK}_${TF}`), { recursive: true });
process.chdir(root);

/* A day of tape: ten hours, a print every two seconds, prices that actually move so the bars have
   shape, and both sides represented so delta is not degenerate.
 *
 * OR A REAL ONE, which is the version that matters and the reason this takes an argument:
 *
 *   node tools/verify-tailfold.mjs /opt/liquiditycharts/data/journal/binance-um/ETHUSDT/2026-08-24.csv
 *
 * Synthetic tape is regular, and regular is exactly where a seam bug hides - every bar the same
 * shape, every id the same length, no reconnect re-seeding the same prints, no minute with nothing
 * in it. Run it on the box against the file that actually broke the site before believing any of
 * this. The day is taken from the file itself so the flooring lands where the venue's day does. */
const REAL = process.argv[2];
let lines;
if (REAL) {
  lines = readFileSync(REAL, 'utf8').split('\n').filter(Boolean);
  console.log(`real tape: ${REAL}\n${lines.length} lines\n`);
} else {
  lines = [];
  let price = 60_000;
  for (let i = 0; i < 18_000; i++) {
    const ts = DAY_MS + i * 2000;
    price += ((i * 7919) % 11) - 5;
    const side = (i * 31) % 3 === 0 ? 'sell' : 'buy';
    lines.push(`${ts},${side},${((i % 13) + 1) / 4},${price},e${i}`);
  }
}
const journal = join(root, 'journal.csv');
writeFileSync(journal, `${lines.join('\n')}\n`);

/* Where the tape actually starts and ends, so the cut below lands inside it either way. */
const firstTs = Number(lines[0].split(',')[0]);
const lastTs = Number(lines[lines.length - 1].split(',')[0]);
if (REAL) {
  DAY_MS = Math.floor(firstTs / 86_400_000) * 86_400_000;
  DAY = new Date(DAY_MS).toISOString().slice(0, 10);
}

const barsPath = join(root, 'data', 'bars', VENUE, SYMBOL, `t${TICK}_${TF}`, `${DAY}.ndjson`);
const readBars = () => (existsSync(barsPath)
  ? readFileSync(barsPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : []);
const clear = () => { if (existsSync(barsPath)) writeFileSync(barsPath, ''); };

/* ------------------------------------------------------------------- the reference: fold it all */

clear();
importTrades(VENUE, SYMBOL, parseTapeCsv(journal, VENUE, SYMBOL));
const full = readBars();
check('the reference fold produced a day of bars', full.length > 100, `${full.length} bars`);

/* --------------------------------------------------- the same day, folded in two passes instead */

/* Pass one: everything up to a bar boundary six hours in. Pass two: the tail from there. This is
   what the recorder does every fifteen minutes, in miniature. */
const CUT = Math.floor(((firstTs + lastTs) / 2) / 60_000) * 60_000;
clear();
/* Spreading two million elements into push() overflows the stack - a real journal has that
   many lines, which is exactly why this runs against one. Rebuild the map instead. */
const before = (map, at) => new Map([...map.entries()].map(([d, l]) => [d, l.filter((t) => t.ts < at)]));
const head = before(parseTapeCsv(journal, VENUE, SYMBOL), CUT);
importTrades(VENUE, SYMBOL, head);
const afterHead = readBars();
check('the first pass wrote the earlier part of the day', afterHead.length > 50 && afterHead.length < full.length,
  `${afterHead.length} of ${full.length} bars`);

const offset = journalOffsetFor(journal, CUT);
check('the seek found the cut without reading the file', offset > 0 && offset < readFileSync(journal, 'utf8').length,
  `offset ${offset}`);

const tail = parseTapeCsv(journal, VENUE, SYMBOL, offset);
const tailTrades = [...tail.values()].flat();
/* Math.min(...) over two million values overflows the stack too - a reduce does not. */
let earliest = Infinity;
for (const t of tailTrades) if (t.ts < earliest) earliest = t.ts;
let wanted = 0;
for (const l of lines) if (Number(l.split(',')[0]) >= CUT) wanted++;
/* NOT "earliest === CUT": real tape has no print at the exact millisecond of a bar boundary,
   and the synthetic tape did - which is the whole argument for running this against a real file.
   What matters is that nothing before the cut leaks in and nothing after it is lost. */
check('the tail starts at the cut, with nothing before it and nothing missing',
  tailTrades.length > 0 && earliest >= CUT && tailTrades.length === wanted,
  `${tailTrades.length} trades from ${earliest} (cut ${CUT}, +${earliest - CUT}ms), expected ${wanted}`);

importTrades(VENUE, SYMBOL, tail, CUT);
const twoPass = readBars();

/* ------------------------------------------------------------------------------ they must match */

check('two passes wrote the same number of bars as one', twoPass.length === full.length,
  `${twoPass.length} vs ${full.length}`);

const differ = [];
for (let i = 0; i < Math.min(full.length, twoPass.length); i++) {
  if (JSON.stringify(full[i]) !== JSON.stringify(twoPass[i])) differ.push(i);
}
check('and every bar is identical, field for field', differ.length === 0,
  differ.length
    ? `${differ.length} differ, first at bar ${differ[0]} (${new Date(full[differ[0]].timeStart).toISOString()})\n`
      + `        full: ${JSON.stringify(full[differ[0]]).slice(0, 200)}\n`
      + `        tail: ${JSON.stringify(twoPass[differ[0]]).slice(0, 200)}`
    : '');

/* Called out on its own, because it is the failure that would be invisible on a chart until
   somebody looked at the delta line and did not believe it. */
const cvdOk = full.every((b, i) => b.cvdClose === twoPass[i]?.cvdClose);
check('the CVD runs unbroken across the seam', cvdOk,
  (() => {
    const at = full.findIndex((b, i) => b.cvdClose !== twoPass[i]?.cvdClose);
    return at < 0 ? '' : `first break at bar ${at}: ${full[at].cvdClose} vs ${twoPass[at]?.cvdClose}`;
  })());

/* A tail that starts before anything was written must behave exactly like a full fold. */
clear();
importTrades(VENUE, SYMBOL, parseTapeCsv(journal, VENUE, SYMBOL, 0), DAY_MS);
const fromNothing = readBars();
check('a tail fold of a day with no bars yet is just a full fold',
  JSON.stringify(fromNothing) === JSON.stringify(full),
  `${fromNothing.length} vs ${full.length} bars`);

/* --------------------------------------------- and why the caller must cut on a bar boundary

 * Not a nicety. A tail that begins in the middle of a bar rebuilds that bar from half its trades
 * and the merge lets it replace the whole one, so the seam bar comes out with the wrong open, the
 * wrong volume and a delta that never happened. It is one bar in a day - invisible unless somebody
 * is looking at exactly it, which on a footprint chart is the entire point of the product.
 *
 * This asserts the damage exists, so that the flooring in the recorder can never be quietly
 * dropped as redundant. */
{
  clear();
  const midCut = CUT + 20_000;            // twenty seconds into a one-minute bar
  const head2 = before(parseTapeCsv(journal, VENUE, SYMBOL), midCut);
  importTrades(VENUE, SYMBOL, head2);
  importTrades(VENUE, SYMBOL, parseTapeCsv(journal, VENUE, SYMBOL, journalOffsetFor(journal, midCut)), midCut);
  const ragged = readBars();
  const seamAt = Math.floor(midCut / 60_000) * 60_000;
  const seam = ragged.find((b) => b.timeStart === seamAt);
  const want = full.find((b) => b.timeStart === seamAt);
  check('cutting mid-bar DOES damage the seam bar, which is why the recorder floors to a boundary',
    !!seam && !!want && JSON.stringify(seam) !== JSON.stringify(want),
    'if this ever passes silently, the flooring below became load-bearing without a test');
}

/* ------------------------------------------------------- the window the recorder actually picks

 * tailWindow decides where each fold starts, from what is already on disk. Everything above proves
 * a correct window produces a correct fold; this proves the window is correct. */
{
  clear();
  check('with nothing on disk it folds the whole day', tailWindow(VENUE, SYMBOL, DAY) === undefined);

  importTrades(VENUE, SYMBOL, parseTapeCsv(journal, VENUE, SYMBOL));
  const w = tailWindow(VENUE, SYMBOL, DAY);
  const newest = Math.max(...readBars().map((b) => b.timeStart));
  check('with a full day on disk it rewinds an hour from the newest bar',
    w !== undefined && w === newest - 3_600_000,
    `window ${w && new Date(w).toISOString()}, newest bar ${new Date(newest).toISOString()}`);
  check('and lands on a bar boundary', w !== undefined && w % 60_000 === 0);

  /* A SECOND GRID THAT IS BEHIND MUST PULL THE WINDOW BACK. Two grids share one journal, and if
     the window is taken from the grid that is ahead, the one behind never gets the bars between
     them - a hole that would never fill, because every later fold starts even later. */
  const slowDir = join(root, 'data', 'bars', VENUE, SYMBOL, `t${TICK}_5m`);
  mkdirSync(slowDir, { recursive: true });
  const behind = DAY_MS + 2 * 3_600_000;
  writeFileSync(join(slowDir, `${DAY}.ndjson`), `${JSON.stringify({
    timeStart: behind, timeEnd: behind + 300_000, open: 1, high: 1, low: 1, close: 1,
    cells: [], totalBid: 0, totalAsk: 0, delta: 0, volume: 0, trades: 0, cvdClose: 0,
  })}\n`);
  const pulled = tailWindow(VENUE, SYMBOL, DAY);
  check('a grid that is behind pulls the window back to itself, so it cannot be stranded',
    pulled !== undefined && pulled <= behind && pulled === Math.floor((behind - 3_600_000) / 300_000) * 300_000,
    `window ${pulled && new Date(pulled).toISOString()}, laggard at ${new Date(behind).toISOString()}`);
  check('and the boundary is the COARSEST grid, so every grid gets whole bars',
    pulled !== undefined && pulled % 300_000 === 0);

  rmSync(slowDir, { recursive: true, force: true });
}

/* ------------------------------------------------------------------------------- the seek alone */

check('a mark before the file folds everything', journalOffsetFor(journal, DAY_MS - 1) === 0);
check('a mark after the file folds nothing',
  journalOffsetFor(journal, DAY_MS + 86_400_000) === readFileSync(journal, 'utf8').length);
check('a missing file seeks to the start rather than throwing',
  journalOffsetFor(join(root, 'nope.csv'), CUT) === 0);

{
  /* Out of order is the one thing the search cannot survive, so it has to detect it and give up. */
  const jumbled = join(root, 'jumbled.csv');
  writeFileSync(jumbled, `${[...lines].reverse().join('\n')}\n`);
  check('a journal that is not in time order falls back to folding all of it',
    journalOffsetFor(jumbled, CUT) === 0);
}

process.chdir(cwd);
rmSync(root, { recursive: true, force: true });

console.log(failed ? `\n${failed} check(s) failed` : '\na tail fold is a full fold');
process.exitCode = failed ? 1 : 0;
