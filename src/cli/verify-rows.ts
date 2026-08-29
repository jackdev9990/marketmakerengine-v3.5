/* ROW BY ROW, against the venue's own published trades.
 *
 *   npm run verify:rows -- BTCUSD 2026-08-22 5 10 [https://liquiditycharts.xyz]
 *                          symbol  day        tf tick  server
 *
 * verify:tape proves a BAR carries the volume the venue saw. That is necessary and not sufficient:
 * a ladder can total correctly and still put the volume on the wrong rungs, and the ladder is what
 * a footprint chart actually is. So this rebuilds every cell of a day straight from Bybit's own
 * daily trade dump - the authoritative record, not our recording - and compares it cell for cell
 * with what the server serves.
 *
 * It reports the three ways a ladder can be wrong, because they have different causes:
 *   MISSING / EXTRA rows - the bucket grid is offset from the venue's, or bars are misaligned
 *   WRONG SPLIT         - bid and ask swapped or misattributed, right total
 *   WRONG TOTAL         - duplicated or lost prints in that cell
 */
import { bybit } from '../venues/bybit.js';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import type { FootprintBar } from '../types.js';

const SYMBOL = process.argv[2] ?? 'BTCUSD';
const DATE = process.argv[3] ?? '2026-08-22';
const TF_MS = Number(process.argv[4] ?? 5) * 60_000;
const TICK = Number(process.argv[5] ?? 10);
const SERVER = process.argv[6] ?? 'http://localhost:8080';

const hhmm = (ms: number): string => new Date(ms).toISOString().slice(11, 16);
const n = (x: number) => Math.round(x).toLocaleString('en-US');

async function main(): Promise<void> {
  const res = await fetch(
    `${SERVER}/api/bars?symbol=${SYMBOL}&venue=bybit&tick=${TICK}&tf=${TF_MS / 60_000}`
      + `&from=${DATE}&to=${DATE}`,
    { signal: AbortSignal.timeout(60_000) },
  );
  if (!res.ok) throw new Error(`${SERVER} answered ${res.status}`);
  const served = (await res.json()) as { tick: number; bars: FootprintBar[] };
  if (served.tick !== TICK) {
    console.log(`  note: server served tick ${served.tick}, not ${TICK} - comparing at ${served.tick}`);
  }
  const tick = served.tick;

  const acc = new FootprintAccumulator(tick, TF_MS);
  const count = await bybit.streamDay!(SYMBOL, DATE, (t) => acc.add(t));
  if (count === null) {
    console.log(`${SYMBOL} ${DATE}: Bybit has not published that day yet`);
    return;
  }
  const truth = new Map(acc.finish(0).bars.map((b) => [b.timeStart, b]));
  console.log(`\n${SYMBOL} ${DATE}  ${TF_MS / 60_000}m  $${tick} rows  |  venue dump: ${count.toLocaleString()} trades`);
  console.log(`server: ${SERVER}\n`);

  let barsChecked = 0;
  let cellsChecked = 0;
  let missing = 0;
  let extra = 0;
  let wrongTotal = 0;
  let wrongSplit = 0;
  const examples: string[] = [];

  for (const bar of served.bars) {
    const t = truth.get(bar.timeStart);
    if (!t) continue;
    barsChecked++;
    const mine = new Map(bar.cells.map((c) => [c.price, c]));
    const theirs = new Map(t.cells.map((c) => [c.price, c]));

    for (const [price, c] of theirs) {
      const m = mine.get(price);
      cellsChecked++;
      if (!m) {
        missing++;
        if (examples.length < 12) examples.push(`  ${hhmm(bar.timeStart)} ${price}  MISSING - venue has bid ${n(c.bidVol)} ask ${n(c.askVol)}`);
        continue;
      }
      const mineTotal = m.bidVol + m.askVol;
      const theirTotal = c.bidVol + c.askVol;
      if (mineTotal !== theirTotal) {
        wrongTotal++;
        if (examples.length < 12) examples.push(`  ${hhmm(bar.timeStart)} ${price}  TOTAL ours ${n(mineTotal)} venue ${n(theirTotal)} (x${(mineTotal / theirTotal).toFixed(3)})`);
      } else if (m.bidVol !== c.bidVol) {
        wrongSplit++;
        if (examples.length < 12) examples.push(`  ${hhmm(bar.timeStart)} ${price}  SPLIT ours ${n(m.bidVol)}/${n(m.askVol)} venue ${n(c.bidVol)}/${n(c.askVol)}`);
      }
    }
    for (const price of mine.keys()) {
      if (!theirs.has(price)) {
        extra++;
        if (examples.length < 12) examples.push(`  ${hhmm(bar.timeStart)} ${price}  EXTRA - the venue traded nothing on that row`);
      }
    }
  }

  for (const e of examples) console.log(e);
  if (examples.length) console.log('');
  console.log(`  ${barsChecked} bars, ${cellsChecked} cells checked`);
  console.log(`  missing ${missing}   extra ${extra}   wrong total ${wrongTotal}   wrong split ${wrongSplit}\n`);
  if (missing || extra || wrongTotal || wrongSplit) process.exit(1);
  console.log('  Every row on the chart is the venue\'s own row, to the contract.\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
