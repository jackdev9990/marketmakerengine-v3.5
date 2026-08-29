/* Live bars survive a restart.
 *
 * Exchange archives lag about a day, so today's bars exist only in the live recorder's memory.
 * Restart the server and everything since midnight is gone until tomorrow's catch-up fetches the
 * authoritative archive. It happened three times in two days - twice from my own deploys and once
 * from another session's - and the third one was visible as a two-thousand-dollar "gap" in the
 * chart between where yesterday's archive ended and where the live feed resumed. It looked like a
 * CME gap. Crypto trades through the weekend; it was missing data.
 *
 * The rules worth pinning are the ones that make this safe rather than merely present:
 *   - only CLOSED bars, because the forming one is not finished and one on disk is indistinguishable
 *     from a finished one;
 *   - idempotent, because the emit tick runs four times a second;
 *   - never replace a fuller bar with a thinner one, because a room rebuilt from a short REST seed
 *     holds less than what is already stored;
 *   - a window straddling midnight writes both days.
 *
 *   node tools/verify-persist.mjs
 */

import { existsSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { persistClosed, resetPersisted } from '../src/live/persist.ts';
import { datasetDir } from '../src/store/warehouse.ts';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const key = { venue: '_verify', symbol: 'TESTSYM', tickSize: 2, tfMs: 900_000 };
const dir = datasetDir(key);
const clean = () => { if (existsSync(dir)) rmSync(dir, { recursive: true, force: true }); };

clean();

const DAY = Date.UTC(2026, 7, 20);
const mk = (i, trades = 10) => ({
  timeStart: DAY + i * 900_000,
  timeEnd: DAY + (i + 1) * 900_000,
  open: 1, high: 2, low: 0, close: 1, volume: 100, trades, delta: 1, cvdClose: 0, poc: 1, cells: [],
});
const file = join(dir, '2026-08-20.ndjson');
const onDisk = () => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);

/* THE RULE THAT MATTERS MOST: a live room is opened at whatever tick and timeframe the client asks
   for, so writing unconditionally INVENTED datasets. Switching the tick control to 2 produced a
   t2_1m holding three days and a t2_5m holding one, and the reader then picked one of those over
   the real six-month grid - a chart with one day of bars and blank space where the rest should be.
   That is what "gaps in the chart" turned out to be. A dataset earns its existence by being
   backfilled from the exchange archive; this only ever tops one up. */
check('it does not invent a dataset', persistClosed(key, [mk(0), mk(1), mk(2)]) === 0);
check('and leaves no directory behind', !existsSync(dir));

// from here on, a dataset a backfill would have created
mkdirSync(dir, { recursive: true });

resetPersisted();
check('the forming bar is not written', persistClosed(key, [mk(0), mk(1), mk(2)]) === 2);
check('the closed ones are on disk', onDisk().length === 2, `${onDisk().length} bars`);
check('a single bar writes nothing', persistClosed(key, [mk(9)]) === 0);

check('writing the same bars again is a no-op', persistClosed(key, [mk(0), mk(1), mk(2)]) === 0);
check('one more close writes one more', persistClosed(key, [mk(0), mk(1), mk(2), mk(3)]) === 1);
check('and lands on disk', onDisk().length === 3, `${onDisk().length} bars`);

/* The dangerous case. A room seeded from a thousand recent trades holds a THINNER version of a bar
   than the one already stored from a full session, and overwriting would lose data to save it. */
resetPersisted();
persistClosed(key, [mk(0, 1), mk(1, 1), mk(5)]);
check('a thinner rebuild does not replace a fuller bar', onDisk()[0].trades === 10,
  `trades on disk: ${onDisk()[0].trades}`);

/* And the reverse: a fuller bar SHOULD replace a thinner one, or the first thin write wins
   forever and the day is permanently worse than what the recorder knows. */
resetPersisted();
persistClosed(key, [mk(0, 99), mk(1), mk(5)]);
check('a fuller bar does replace a thinner one', onDisk()[0].trades === 99,
  `trades on disk: ${onDisk()[0].trades}`);

/* Midnight. A live window straddles it once a day, every day. */
resetPersisted();
persistClosed(key, [{ ...mk(0), timeStart: DAY - 900_000 }, mk(0), mk(1)]);
check('a window over midnight writes both days',
  existsSync(join(dir, '2026-08-19.ndjson')) && existsSync(file));

/* Bars must come back in time order regardless of the order they arrived. */
resetPersisted();
clean();
mkdirSync(dir, { recursive: true });
persistClosed(key, [mk(3), mk(1), mk(2), mk(9)]);
const times = onDisk().map((b) => b.timeStart);
check('the file is written in time order',
  times.every((t, i) => i === 0 || t > times[i - 1]), JSON.stringify(times));

/* It must not touch the manifest: the nightly catch-up decides what to fetch from that, and a day
   marked done would never be replaced by the authoritative archive. */
check('the manifest is left alone', !existsSync(join(dir, '_manifest.json')));

clean();
console.log(`\n${failed ? failed + ' FAILING' : 'all live-persistence checks pass'}`);
process.exitCode = failed ? 1 : 0;
