/* THE HYPERLIQUID TAPE, END TO END, AGAINST THE LIVE SOCKET.
 *
 * This venue is the only one here whose orderflow cannot be checked against anything after the
 * fact: there is no bulk archive to re-download and diff a day against, and no historical trades
 * endpoint to ask twice. If the aggressor mapping is inverted, or the fill id is wrong, or the
 * colon in a HIP-3 ticker never reaches the disk, nothing later will notice - the volume will be
 * exactly right and the delta will be exactly upside down.
 *
 * So it is checked while it happens, on a real socket, in a temporary data root:
 *
 *   1. THE SOCKET SPEAKS AT ALL. Subscribe frames are one per market on this venue; a feed that
 *      sent one frame for all of them would connect, look healthy and hear only the first coin.
 *   2. A COLON SURVIVES THE ROUND TRIP. `xyz:GOLD` is journalled, folded and read back as
 *      `xyz:GOLD`, from a directory named `xyz~GOLD` - the encoding the whole HIP-3 side depends
 *      on, and the one thing that is a hard error on Windows rather than a silent difference.
 *   3. THE AGGRESSOR IS NOT INVERTED. Hyperliquid names the side that CROSSED, where every other
 *      feed in the file names the passive one. Checked by tick test against the tape itself: a
 *      taker buy lifts the ask and prints up, a taker sell hits the bid and prints down. An
 *      inverted mapping puts upticks on 'sell' and fails this by a mile rather than by a margin.
 *   4. THE FOLD BUILDS A REAL FOOTPRINT. Cells with both sides, a delta that is the difference of
 *      them, and a volume that is the sum - the things a candle-only venue could never answer and
 *      the entire reason for recording this tape.
 *
 * It needs the internet and it needs the market to be moving, so it takes as long as it takes to
 * see enough prints rather than a fixed sleep. BTC is the witness for the tick test because it is
 * the only book here guaranteed to print hundreds of times in a minute at any hour.
 *
 *   node --import tsx tools/verify-hltape.mjs
 *   node --import tsx tools/verify-hltape.mjs --seconds 120
 */
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const WITNESS = arg('coin', 'BTC');
const HIP3 = arg('hip3', 'xyz:GOLD');
const MAX_SECONDS = Number(arg('seconds', 90));
/* Enough prints for a tick test to mean something. Under a hundred, one quiet minute on a thin
   book reads as an inverted mapping. */
const WANT_PRINTS = Number(arg('prints', 150));

let failed = 0;
const check = (name, cond, detail) => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  - ${detail}` : ''}`);
  if (!cond) failed++;
};

/* A TEMPORARY DATA ROOT, because every path in this codebase is relative to the working directory
   and a gate must not append to the journal the recorder is folding. */
const root = mkdtempSync(join(tmpdir(), 'hltape-'));
const cwd = process.cwd();
process.chdir(root);

const { tapeFeedFor } = await import(`file://${cwd.replace(/\\/g, '/')}/src/live/feeds.ts`);
const { journalTrade, flushJournal, journalDir, setJournalRecording } =
  await import(`file://${cwd.replace(/\\/g, '/')}/src/live/tapeJournal.ts`);
const { parseTapeCsv, importTrades } =
  await import(`file://${cwd.replace(/\\/g, '/')}/src/ingest/importTape.ts`);
const { ensureGrid, hlTick, gridLabel } =
  await import(`file://${cwd.replace(/\\/g, '/')}/src/live/recordScope.ts`);
const { fsSymbol } = await import(`file://${cwd.replace(/\\/g, '/')}/src/util/symbolPath.ts`);

console.log('the tick maths');
check('BTC at 79,006 steps by a dollar', hlTick(79006, 5) === 1, `got ${hlTick(79006, 5)}`);
check('ETH at 2,888 steps by a tenth', hlTick(2888, 4) === 0.1, `got ${hlTick(2888, 4)}`);
check('SOL at 130 steps by a cent', hlTick(130, 2) === 0.01, `got ${hlTick(130, 2)}`);
check('a sub-cent coin never reaches exponent notation', !gridLabel(hlTick(0.0051, 0)).includes('e'),
  gridLabel(hlTick(0.0051, 0)));
check('the grid label parses as a dataset directory', /^t[\d.]+_1m$/.test(gridLabel(hlTick(79006, 5))),
  gridLabel(hlTick(79006, 5)));

console.log('\nthe live socket');
const feed = tapeFeedFor('hyperliquid');
check('the venue has a feed', !!feed);
if (!feed) {
  process.chdir(cwd);
  rmSync(root, { recursive: true, force: true });
  process.exitCode = 1;
  throw new Error('no hyperliquid feed registered');
}

setJournalRecording(true);
/* The room's own tape, so the check reads exactly what the journal was handed. */
const seen = { [WITNESS]: [], [HIP3]: [] };
for (const symbol of [WITNESS, HIP3]) {
  feed.subscribeTape(symbol, (trades) => {
    for (const t of trades) seen[symbol].push(t);
  });
}

const started = Date.now();
while (seen[WITNESS].length < WANT_PRINTS && Date.now() - started < MAX_SECONDS * 1000) {
  await new Promise((r) => setTimeout(r, 1000));
}
const waited = Math.round((Date.now() - started) / 1000);
check(`${WITNESS} printed within ${MAX_SECONDS}s`, seen[WITNESS].length >= WANT_PRINTS,
  `${seen[WITNESS].length} prints in ${waited}s`);
check(`${HIP3} subscribed on its own frame`, seen[HIP3].length > 0,
  `${seen[HIP3].length} prints - a second frame is the only way this book is heard`);

/* THE TICK TEST. A taker buy lifts the ask and prints up; a taker sell hits the bid and prints
   down. Ties are skipped - a print at the same price says nothing about who crossed. */
let up = 0, upBuy = 0, down = 0, downSell = 0;
const tape = seen[WITNESS];
for (let i = 1; i < tape.length; i++) {
  const d = tape[i].price - tape[i - 1].price;
  if (d > 0) { up++; if (tape[i].side === 'buy') upBuy++; }
  else if (d < 0) { down++; if (tape[i].side === 'sell') downSell++; }
}
const upPct = up ? (100 * upBuy) / up : 0;
const downPct = down ? (100 * downSell) / down : 0;
console.log('\nthe aggressor');
check('upticks classify as taker buys', up >= 10 && upPct >= 80,
  `${upPct.toFixed(1)}% of ${up} upticks`);
check('downticks classify as taker sells', down >= 10 && downPct >= 80,
  `${downPct.toFixed(1)}% of ${down} downticks`);

console.log('\nthe journal and the fold');
await flushJournal();
for (const symbol of [WITNESS, HIP3]) {
  const dir = journalDir('hyperliquid', symbol);
  check(`${symbol} journalled under ${fsSymbol(symbol)}`, existsSync(dir), dir);
  if (!existsSync(dir)) continue;
  const day = readdirSync(dir).filter((f) => f.endsWith('.csv')).sort().pop();
  if (!day) { check(`${symbol} wrote a day file`, false); continue; }

  const tick = symbol === WITNESS ? hlTick(tape[0]?.price ?? 79006, 5) : 0.1;
  ensureGrid({ venue: 'hyperliquid', symbol, tick });
  const byDay = parseTapeCsv(join(dir, day), 'hyperliquid', symbol, 0);
  const results = importTrades('hyperliquid', symbol, byDay);
  check(`${symbol} folded into a grid`, results.length > 0, `${results.length} dataset(s)`);

  const barsDir = join('data', 'bars', 'hyperliquid', fsSymbol(symbol), gridLabel(tick));
  const files = existsSync(barsDir) ? readdirSync(barsDir).filter((f) => f.endsWith('.ndjson')) : [];
  check(`${symbol} wrote bars to ${gridLabel(tick)}`, files.length > 0, `${files.length} day file(s)`);
  if (!files.length) continue;

  const { readFileSync } = await import('node:fs');
  const bars = readFileSync(join(barsDir, files[0]), 'utf8').split('\n')
    .filter(Boolean).map((l) => JSON.parse(l));
  const withCells = bars.filter((b) => b.cells?.length);
  check(`${symbol} bars carry footprint cells`, withCells.length > 0,
    `${withCells.length} of ${bars.length} bars`);
  if (!withCells.length) continue;

  /* The three identities that make a footprint a footprint rather than a decorated candle. */
  const bad = withCells.filter((b) => {
    const bid = b.cells.reduce((n, c) => n + c.bidVol, 0);
    const ask = b.cells.reduce((n, c) => n + c.askVol, 0);
    const near = (x, y) => Math.abs(x - y) < 1e-6 * Math.max(1, Math.abs(x), Math.abs(y));
    return !near(bid + ask, b.volume) || !near(ask - bid, b.delta)
      || !near(bid, b.totalBid) || !near(ask, b.totalAsk);
  });
  check(`${symbol} cells sum to the bar`, bad.length === 0, `${bad.length} of ${withCells.length} disagree`);
  const twoSided = withCells.filter((b) => b.totalBid > 0 && b.totalAsk > 0);
  check(`${symbol} bars have both sides`, twoSided.length > 0,
    `${twoSided.length} of ${withCells.length} - a one-sided tape is an inverted or dropped side`);
}

process.chdir(cwd);
/* The socket is still open and Windows will not delete a directory somebody has a handle in, so a
   temp folder left behind is a tidiness problem rather than a failed check. */
try {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} catch {
  console.log(`  (left ${root} behind - the feed still holds it open)`);
}
console.log(failed
  ? `\n${failed} check(s) failed`
  : '\nthe hyperliquid tape records, folds and reads back as a real footprint');
process.exitCode = failed ? 1 : 0;
process.exit(failed ? 1 : 0);
