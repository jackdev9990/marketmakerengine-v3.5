/* Repair a tape journal that was written by more than one process, MINUTE BY MINUTE, against the
 * venue's own klines.
 *
 * On 2026-08-23 a second server instance on port 8099 held its own Bybit socket and appended its
 * own copy of every print to the same journal. From 12:26 UTC onward every BTCUSD trade is in the
 * file twice, so every cluster cell on the chart read double, and the shape was right while the
 * numbers were wrong - the worst way for market data to break, because nothing looks broken.
 *
 * The lock in recorderLock.ts stops it happening again. This puts back what it already cost.
 *
 * WHAT IT WILL AND WILL NOT DO
 *
 * It removes duplicates it can PROVE, and it proves them the only way that holds up: by asking
 * Bybit what it saw in that minute. For each minute the journal is summed and compared with the
 * venue's 1-minute kline.
 *
 *   ratio 1  - the minute is clean, and it is left exactly as it is.
 *   ratio k  - a whole number, AND every distinct print in that minute appears a multiple of k
 *              times. That is what k processes recording the same feed produces and what nothing
 *              else produces: one copy in k is kept, and the result is re-summed against the
 *              venue before it is accepted.
 *   ratio between  - a second recorder that started or stopped mid-minute, or a doubled minute
 *              with one print heard once. Both are provable at a finer grain: a timestamp
 *              boundary inside the minute, or a divide that rounds the odd prints up. Each
 *              candidate is re-summed against the venue and discarded unless it lands on it.
 *   anything else - reported and LEFT ALONE. A minute where the recorder was down is short, not
 *              duplicated, and no amount of deleting will heal it; the venue's daily archive
 *              overwrites the whole day within about 24 hours and the catch-up job takes it.
 *
 * Collapsing identical lines without this test would be wrong: 1.70% of Bybit's own BTCUSD tape
 * is prints identical in timestamp, side, size and price - one taker sweeping several makers -
 * and deleting those invents a quieter market than the one that traded. Keeping one copy in k
 * keeps them: a genuine pair recorded twice appears four times and comes back as two.
 *
 *   npm run repair:journal -- BTCUSD 2026-08-23            (dry run: says what it would do)
 *   npm run repair:journal -- BTCUSD 2026-08-23 --apply    (rewrites the file, then re-folds)
 *   npm run repair:journal -- BTCUSD 2026-08-20..2026-08-23 --apply
 *
 * The original file is copied to data/journal/_backup/<symbol>/<day>.csv.<stamp> before anything
 * is written, and the day's grids are rebuilt from the repaired journal on the way out.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { journalDir, printKey } from '../live/tapeJournal.js';
import { parseTapeCsv, importTrades } from '../ingest/importTape.js';

const VENUE = 'bybit';
const MINUTE = 60_000;
/* Half a per cent. Klines and the trade stream are the same executions counted the same way, so a
   clean minute matches to the digit; the tolerance is for float summation, not for disagreement. */
const TOL = 0.005;
const MAX_MULTIPLE = 6;

interface MinuteReport {
  minute: number;
  ours: number;
  venue: number;
  ratio: number;
  action: 'clean' | 'collapsed' | 'short' | 'unprovable' | 'no-kline';
  multiple?: number;
  after?: number;
  removed?: number;
  /** whole-minute divide, a divide either side of a boundary inside the minute, or a divide with
   *  the odd prints rounded up - each one summed against the venue's kline before it is kept */
  via?: 'whole' | 'split' | 'lenient';
}

const hhmm = (ms: number): string => new Date(ms).toISOString().slice(11, 16);

async function venueMinutes(symbol: string, day: string): Promise<Map<number, number>> {
  const category = symbol.endsWith('USDT') ? 'linear' : 'inverse';
  const dayStart = Date.parse(`${day}T00:00:00Z`);
  const out = new Map<number, number>();
  /* 1440 minutes in a day, 1000 rows per page: two pages, oldest first. */
  for (let page = 0; page < 2; page++) {
    const start = dayStart + page * 1000 * MINUTE;
    if (start >= dayStart + 86_400_000) break;
    const end = Math.min(start + 1000 * MINUTE - 1, dayStart + 86_399_999);
    const url = `https://api.bybit.com/v5/market/kline?category=${category}&symbol=${symbol}`
      + `&interval=1&start=${start}&end=${end}&limit=1000`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`kline ${res.status} for ${symbol} ${day}`);
    const j = (await res.json()) as { result?: { list?: string[][] } };
    for (const row of j.result?.list ?? []) {
      const t = Number(row[0]);
      const v = Number(row[5]);
      if (Number.isFinite(t) && Number.isFinite(v)) out.set(t, v);
    }
  }
  return out;
}

/** Split a journal file into minute buckets, keeping the original line order inside each. */
function readMinutes(file: string): Map<number, string[]> {
  const byMinute = new Map<number, string[]>();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const ts = Number(line.slice(0, line.indexOf(',')));
    if (!Number.isFinite(ts)) continue;
    const m = Math.floor(ts / MINUTE) * MINUTE;
    const list = byMinute.get(m);
    if (list) list.push(line);
    else byMinute.set(m, [line]);
  }
  return byMinute;
}

const sizeOf = (line: string): number => {
  const c1 = line.indexOf(',');
  const c2 = line.indexOf(',', c1 + 1);
  const c3 = line.indexOf(',', c2 + 1);
  const n = Number(line.slice(c2 + 1, c3));
  return Number.isFinite(n) ? n : 0;
};

/**
 * One copy in `k` of every print in this minute, in the file's own order.
 *
 * Prints are grouped by the four descriptive fields rather than by the whole line, because the two
 * recorders wrote the same execution with the same exec id and a file written before that column
 * existed has no id at all. Every distinct print must appear a multiple of k times or the minute
 * is not a k-fold recording of one feed and nothing is touched.
 */
function collapse(lines: string[], k: number): string[] | null {
  const counts = new Map<string, number>();
  for (const l of lines) {
    const key = printKey(l);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const n of counts.values()) if (n % k !== 0) return null;

  const keep = new Map<string, number>();
  for (const [key, n] of counts) keep.set(key, n / k);
  const out: string[] = [];
  for (const l of lines) {
    const key = printKey(l);
    const left = keep.get(key) ?? 0;
    if (left <= 0) continue;
    keep.set(key, left - 1);
    out.push(l);
  }
  return out;
}

/**
 * The doubled minute with an ODD print in it.
 *
 * Two recorders on one feed do not always hear exactly the same thing: one connects a beat late,
 * or drops a frame, and that minute has ninety-nine prints twice and one print once. A strict
 * divide refuses it - correctly, on its own terms, because the counts do not divide - and leaves
 * the minute doubled. 13:07 on 2026-08-23 was exactly this: 215,143 against the venue's 107,688,
 * short of a clean double by one 233-contract print.
 *
 * So the odd ones round UP: a print heard once is a print that happened once, and a print heard
 * twice happened once. What makes this safe rather than a guess is that the result is summed
 * against the venue's own kline before it is accepted - the caller does that for every path in
 * here, and this one cannot be reached without it.
 */
function collapseLenient(lines: string[], k: number): string[] {
  const counts = new Map<string, number>();
  for (const l of lines) {
    const key = printKey(l);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const keep = new Map<string, number>();
  for (const [key, n] of counts) keep.set(key, Math.ceil(n / k));
  const out: string[] = [];
  for (const l of lines) {
    const key = printKey(l);
    const left = keep.get(key) ?? 0;
    if (left <= 0) continue;
    keep.set(key, left - 1);
    out.push(l);
  }
  return out;
}

/**
 * The minute the second recorder STARTED in - or stopped in - is doubled at one end only.
 *
 * Those minutes are the ones a whole-minute divide cannot prove: 12:54 came out at x1.529 because
 * the duplicate writer connected partway through it. They are also the only minutes where the
 * boundary is knowable, because a print is doubled from one timestamp onward and clean before it.
 *
 * So: try every timestamp in the minute as the boundary, in both directions, and accept the first
 * split whose two halves add up to the venue's own figure for that minute. A boundary that makes
 * the arithmetic come out is a boundary that happened; one that does not is not proposed.
 */
function collapseSplit(lines: string[], k: number, venueVol: number): string[] | null {
  const ordered = [...lines].sort((a, b) => Number(a.slice(0, a.indexOf(','))) - Number(b.slice(0, b.indexOf(','))));
  const stamps = [...new Set(ordered.map((l) => Number(l.slice(0, l.indexOf(',')))))].sort((a, b) => a - b);

  for (const boundary of stamps) {
    const before = ordered.filter((l) => Number(l.slice(0, l.indexOf(','))) < boundary);
    const after = ordered.filter((l) => Number(l.slice(0, l.indexOf(','))) >= boundary);
    if (!before.length || !after.length) continue;

    /* doubled TAIL: a second recorder connected at `boundary` and ran to the end of the minute.
       Strict first, then the same divide with odd prints rounded up - the second recorder can
       have missed a print in the very minute it connected, which is when that is most likely. */
    for (const tail of [collapse(after, k), collapseLenient(after, k)]) {
      if (!tail) continue;
      const sum = before.reduce((s, l) => s + sizeOf(l), 0) + tail.reduce((s, l) => s + sizeOf(l), 0);
      if (Math.abs(sum / venueVol - 1) <= TOL) return [...before, ...tail];
    }
    /* doubled HEAD: the second recorder died at `boundary` and the rest of the minute is single */
    for (const head of [collapse(before, k), collapseLenient(before, k)]) {
      if (!head) continue;
      const sum = head.reduce((s, l) => s + sizeOf(l), 0) + after.reduce((s, l) => s + sizeOf(l), 0);
      if (Math.abs(sum / venueVol - 1) <= TOL) return [...head, ...after];
    }
  }
  return null;
}

async function repairDay(symbol: string, day: string, apply: boolean): Promise<void> {
  const file = join(journalDir(VENUE, symbol), `${day}.csv`);
  if (!existsSync(file)) {
    console.log(`${symbol} ${day}: no journal file`);
    return;
  }
  const byMinute = readMinutes(file);
  const venue = await venueMinutes(symbol, day);

  const reports: MinuteReport[] = [];
  const repaired = new Map<number, string[]>();
  let removed = 0;

  for (const [minute, lines] of [...byMinute.entries()].sort((a, b) => a[0] - b[0])) {
    const ours = lines.reduce((s, l) => s + sizeOf(l), 0);
    const theirs = venue.get(minute);
    if (theirs === undefined || theirs <= 0) {
      repaired.set(minute, lines);
      /* A minute the venue reports as empty and we have prints for is not a duplicate problem;
         it is a clock or a symbol problem, and it is loud rather than silently "fixed". */
      reports.push({ minute, ours, venue: theirs ?? 0, ratio: Infinity, action: 'no-kline' });
      continue;
    }
    const ratio = ours / theirs;
    if (Math.abs(ratio - 1) <= TOL) {
      repaired.set(minute, lines);
      reports.push({ minute, ours, venue: theirs, ratio, action: 'clean' });
      continue;
    }
    if (ratio < 1) {
      repaired.set(minute, lines);
      reports.push({ minute, ours, venue: theirs, ratio, action: 'short' });
      continue;
    }
    const k = Math.round(ratio);
    let via: 'whole' | 'split' | 'lenient' = 'whole';
    let collapsed = k >= 2 && k <= MAX_MULTIPLE && Math.abs(ratio - k) <= TOL
      ? collapse(lines, k)
      : null;
    /* Not a whole multiple, or a whole multiple whose counts do not divide: the candidates left
       are the minutes a second recorder started or stopped inside. Those are provable too, but
       only at a timestamp boundary rather than across the whole minute. */
    if (!collapsed && ratio > 1 + TOL && ratio < MAX_MULTIPLE) {
      for (let kk = 2; kk <= MAX_MULTIPLE && !collapsed; kk++) {
        collapsed = collapseSplit(lines, kk, theirs);
        if (collapsed) via = 'split';
      }
    }
    /* Last: the whole minute divided by k with the odd prints rounded up. Only the venue's figure
       can justify this one, and the check below is what does it - a result that does not land on
       the kline is discarded a few lines further down like any other. */
    if (!collapsed && k >= 2 && k <= MAX_MULTIPLE) {
      const lenient = collapseLenient(lines, k);
      const sum = lenient.reduce((s, l) => s + sizeOf(l), 0);
      if (Math.abs(sum / theirs - 1) <= TOL) {
        collapsed = lenient;
        via = 'lenient';
      }
    }
    if (!collapsed) {
      repaired.set(minute, lines);
      reports.push({ minute, ours, venue: theirs, ratio, action: 'unprovable' });
      continue;
    }
    const after = collapsed.reduce((s, l) => s + sizeOf(l), 0);
    if (Math.abs(after / theirs - 1) > TOL) {
      /* Re-summed and still wrong: the arithmetic that justified the deletion did not survive it,
         so the deletion does not happen. */
      repaired.set(minute, lines);
      reports.push({ minute, ours, venue: theirs, ratio, action: 'unprovable' });
      continue;
    }
    repaired.set(minute, collapsed);
    removed += lines.length - collapsed.length;
    reports.push({
      minute, ours, venue: theirs, ratio, action: 'collapsed', via,
      multiple: k, after, removed: lines.length - collapsed.length,
    });
  }

  const tally = (a: MinuteReport['action']) => reports.filter((r) => r.action === a).length;
  console.log(`\n${symbol} ${day}  ${byMinute.size} minutes with prints`);
  console.log(
    `  clean ${tally('clean')}   collapsed ${tally('collapsed')}   short ${tally('short')}   ` +
      `unprovable ${tally('unprovable')}   no-kline ${tally('no-kline')}`,
  );
  for (const r of reports) {
    if (r.action === 'clean') continue;
    const head = `  ${hhmm(r.minute)}  ours ${Math.round(r.ours).toLocaleString()}  ` +
      `venue ${Math.round(r.venue).toLocaleString()}  x${r.ratio.toFixed(3)}`;
    if (r.action === 'collapsed') {
      const how = r.via === 'split' ? 'split inside the minute'
        : r.via === 'lenient' ? `/${r.multiple}, odd prints kept`
        : `/${r.multiple}`;
      console.log(`${head}  -> ${how}, ${r.removed} lines dropped, now ${Math.round(r.after!).toLocaleString()}`);
    } else if (r.action === 'short') {
      console.log(`${head}  SHORT - recorder was not listening; the archive heals this, not a repair`);
    } else if (r.action === 'no-kline') {
      console.log(`  ${hhmm(r.minute)}  ours ${Math.round(r.ours).toLocaleString()}  venue reports nothing`);
    } else {
      console.log(`${head}  UNPROVABLE - left untouched`);
    }
  }

  if (!removed) {
    console.log(`  nothing to remove${apply ? '' : ' (dry run)'}`);
    return;
  }
  if (!apply) {
    console.log(`  DRY RUN: ${removed} duplicate lines would be removed. Re-run with --apply.`);
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = join('data', 'journal', '_backup', symbol);
  mkdirSync(backupDir, { recursive: true });
  const backup = join(backupDir, `${day}.csv.${stamp}`);
  copyFileSync(file, backup);

  const body = [...repaired.entries()]
    .sort((a, b) => a[0] - b[0])
    .flatMap(([, lines]) => lines)
    .join('\n');
  const tmp = `${file}.repair.tmp`;
  writeFileSync(tmp, body ? body + '\n' : '');
  renameSync(tmp, file);
  console.log(`  written: ${removed} lines removed. Original at ${backup}`);

  /* The grids are built FROM the journal, so a repaired journal that is not re-folded leaves the
     doubled bars exactly where they were. The import treats the tape as authoritative for every
     bar it produces, so this replaces them. */
  const byDay = parseTapeCsv(file, VENUE, symbol);
  const results = importTrades(VENUE, symbol, byDay).filter((r) => !r.skipped);
  for (const r of results) {
    console.log(`  re-folded t${r.key.tickSize}_${r.key.tfMs / 60_000}m: ${r.bars} bars, volume ${Math.round(r.volume).toLocaleString()}`);
  }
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
  const args = process.argv.slice(2).filter((a) => a !== '--apply');
  const apply = process.argv.includes('--apply');
  const symbol = args[0] ?? 'BTCUSD';
  const days = expandDays(args[1] ?? new Date().toISOString().slice(0, 10));
  if (!apply) console.log('DRY RUN - nothing is written. Add --apply to repair.');
  for (const day of days) {
    await repairDay(symbol, day, apply);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
