/* Prove the auto-markers' value area is the reference terminal's value area.
 *
 *   npm run verify:va
 *
 * WHY THIS GATE EXISTS AT ALL.
 *
 * Every other level the markers draw is a fact about the tape: an open, a high, a low, a close.
 * Those matched the reference to the cent long ago and stay matched on their own. The value area
 * is the one level that is a CHOICE - how much of the day's volume the band holds - and two tools
 * that both compute it correctly will draw it in different places if they were told different
 * percentages. Ours was told 68, the market-profile convention. His install is set to 60. On
 * 2026-08-23 that is eighty-six dollars of VAH, which is what "close, but not the same as the
 * other software" looked like.
 *
 * WHY IT IS MEASURED THE WAY IT IS.
 *
 * Twice before, this number was tuned against a level read off a screen while the day was still
 * forming - and a developing VAH moves under both tools while you are reading it, so the two
 * readings were never of the same moment and the answer came out different each time (45, then
 * 68). So this asserts against the PREVIOUS day: a completed number that cannot move while it is
 * being compared, captured out of the reference's own window by tools/capture-exo.ps1 on
 * 2026-08-24, against the reference's OWN tape file for that day - which is on disk, immutable,
 * and the same list of prints it drew from.
 *
 * The gate also proves it still has teeth: it re-runs at the old 68 and requires that to FAIL.
 * A tolerance loose enough to accept both percentages would assert nothing.
 */
import { existsSync } from 'node:fs';
import { valueAreaOf } from '../web/lib/profile.js';
import { defaults } from '../web/lib/settings.js';
import { readExoDay } from './exo-read.mjs';

const EXO_ROOT = process.env.EXO_ROOT || 'C:/Exocharts/dao/raw';

/* Read out of the reference's own window, 2026-08-24 11:15 UTC, drawing BTCUSD Bybit.
   `pd` is the previous day - 2026-08-23, complete, and therefore fixed. */
const REF = {
  venue: 'bybit', symbol: 'BTCUSD', day: '20260823',
  instrumentTick: 0.1,
  pdVAH: 77093,
  /* Its own store, same morning: `markers_d_multiplier` 2 with `markers_d_tickSync` off, and
     `VAPerc` 60 on the chart instance it was drawing (four of his twenty-five carry 60). */
  vaPercent: 60,
  /* Its markers were drawing DOLLAR rows on this instrument - measured, not read off a setting:
     nothing between 55% and 70% lands within $2 of its VAH on $0.10, $0.20, $0.50, $2.50 or $5
     rows, and 60% lands within $1 on $1 rows. (Its own `markers_d_multiplier` is 2, over a tick
     of its metadata's choosing - Bybit's real tick here is 0.1, so that 2 is not 2 of these.)
     Ours multiplies the finest grid the dataset can serve, which the archive holds at $1. */
  rowTick: 1,
};

/* A row is a dollar wide here, so a level landing on the neighbouring row is the most a correct
   implementation may differ by - anything wider is a different band, not a different rounding. */
const TOL = 1.5;

const field = (path) => {
  const [g, k] = path.split('.');
  return defaults()[g].fields[k].value;
};

let failures = 0;
const check = (ok, msg) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'}  ${msg}`);
  if (!ok) failures++;
};

/* 1. The shipped settings ARE the reference's settings. This is half the parity: the maths below
      passes at 60 whatever the application is configured to send it. */
check(field('mrk.vaPercent') === REF.vaPercent,
  `value area percentage ships at ${field('mrk.vaPercent')}, reference terminal is at ${REF.vaPercent}`);
check(field('mrk.dailyTick') === 1,
  `day row size ships at ${field('mrk.dailyTick')} x the dataset's finest grid ($${REF.rowTick} here)`);
check(field('mrk.dailyTickSync') === false && field('mrk.weeklyTickSync') === false,
  'levels are measured on the instrument’s own grid, not the chart’s row height');

/* 2. The maths, on the reference's own prints. */
const path = `${EXO_ROOT}/${REF.venue}/${REF.symbol}/${REF.day}.exo`;
if (!existsSync(path)) {
  console.log(`\nNo reference tape at ${path} - the settings above are all this machine can check.`);
  process.exit(failures ? 1 : 0);
}

const start = Date.UTC(+REF.day.slice(0, 4), +REF.day.slice(4, 6) - 1, +REF.day.slice(6, 8));
const end = start + 86_400_000;
const trades = readExoDay(path).trades.filter((t) => t.ts >= start && t.ts < end);
check(trades.length > 10_000, `read ${trades.length.toLocaleString()} prints from the reference's own tape`);

/* The instrument's own grid, learned from the prints rather than asserted, because the row size
   is a multiple of it and a wrong tick moves every level quietly. */
const seen = [...new Set(trades.map((t) => Math.round(t.price * 100)))].sort((a, b) => a - b);
let g = 0;
for (let i = 1; i < seen.length; i++) {
  let a = seen[i] - seen[i - 1];
  let b = g;
  while (a) { [b, a] = [a, b % a]; }
  g = b;
}
check(g / 100 === REF.instrumentTick,
  `the venue's own grid reads ${g / 100}, expected ${REF.instrumentTick} - a row is ${REF.rowTick / REF.instrumentTick} of them`);

const rowsAt = (rowTick) => {
  const m = new Map();
  for (const t of trades) {
    const p = Math.floor(t.price / rowTick) * rowTick;
    m.set(p, (m.get(p) || 0) + t.size);
  }
  return [...m.entries()]
    .map(([price, total]) => ({ price: +price.toFixed(4), total }))
    .sort((a, b) => b.price - a.price);
};

const rowTick = REF.rowTick * field('mrk.dailyTick');
const rows = rowsAt(rowTick);
const ours = valueAreaOf(rows, field('mrk.vaPercent') / 100, 'total', field('mrk.vaPairs') === true);
const off = Math.abs(ours.vah - REF.pdVAH);
check(off <= TOL,
  `previous-day VAH ${ours.vah} against the reference's ${REF.pdVAH} - ${off.toFixed(1)} out, on $${rowTick} rows`);

/* 3. Teeth. Two ways this gate could pass while asserting nothing, so both are checked:
      the percentage we used to ship must MISS, and so must the neighbouring row sizes. */
const was = valueAreaOf(rows, 0.68, 'total', false);
check(Math.abs(was.vah - REF.pdVAH) > TOL,
  `the old 68% gives ${was.vah}, ${Math.abs(was.vah - REF.pdVAH).toFixed(1)} out - the gate can still tell them apart`);
for (const t of [0.5, 2.5]) {
  const other = valueAreaOf(rowsAt(t), field('mrk.vaPercent') / 100, 'total', false);
  check(Math.abs(other.vah - REF.pdVAH) > TOL,
    `on $${t} rows it gives ${other.vah}, ${Math.abs(other.vah - REF.pdVAH).toFixed(1)} out - $${rowTick} rows are the reference's, not one of several that fit`);
}

console.log(failures
  ? `\n${failures} check(s) failed: the markers' value area is not the reference terminal's.`
  : `\nThe markers' value area is the reference terminal's, on its own prints.`);
process.exit(failures ? 1 : 0);
