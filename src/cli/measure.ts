/**
 * Measure the REAL disk footprint of a multi-year backfill before committing to one.
 *
 * Phase 1: HEAD every published day in the range -> exact compressed size of the whole
 *          raw archive, no download. Cached to disk so reruns are instant.
 * Phase 2: pull a bounded RANGE slice of each sampled day (whole days can be 400 MB gz
 *          in 2025 and would blow past V8's max string length), aggregate the fully
 *          covered bars, and derive cells-per-bar.
 * Phase 3: project the footprint store per (timeframe, tick) from cells-per-bar, using
 *          bytes/cell actually measured by writing into DuckDB.
 *
 * Usage: npm run measure -- [symbol] [startDate] [samplesPerYear]
 */
import { gunzipSync, constants as zlibConstants } from 'node:zlib';
import { mkdirSync, rmSync, statSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { aggregate } from '../aggregate/footprint.js';
import { config } from '../config.js';
import type { Trade } from '../types.js';

const SYMBOL = process.argv[2] ?? 'BTCUSD';
const START = process.argv[3] ?? '2019-10-01';
const SAMPLES_PER_YEAR = Math.max(1, parseInt(process.argv[4] ?? '6', 10));
const BASE = config.publicBase;
const HEAD_CONCURRENCY = 8;
const SLICE_BYTES = 12 * 1024 * 1024; // gz bytes pulled per sampled day
const MEASURE_DIR = join('data', '_measure');

const TFS: Array<[string, number]> = [
  ['5m', 5 * 60_000],
  ['15m', 15 * 60_000],
  ['1h', 60 * 60_000],
];
const TICKS = [5, 10, 25];

const dayUrl = (d: string) => `${BASE}/${SYMBOL}/${SYMBOL}${d}.csv.gz`;
const fmtMB = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;
const fmtGB = (b: number) => `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;

function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const stop = new Date(`${end}T00:00:00Z`);
  while (d <= stop) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

async function withRetry<T>(fn: () => Promise<T>, tries = 6): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i)); // exponential backoff for S3 throttling
    }
  }
  throw last;
}

/** Run tasks with bounded concurrency, preserving input order. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

async function headSize(date: string): Promise<number> {
  return withRetry(async () => {
    const res = await fetch(dayUrl(date), { method: 'HEAD' });
    if (res.status === 404) return -1; // genuinely not published
    // 403/429/5xx from S3 are throttling, not absence. Throwing sends it back through
    // withRetry; counting it as absent would silently understate the archive.
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${date}`);
    const len = res.headers.get('content-length');
    return len ? parseInt(len, 10) : -1;
  });
}

interface Slice {
  date: string;
  gzBytes: number;   // bytes actually pulled
  rawBytes: number;  // bytes after inflate
  trades: Trade[];
  truncated: boolean;
}

/**
 * Pull at most SLICE_BYTES of a day's gzip and inflate what arrives. Z_SYNC_FLUSH lets
 * zlib return the decoded prefix instead of throwing on the truncated stream.
 */
async function fetchSlice(date: string, capBytes = SLICE_BYTES): Promise<Slice | null> {
  return withRetry(async () => {
    const res = await fetch(dayUrl(date), { headers: { Range: `bytes=0-${capBytes - 1}` } });
    if (res.status === 404) return null;
    if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status} on ${date}`);
    const gz = Buffer.from(await res.arrayBuffer());
    const truncated = res.status === 206 && gz.length >= capBytes;
    const buf = gunzipSync(gz, { finishFlush: zlibConstants.Z_SYNC_FLUSH });
    const csv = buf.toString('utf8');
    return { date, gzBytes: gz.length, rawBytes: buf.length, trades: parseTrades(csv), truncated };
  });
}

function parseTrades(csv: string): Trade[] {
  const nl = csv.indexOf('\n');
  if (nl < 0) return [];
  const header = csv.slice(0, nl).trim().split(',');
  const iTs = header.indexOf('timestamp');
  const iSide = header.indexOf('side');
  const iSize = header.indexOf('size');
  const iPrice = header.indexOf('price');
  if (iTs < 0 || iSide < 0 || iSize < 0 || iPrice < 0) return [];
  const maxIdx = Math.max(iTs, iSide, iSize, iPrice);
  const lines = csv.split('\n');
  const trades: Trade[] = [];
  // drop the final line: on a truncated slice it is a partial record
  for (let r = 1; r < lines.length - 1; r++) {
    const line = lines[r];
    if (!line) continue;
    const c = line.split(',');
    if (c.length <= maxIdx) continue;
    const ts = Math.round(parseFloat(c[iTs]!) * 1000);
    const price = parseFloat(c[iPrice]!);
    const size = parseFloat(c[iSize]!);
    if (!Number.isFinite(ts) || !Number.isFinite(price) || !Number.isFinite(size)) continue;
    trades.push({ ts, price, size, side: c[iSide] === 'Buy' ? 'buy' : 'sell', venue: 'bybit', symbol: SYMBOL });
  }
  trades.sort((a, b) => a.ts - b.ts);
  return trades;
}

type CellRow = [number, number, number, number, number, number];

/** Write sampled cells into a scratch DuckDB and measure real bytes/cell. */
async function measureDuckBytes(cells: CellRow[]): Promise<number | null> {
  if (!cells.length) return null;
  try {
    const duckMod: any = await import('@duckdb/node-api');
    const path = join(MEASURE_DIR, 'sample.duckdb');
    rmSync(path, { force: true });
    const instance = await duckMod.DuckDBInstance.create(path);
    const conn = await instance.connect();
    await conn.run(`CREATE TABLE cells (
      bar_time BIGINT, price DOUBLE, bid_vol DOUBLE, ask_vol DOUBLE, delta DOUBLE, trades INTEGER)`);
    for (let i = 0; i < cells.length; i += 5000) {
      const vals = cells.slice(i, i + 5000).map((c) => `(${c.join(',')})`).join(',');
      await conn.run(`INSERT INTO cells VALUES ${vals}`);
    }
    await conn.run('CHECKPOINT');
    conn.closeSync?.();
    const bytes = statSync(path).size;
    rmSync(path, { force: true });
    return bytes / cells.length;
  } catch (e) {
    console.warn(`  [duckdb] unavailable, using estimate: ${(e as Error).message}`);
    return null;
  }
}

async function headPhase(all: string[]): Promise<number[]> {
  mkdirSync(MEASURE_DIR, { recursive: true });
  const cachePath = join(MEASURE_DIR, `head_${SYMBOL}_${all[0]}_${all[all.length - 1]}.json`);
  if (existsSync(cachePath)) {
    console.log('Phase 1: reusing cached HEAD scan');
    return JSON.parse(readFileSync(cachePath, 'utf8')) as number[];
  }
  console.log('Phase 1: HEAD every day (no download)...');
  const t0 = Date.now();
  const sizes = await pool(all, HEAD_CONCURRENCY, (d) => headSize(d));
  console.log(`  done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  writeFileSync(cachePath, JSON.stringify(sizes));
  return sizes;
}

async function main(): Promise<void> {
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const END = yesterday.toISOString().slice(0, 10);
  const all = dateRange(START, END);

  console.log(`=== ${SYMBOL} raw archive: ${START} -> ${END} (${all.length} calendar days) ===`);
  const sizes = await headPhase(all);

  const byYear = new Map<string, { days: number; bytes: number }>();
  let published = 0;
  let totalGz = 0;
  const missing: string[] = [];
  all.forEach((d, i) => {
    const s = sizes[i]!;
    const y = d.slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, { days: 0, bytes: 0 });
    if (s < 0) {
      missing.push(d);
      return;
    }
    published++;
    totalGz += s;
    const e = byYear.get(y)!;
    e.days++;
    e.bytes += s;
  });

  console.log('\n  year   days      compressed      avg/day');
  for (const [y, e] of [...byYear.entries()].sort()) {
    if (!e.days) continue;
    console.log(
      `  ${y}   ${String(e.days).padStart(4)}   ${fmtGB(e.bytes).padStart(12)}   ${fmtMB(e.bytes / e.days).padStart(9)}`,
    );
  }
  console.log(
    `  TOTAL  ${String(published).padStart(4)}   ${fmtGB(totalGz).padStart(12)}   (${missing.length} days not published)`,
  );

  // Phase 2: stratified sample, evenly spread inside each year
  const years = [...byYear.entries()].filter(([, e]) => e.days > 0).map(([y]) => y);
  const sampleDates: string[] = [];
  for (const y of years) {
    const inYear = all.filter((d, i) => d.startsWith(y) && sizes[i]! >= 0);
    const want = Math.min(SAMPLES_PER_YEAR, inYear.length);
    for (let k = 0; k < want; k++) sampleDates.push(inYear[Math.floor(((k + 0.5) * inYear.length) / want)]!);
  }
  console.log(`\nPhase 2: range-slice + aggregate ${sampleDates.length} sampled days (<=${fmtMB(SLICE_BYTES)} gz each)...`);

  // cells-per-bar per (tf,tick), counted only over fully covered bars
  const perBar = new Map<string, { bars: number; cells: number }>();
  const duckCells: CellRow[] = [];
  let sliceGz = 0;
  let sliceRaw = 0;
  let sliceTrades = 0;
  let covMs = 0;
  let done = 0;

  await pool(sampleDates, 3, async (date) => {
    const s = await fetchSlice(date);
    if (!s || s.trades.length < 100) return;
    sliceGz += s.gzBytes;
    sliceRaw += s.rawBytes;
    sliceTrades += s.trades.length;
    covMs += s.trades[s.trades.length - 1]!.ts - s.trades[0]!.ts;

    for (const [tfName, tfMs] of TFS) {
      // a bar is fully covered only if it starts and ends inside the slice's time span
      const t0 = s.trades[0]!.ts;
      const t1 = s.trades[s.trades.length - 1]!.ts;
      for (const tick of TICKS) {
        const { bars } = aggregate(s.trades, tick, tfMs);
        const full = bars.filter((b) => b.timeStart >= t0 && b.timeEnd <= t1);
        if (!full.length) continue;
        const key = `${tfName}|${tick}`;
        const e = perBar.get(key) ?? { bars: 0, cells: 0 };
        e.bars += full.length;
        e.cells += full.reduce((sum, b) => sum + b.cells.length, 0);
        perBar.set(key, e);
        if (tfName === '15m' && tick === 10 && duckCells.length < 300_000) {
          for (const b of full) {
            for (const c of b.cells) {
              duckCells.push([b.timeStart, c.price, Math.round(c.bidVol), Math.round(c.askVol), Math.round(c.delta), c.trades]);
            }
          }
        }
      }
    }
    s.trades.length = 0;
    if (++done % 10 === 0) console.log(`  ${done}/${sampleDates.length} days sliced`);
  });

  console.log(`  sliced ${done} days | ${sliceTrades.toLocaleString()} trades | ${fmtMB(sliceGz)} gz -> ${fmtMB(sliceRaw)} raw`);
  console.log(`  gz->raw expansion ${(sliceRaw / sliceGz).toFixed(1)}x  =>  full raw CSV would be ${fmtGB((totalGz * sliceRaw) / sliceGz)}`);
  console.log(`  avg ${Math.round(sliceRaw / sliceTrades)} raw bytes/trade, ${(sliceGz / sliceTrades).toFixed(1)} gz bytes/trade`);
  console.log(`  slice coverage ${(covMs / 3_600_000 / done).toFixed(1)}h per sampled day`);

  console.log('\nPhase 3: measuring real DuckDB bytes/cell (15m @ tick 10)...');
  const measured = await measureDuckBytes(duckCells);
  const bytesPerCell = measured ?? 40;
  console.log(`  ${duckCells.length.toLocaleString()} cells -> ${bytesPerCell.toFixed(1)} bytes/cell ${measured ? 'measured' : 'estimated'}`);

  console.log(`\n=== PROJECTED FOOTPRINT STORE, full ${published}-day history, ${SYMBOL} ===`);
  console.log('   tf    tick   cells/bar   cells/day     total cells      on disk');
  let allBytes = 0;
  for (const [tfName, tfMs] of TFS) {
    const barsPerDay = 86_400_000 / tfMs;
    for (const tick of TICKS) {
      const e = perBar.get(`${tfName}|${tick}`);
      if (!e || !e.bars) continue;
      const cellsPerBar = e.cells / e.bars;
      const cellsPerDay = cellsPerBar * barsPerDay;
      const totalCells = cellsPerDay * published;
      const bytes = totalCells * bytesPerCell;
      allBytes += bytes;
      const star = tfName === '15m' && tick === 10 ? '  <- your Exo setup' : '';
      console.log(
        `  ${tfName.padStart(4)}  ${String(tick).padStart(4)}   ${cellsPerBar.toFixed(1).padStart(9)}   ${Math.round(cellsPerDay)
          .toLocaleString()
          .padStart(9)}   ${Math.round(totalCells).toLocaleString().padStart(13)}   ${fmtMB(bytes).padStart(10)}${star}`,
      );
    }
  }
  console.log(`\n  ALL 9 tf/tick combos precomputed:  ${fmtGB(allBytes)}`);
  console.log(`  Raw archive (compressed, if kept): ${fmtGB(totalGz)}`);
  console.log(`  => aggregating collapses it by ${(totalGz / allBytes).toFixed(0)}x`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
