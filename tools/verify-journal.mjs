/* The tape journal's restart-proof dedupe.
 *
 *   npx tsx tools/verify-journal.mjs
 *
 * A duplicated print is doubled volume in a cluster cell, and it looks exactly like real volume -
 * there is no way to spot it on the chart, which is why it ran for days. Measured 2026-08-23: our
 * journal carried 17.6% identical prints where the venue's own tape carries 1.70% of genuinely
 * separate fills at the same time, side, size and price.
 *
 * The in-memory exec-id set cannot help across a restart, and the floor timestamp that used to
 * guard the seed was wrong in both directions: leaky, because the journal is not time-ordered so
 * "the last line" is not the newest print; and over-strict, because it also dropped the downtime
 * tape a seed exists to recover.
 *
 * So the guard is a MULTISET of what the file already holds, and these are the four things it has
 * to get right.
 */
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { journalCounts, heldAlready, journalLine } from '../src/live/tapeJournal.ts';

const root = mkdtempSync(join(tmpdir(), 'lc-journal-'));
process.chdir(root);

const VENUE = 'bybit';
const SYMBOL = 'BTCUSD';
const DAY = '2026-08-23';
mkdirSync(join('data', 'journal', VENUE, SYMBOL), { recursive: true });

const trade = (ts, side, size, price) => ({ ts, side, size, price, venue: VENUE, symbol: SYMBOL });

/* The file already holds: two identical prints (a real sweep) and one other. */
const onDisk = [
  trade(1000, 'sell', 5, 77000),
  trade(1000, 'sell', 5, 77000),
  trade(1001, 'buy', 10, 77001),
];
writeFileSync(join('data', 'journal', VENUE, SYMBOL, `${DAY}.csv`),
  onDisk.map(journalLine).join('\n') + '\n');

const failures = [];
const notes = [];
const check = (what, cond, detail) => (cond ? notes.push(`  ok  ${what.padEnd(52)} ${detail}`) : failures.push(`${what}: ${detail}`));

/* 1. the multiset reads what is there, with multiplicity */
{
  const m = journalCounts(VENUE, SYMBOL, DAY);
  const dup = m.get(journalLine(onDisk[0]));
  const one = m.get(journalLine(onDisk[2]));
  check('the file is read as a multiset', dup === 2 && one === 1,
    `repeated print counted ${dup} (want 2), single counted ${one} (want 1)`);
}

/* 2. a print already on disk is skipped */
{
  const m = journalCounts(VENUE, SYMBOL, DAY);
  check('a print already on disk is skipped', heldAlready(m, trade(1001, 'buy', 10, 77001)) === true,
    'the seed does not re-write what the socket recorded');
}

/* 3. THE ONE THAT MATTERS: a genuine repeat is preserved.
 *
 * Two identical prints on disk, three in the seed's feed. Exactly one must be written. A guard
 * that dropped all three would silently delete a real fill; one that wrote all three would double
 * the level. Both are invisible on the chart. */
{
  const m = journalCounts(VENUE, SYMBOL, DAY);
  const t = trade(1000, 'sell', 5, 77000);
  const skipped = [heldAlready(m, t), heldAlready(m, t), heldAlready(m, t)];
  check('a genuine repeated fill is preserved', JSON.stringify(skipped) === '[true,true,false]',
    `skips were ${JSON.stringify(skipped)} (want [true,true,false] - two held, the third is new)`);
}

/* 4. tape the recorder genuinely MISSED is written.
 *
 * The old floor dropped everything at or before the last line's timestamp, which is exactly the
 * downtime window a seed exists to recover - so a reconnect permanently lost its own gap. An
 * older print that is not in the file has to pass. */
{
  const m = journalCounts(VENUE, SYMBOL, DAY);
  check('missing tape OLDER than the newest line passes', heldAlready(m, trade(999, 'buy', 7, 76999)) === false,
    'a reconnect can now recover the window it was away for');
}

/* 5. no file at all: a fresh day writes everything */
{
  const m = journalCounts(VENUE, SYMBOL, '1999-01-01');
  check('a day with no journal holds nothing', m.size === 0 && heldAlready(m, trade(1, 'buy', 1, 1)) === false,
    'a fresh day is not blocked');
}

for (const n of notes) console.log(n);
if (failures.length) {
  console.log('');
  for (const f of failures) console.log(`  FAIL  ${f}`);
}
console.log(`\n${notes.length + failures.length} journal checks, ${failures.length} failing`);
process.exitCode = failures.length ? 1 : 0;
