/* THE GATE: what the chart will draw, against what the venue says happened.
 *
 *   npm run verify:tape                       BTCUSD, today
 *   npm run verify:tape -- BTCUSD 2026-08-23
 *   npm run verify:tape -- ETHUSDT 2026-08-22..2026-08-23
 *
 * Every other check in this repo asks whether the code does what it was written to do. This one
 * asks the only question a market-data product is finally judged on: are the numbers the venue's
 * numbers. It reads the warehouse day files - the exact bars /api/bars serves - and compares each
 * one against Bybit's own kline for the same interval.
 *
 * It exists because the failure it catches was invisible from the inside. Two server processes on
 * one machine each recorded the same feed into the same journal, so every cluster cell read
 * double: correct shape, correct highs and lows, correct POC, and every volume in the ladder
 * wrong. Nothing crashed, no test failed, and the only symptom was that our figures did not match
 * the reference tool's. A chart that is confidently wrong is worse than one that is visibly down.
 *
 * INFLATION FAILS. More volume than the venue saw cannot be explained by anything legitimate - it
 * is a bug in the recorder or a second writer - and the run exits non-zero. A SHORTFALL is
 * reported and does not fail: it means the recorder was not listening for part of that bar, which
 * is a coverage fact rather than a corruption, and the venue's daily archive overwrites it within
 * about a day.
 *
 * BUT IT SAYS SO ONLY AFTER LOOKING TWICE, AND IT NAMES THE LAYER.
 *
 * Today's day file is rewritten in place by a running server every time it folds the journal, and
 * this reads it with no coordination at all. On 2026-08-24 that produced a clean red run - one bar
 * of 855 at x1.013 - which had healed by the time anyone looked, because it was a read taken
 * halfway through a rewrite and not a fact about the data. The advice printed with it was to check
 * for a second server process and run repair:journal, and the journal for that window turned out
 * to match Bybit's kline to the unit. Twenty minutes to establish that nothing was wrong.
 *
 * So an inflated bar is now re-read before it is believed, and if it survives, the JOURNAL for
 * that window is summed and printed alongside. Those two numbers say which layer is at fault, and
 * they are different bugs: a journal above the venue is a second writer, and a journal that
 * matches the venue under a grid that does not is the fold. Sending someone to repair the journal
 * when the journal is provably right is worse than saying nothing.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { FootprintBar } from '../types.js';

const VENUE = 'bybit';
/* Half a per cent over the venue is already a red flag; the same executions counted the same way
   agree to the digit, and the slack is for float summation alone. */
const INFLATION_TOL = 0.005;
const SHORTFALL_TOL = 0.01;

const tfMsOf = (label: string): number =>
  label.endsWith('h') ? Number(label.slice(0, -1)) * 3_600_000 : Number(label.slice(0, -1)) * 60_000;

/** Bybit publishes klines at a fixed menu of intervals; a grid outside it cannot be checked. */
const INTERVALS = new Map<number, string>([
  [60_000, '1'], [180_000, '3'], [300_000, '5'], [900_000, '15'], [1_800_000, '30'],
  [3_600_000, '60'], [7_200_000, '120'], [14_400_000, '240'], [21_600_000, '360'],
  [43_200_000, '720'],
]);

async function venueBars(symbol: string, tfMs: number, day: string): Promise<Map<number, number>> {
  const interval = INTERVALS.get(tfMs)!;
  const category = symbol.endsWith('USDT') ? 'linear' : 'inverse';
  const dayStart = Date.parse(`${day}T00:00:00Z`);
  const out = new Map<number, number>();
  const perPage = 1000 * tfMs;
  for (let start = dayStart; start < dayStart + 86_400_000; start += perPage) {
    const end = Math.min(start + perPage - 1, dayStart + 86_399_999);
    const url = `https://api.bybit.com/v5/market/kline?category=${category}&symbol=${symbol}`
      + `&interval=${interval}&start=${start}&end=${end}&limit=1000`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`kline ${res.status}`);
    const j = (await res.json()) as { result?: { list?: string[][] } };
    for (const row of j.result?.list ?? []) {
      const t = Number(row[0]);
      const v = Number(row[5]);
      if (Number.isFinite(t) && Number.isFinite(v)) out.set(t, v);
    }
  }
  return out;
}

function readGrid(symbol: string, dir: string, day: string): FootprintBar[] {
  const path = join('data', 'bars', VENUE, symbol, dir, `${day}.ndjson`);
  if (!existsSync(path)) return [];
  const out: FootprintBar[] = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      const b = JSON.parse(line) as FootprintBar;
      if (Number.isFinite(b.timeStart)) out.push(b);
    } catch { /* one bad line is not a bad day */ }
  }
  return out;
}

const hhmm = (ms: number): string => new Date(ms).toISOString().slice(11, 16);

/**
 * What the TAPE says a set of windows held, straight off the journal.
 *
 * One pass for every window asked about: the file is tens of megabytes and the answer is a handful
 * of sums. This is the reference the grid is judged against when a disagreement survives a re-read
 * - the journal is what the fold reads, so a grid that exceeds it was built wrong, and a journal
 * that exceeds the venue was recorded wrong.
 */
function journalVolumes(symbol: string, day: string, windows: Array<{ from: number; to: number }>):
Map<number, number | null> {
  const out = new Map<number, number | null>();
  for (const w of windows) out.set(w.from, null);
  const path = join('data', 'journal', VENUE, symbol, `${day}.csv`);
  if (!existsSync(path)) return out;
  const sums = new Map<number, number>();
  for (const w of windows) sums.set(w.from, 0);
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line) continue;
    const c1 = line.indexOf(',');
    if (c1 < 0) continue;
    const ts = Number(line.slice(0, c1));
    if (!Number.isFinite(ts)) continue;
    const c2 = line.indexOf(',', c1 + 1);
    const c3 = line.indexOf(',', c2 + 1);
    if (c2 < 0 || c3 < 0) continue;
    const size = Number(line.slice(c2 + 1, c3));
    if (!(size > 0)) continue;
    for (const w of windows) {
      if (ts >= w.from && ts < w.to) sums.set(w.from, (sums.get(w.from) ?? 0) + size);
    }
  }
  for (const [k, v] of sums) out.set(k, v);
  return out;
}

async function checkDay(symbol: string, day: string): Promise<{ inflated: number; short: number; checked: number }> {
  const symbolDir = join('data', 'bars', VENUE, symbol);
  if (!existsSync(symbolDir)) {
    console.log(`${symbol}: no local grids`);
    return { inflated: 0, short: 0, checked: 0 };
  }
  let inflated = 0;
  let short = 0;
  let checked = 0;

  for (const dir of readdirSync(symbolDir)) {
    const m = /^t([\d.]+)_(\d+[mh])$/.exec(dir);
    if (!m) continue;
    const tfMs = tfMsOf(m[2]!);
    if (!INTERVALS.has(tfMs)) continue;
    const bars = readGrid(symbol, dir, day);
    if (!bars.length) continue;

    const venue = await venueBars(symbol, tfMs, day);
    const worst: Array<{ t: number; ours: number; theirs: number; ratio: number }> = [];
    for (const b of bars) {
      const theirs = venue.get(b.timeStart);
      if (theirs === undefined || theirs <= 0) continue;
      checked++;
      const ratio = b.volume / theirs;
      if (ratio > 1 + INFLATION_TOL) {
        inflated++;
        worst.push({ t: b.timeStart, ours: b.volume, theirs, ratio });
      } else if (ratio < 1 - SHORTFALL_TOL) {
        short++;
      }
    }
    worst.sort((a, b) => b.ratio - a.ratio);
    const tag = `${symbol} ${day} ${dir}`;
    if (worst.length) {
      /* LOOK AGAIN BEFORE BELIEVING IT. A running server rewrites today's day file in place every
         time it folds the journal, and this reads it with no coordination - so a read taken during
         a rewrite can show a bar that never existed before or after. Re-reading costs one file
         read and removes the whole class. */
      const again = readGrid(symbol, dir, day);
      const now = new Map(again.map((b) => [b.timeStart, b.volume]));
      const healed = worst.filter((w) => {
        const v = now.get(w.t);
        return v !== undefined && v / w.theirs <= 1 + INFLATION_TOL;
      });
      const real = worst.filter((w) => !healed.includes(w));
      inflated -= healed.length;
      if (healed.length) {
        console.log(`  ${tag}: ${healed.length} bar(s) read high and then read correctly - a fold`);
        console.log('    rewriting the file mid-read, not a fact about the data');
      }
      if (real.length) {
        console.log(`  ${tag}: ${real.length} INFLATED of ${bars.length} bars`);
        /* What the TAPE holds for the same windows. The grid is built from the journal, so these
           two numbers separate two different bugs - see the note at the top of this file. */
        /* Only the bars actually printed: each window costs a pass over a file of tens of
           thousands of lines, and nobody reads the ninth line of a failure report. */
        const shown = real.slice(0, 8);
        const tape = journalVolumes(symbol, day, shown.map((w) => ({ from: w.t, to: w.t + tfMs })));
        for (const w of shown) {
          const j = tape.get(w.t);
          const jtxt = j === null || j === undefined
            ? 'journal unreadable'
            : `journal ${Math.round(j).toLocaleString()}`;
          console.log(`    ${hhmm(w.t)}  ours ${Math.round(w.ours).toLocaleString()}  `
            + `venue ${Math.round(w.theirs).toLocaleString()}  x${w.ratio.toFixed(3)}  ${jtxt}`);
        }
        /* Three distinguishable cases, and they are three different bugs. Asked as separate
           questions rather than as one comparison against the same tolerance, because "the tape
           is not above the venue" and "the grid is above the tape" are not opposites - both can
           be false, and that third case is the interesting one. */
        for (const w of shown) {
          const j = tape.get(w.t);
          if (j === null || j === undefined) continue;
          if (j > w.theirs * (1 + INFLATION_TOL)) {
            console.log(`    ${hhmm(w.t)}: THE TAPE is above the venue - something wrote the`);
            console.log('      journal twice. Look for a second server process, then repair:journal.');
          } else if (w.ours > j * (1 + INFLATION_TOL)) {
            console.log(`    ${hhmm(w.t)}: the tape matches the venue and the GRID does not - the`);
            console.log('      fold built this bar, not the recorder. The journal is not the problem.');
          } else {
            console.log(`    ${hhmm(w.t)}: grid and tape agree and both exceed the venue's kline -`);
            console.log('      suspect the kline, not us: check the interval and the paging window.');
          }
        }
      }
      if (!real.length && !healed.length) console.log(`  ${tag}: ${bars.length} bars`);
    } else {
      console.log(`  ${tag}: ${bars.length} bars, none above the venue`);
    }
  }
  return { inflated, short, checked };
}

function expandDays(spec: string): string[] {
  const [a, b] = spec.split('..');
  if (!b) return [a!];
  const out: string[] = [];
  for (let t = Date.parse(`${a}T00:00:00Z`); t <= Date.parse(`${b}T00:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

async function main(): Promise<void> {
  const symbol = process.argv[2] ?? 'BTCUSD';
  const days = expandDays(process.argv[3] ?? new Date().toISOString().slice(0, 10));
  let inflated = 0;
  let short = 0;
  let checked = 0;
  console.log(`\nverify:tape - ${symbol} ${days[0]}${days.length > 1 ? `..${days[days.length - 1]}` : ''} against Bybit klines\n`);
  for (const day of days) {
    const r = await checkDay(symbol, day);
    inflated += r.inflated;
    short += r.short;
    checked += r.checked;
  }
  console.log(`\n  ${checked} bars checked, ${inflated} inflated, ${short} short of the venue\n`);
  if (short) {
    console.log('  Short bars are recording gaps, not corruption: the venue\'s daily archive');
    console.log('  overwrites them, and the catch-up job takes it. They do not fail this check.\n');
  }
  if (inflated) {
    console.error('  FAIL: bars carry more volume than the venue saw, on a second reading.');
    console.error('  The per-bar lines above say which layer: a tape above the venue is a second');
    console.error('  writer (check for another server process, then npm run repair:journal); a');
    console.error('  tape that matches under a grid that does not is the fold.\n');
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
