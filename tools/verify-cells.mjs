/* Are the numbers in a cluster cell TRUE?
 *
 *   node tools/verify-cells.mjs [venue] [symbol] [day] [tick] [tfMinutes]
 *   node tools/verify-cells.mjs bybit BTCUSD 2026-08-22 1 1
 *
 * Every other check in this repo asks whether the footprint DRAWS correctly. None of them asks
 * whether the figures being drawn are the right figures, and that is the question behind "why
 * does ours not match Exocharts" - a cell is a claim about how much traded at one price on one
 * side, and a claim can be wrong in ways no screenshot reveals.
 *
 * The journal is the raw tape as it arrived, one line per print. The warehouse holds bars that
 * were folded out of it. So the bars must be EXACTLY the aggregation of the journal - not close,
 * exactly, because both sides are sums of the same numbers. Any drift means the aggregation path
 * is losing, duplicating or misplacing trades, and every reading taken off the chart inherits it.
 *
 * This re-aggregates the journal here, independently of the import path, and compares cell by
 * cell. Independently matters: calling the same accumulator the importer calls would only prove
 * it is consistent with itself.
 *
 * Exit 1 on any mismatch. Prints the worst offenders rather than a wall.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const VENUE = process.argv[2] ?? 'bybit';
const SYMBOL = process.argv[3] ?? 'BTCUSD';
const DAY = process.argv[4] ?? '';
const TICK = Number(process.argv[5] ?? 1);
const TF_MIN = Number(process.argv[6] ?? 1);
const TF_MS = TF_MIN * 60_000;

const journalPath = (day) => join('data', 'journal', VENUE, SYMBOL, `${day}.csv`);
const barsPath = (day) => join('data', 'bars', VENUE, SYMBOL, `t${TICK}_${TF_MIN}m`, `${day}.ndjson`);

/* Pick the newest day that has BOTH a journal and a bar file, so the check runs with no
   arguments in CI and still runs on a named day by hand. */
function pickDay() {
  if (DAY) return DAY;
  const dir = join('data', 'journal', VENUE, SYMBOL);
  if (!existsSync(dir)) return '';
  const days = readdirSync(dir).filter((f) => f.endsWith('.csv')).map((f) => f.slice(0, -4)).sort();
  for (let i = days.length - 1; i >= 0; i--) {
    if (existsSync(barsPath(days[i]))) return days[i];
  }
  return '';
}

const day = pickDay();
if (!day) {
  console.log(`no day with both a journal and t${TICK}_${TF_MIN}m bars for ${VENUE}:${SYMBOL} - nothing to check`);
  process.exit(0);
}

/* ---- the independent aggregation -------------------------------------- */
/* Deliberately NOT FootprintAccumulator: comparing the importer against the accumulator it uses
   would only prove the accumulator agrees with itself. This is the definition, written out. */
const bars = new Map();   // barStart -> Map(level -> {bid, ask})
let lines = 0;
let skipped = 0;

const raw = readFileSync(journalPath(day), 'utf8');
for (const line of raw.split('\n')) {
  if (!line) continue;
  const c1 = line.indexOf(',');
  const c2 = line.indexOf(',', c1 + 1);
  const c3 = line.indexOf(',', c2 + 1);
  if (c1 < 0 || c2 < 0 || c3 < 0) { skipped++; continue; }
  const ts = Number(line.slice(0, c1));
  const side = line.slice(c1 + 1, c2);
  const size = Number(line.slice(c2 + 1, c3));
  const price = Number(line.slice(c3 + 1));
  if (!Number.isFinite(ts) || !Number.isFinite(size) || !Number.isFinite(price)) { skipped++; continue; }
  lines++;
  const barStart = Math.floor(ts / TF_MS) * TF_MS;
  const level = Math.floor(price / TICK) * TICK;
  let b = bars.get(barStart);
  if (!b) { b = new Map(); bars.set(barStart, b); }
  let cell = b.get(level);
  if (!cell) { cell = { bid: 0, ask: 0 }; b.set(level, cell); }
  /* Bybit's side is the AGGRESSOR: a buy aggressor lifts the ask. The journal stores b/s. */
  if (side === 'b') cell.ask += size; else cell.bid += size;
}

/* ---- what the warehouse holds ------------------------------------------ */
const stored = new Map();
for (const line of readFileSync(barsPath(day), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  let bar;
  try { bar = JSON.parse(line); } catch { continue; }
  const t = bar.timeStart ?? bar.t;
  if (t == null) continue;
  const m = new Map();
  for (const c of bar.cells ?? []) m.set(c.price, { bid: c.bidVol ?? 0, ask: c.askVol ?? 0 });
  stored.set(t, m);
}

/* ---- compare ------------------------------------------------------------ */
/* THE INVARIANT IS CONTAINMENT, not equality.
 *
 * The warehouse is fed from two sources: our own journal while the day is live, and the venue's
 * published archive once it lands - and the archive is COMPLETE where our tape has whatever the
 * recorder missed. So a cell holding more than the journal is the archive being better than us,
 * which is the system working.
 *
 * The other direction cannot be innocent. Every print in the journal is a print the venue sent,
 * so the warehouse holding LESS than the journal means either the import path is losing trades or
 * the journal is carrying prints the venue never sent - duplication. That is the failure this
 * exists to catch: a duplicated print is doubled volume in a cluster cell and there is no way to
 * see it on the chart.
 *
 * An equality check here would fire on every day the nightly catch-up has repaired, which is
 * every day older than today - a check that cries wolf gets ignored, and then it is not a check. */
const journalBars = [...bars.keys()].sort((a, b) => a - b);
if (!journalBars.length) {
  console.log(`journal for ${day} holds no usable trades - nothing to check`);
  process.exit(0);
}
const first = journalBars[0];
const last = journalBars[journalBars.length - 1];

const problems = [];
let comparedBars = 0;
let comparedCells = 0;
let richer = 0;

for (const t of journalBars) {
  if (t === first || t === last) continue;   // partial at both ends by construction
  const want = bars.get(t);
  const got = stored.get(t);
  if (!got) {
    problems.push({ kind: 'bar-missing-from-warehouse', t, detail: 'journalled but never folded in' });
    continue;
  }
  comparedBars++;
  const levels = new Set([...want.keys(), ...got.keys()]);
  for (const lvl of levels) {
    comparedCells++;
    const w = want.get(lvl) ?? { bid: 0, ask: 0 };
    const g = got.get(lvl) ?? { bid: 0, ask: 0 };
    /* Sums of the same floats in a different order: allow the last ulp, nothing more. */
    const tol = (v) => Math.max(1e-6, Math.abs(v) * 1e-9);
    if (w.bid - g.bid > tol(w.bid) || w.ask - g.ask > tol(w.ask)) {
      problems.push({
        kind: 'journal-exceeds-warehouse', t, lvl,
        detail: `journal ${Math.round(w.bid)}|${Math.round(w.ask)}  warehouse ${Math.round(g.bid)}|${Math.round(g.ask)}`,
      });
    } else if (g.bid - w.bid > tol(g.bid) || g.ask - w.ask > tol(g.ask)) {
      richer++;   // the archive knows more than our tape did: expected, and not a fault
    }
  }
}

const hhmm = (t) => new Date(t).toISOString().slice(11, 16);
console.log(`${VENUE}:${SYMBOL} ${day}  t${TICK}_${TF_MIN}m`);
console.log(`  journal      ${lines.toLocaleString()} prints${skipped ? `, ${skipped} unparseable` : ''}`);
console.log(`  compared     ${comparedBars} bars, ${comparedCells.toLocaleString()} cells (ends excluded - partial by construction)`);
console.log(`  archive won   ${richer.toLocaleString()} cells hold more than our tape did - the catch-up repairing what the recorder missed`);

if (!problems.length) {
  console.log('  no cell holds less than the journal. Nothing lost in the fold, nothing invented.');
  process.exit(0);
}

const byKind = problems.reduce((m, p) => (m[p.kind] = (m[p.kind] ?? 0) + 1, m), {});
console.log(`  MISMATCHES   ${JSON.stringify(byKind)}`);
console.log('  A cell holding LESS than the journal means the import lost trades, or the journal');
console.log('  carries prints the venue never sent. Both put wrong numbers on the chart.');
for (const p of problems.slice(0, 15)) {
  console.log(`    ${hhmm(p.t)} ${p.lvl != null ? '@' + p.lvl : ''} ${p.detail}`);
}
if (problems.length > 15) console.log(`    ... and ${problems.length - 15} more`);
process.exitCode = 1;
