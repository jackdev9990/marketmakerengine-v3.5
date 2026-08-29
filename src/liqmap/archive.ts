/**
 * The liquidation-map archive.
 *
 * The poller's cache is a snapshot of NOW, and now is the least interesting thing about a
 * liquidation map. What a level was worth before price ran into it, whether the wall thinned out
 * or held, how far the cascade actually reached - none of that is answerable from a live cache,
 * and all of it is answerable from a series. So every snapshot is appended to disk and kept.
 *
 * NDJSON per coin per UTC day, which is the same shape the rest of this warehouse uses: append is
 * one write with no read, a corrupt tail costs one line rather than a file, and a day is the unit
 * anyone actually asks for.
 *
 * Two things keep it from becoming unmanageable. The cadence is minutes rather than the poll
 * interval - liquidation levels move when positions change, not fifteen seconds at a time - and
 * only coins carrying real size are written, because a map of four hundred dollars of open
 * interest is not history anyone will replay.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LiqMap } from './aggregate.js';

const ROOT = 'data/liqmap';

const CFG = {
  everyMs: Number(process.env.LIQMAP_ARCHIVE_MS ?? 5 * 60_000),
  /** Skip a coin whose whole map is smaller than this. */
  minTotalUsd: Number(process.env.LIQMAP_ARCHIVE_MIN_USD ?? 250_000),
  enabled: process.env.LIQMAP_ARCHIVE !== 'off',
};

const lastWrite = new Map<string, number>();

/** A coin can contain a slash on a builder DEX, so it is not safe as a path segment as-is. */
const safeCoin = (coin: string): string => coin.replace(/[^A-Za-z0-9._-]/g, '_');

const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const archivePath = (coin: string, day: string): string =>
  join(ROOT, safeCoin(coin), `${day}.ndjson`);

/**
 * One archived snapshot.
 *
 * Deliberately NOT the whole LiqMap. topLong and topShort are per-account rows, and a series of
 * those is a position-history dataset for named wallets rather than a liquidation map - a much
 * larger file and a much bigger claim about what this is for. The buckets and the mark are what a
 * replay needs.
 */
export interface ArchivedSnapshot {
  t: number;
  mark: number | null;
  whales: number;
  bucketSize: number;
  buckets: Array<[price: number, longNotional: number, shortNotional: number, count: number]>;
}

/** Append this map to its day file, if it is due and big enough to be worth keeping. */
export function archive(map: LiqMap, now = Date.now()): boolean {
  if (!CFG.enabled) return false;

  const total = map.buckets.reduce((a, b) => a + b.longNotional + b.shortNotional, 0);
  if (total < CFG.minTotalUsd) return false;

  const last = lastWrite.get(map.coin) ?? 0;
  if (now - last < CFG.everyMs) return false;

  /* Tuples rather than objects: the key names repeat on every bucket of every snapshot of every
     coin, and at this cadence that is most of the file. */
  const snap: ArchivedSnapshot = {
    t: now,
    mark: map.mark,
    whales: map.whaleCount,
    bucketSize: map.bucketSize,
    buckets: map.buckets.map((b) => [b.price, Math.round(b.longNotional), Math.round(b.shortNotional), b.count]),
  };

  const path = archivePath(map.coin, dayOf(now));
  try {
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${JSON.stringify(snap)}\n`);
    lastWrite.set(map.coin, now);
    return true;
  } catch {
    /* A failed write must never stop the poller: the live map is the product, the archive is a
       by-product. It will try again on the next due tick. */
    return false;
  }
}

/** Every snapshot for one coin on one UTC day, oldest first. */
export function readDay(coin: string, day: string): ArchivedSnapshot[] {
  const path = archivePath(coin, day);
  if (!existsSync(path)) return [];
  const out: ArchivedSnapshot[] = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      out.push(JSON.parse(line) as ArchivedSnapshot);
    } catch {
      /* One torn line - a write interrupted by a restart - costs that line and nothing else,
         which is the entire reason this is NDJSON rather than one JSON document. */
    }
  }
  return out;
}

/** Which days exist for a coin, oldest first. */
export function archivedDays(coin: string): string[] {
  const dir = join(ROOT, safeCoin(coin));
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.ndjson'))
    .map((f) => f.slice(0, -'.ndjson'.length))
    .sort();
}

/** Which coins have any history at all. */
export function archivedCoins(): string[] {
  if (!existsSync(ROOT)) return [];
  return readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}
