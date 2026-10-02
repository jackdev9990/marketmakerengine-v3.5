/* Big trades: the largest prints of a day, pulled straight out of the venue's own trade archive.
 *
 * The bar warehouse stores footprint CELLS - price levels with bid and ask volume - which is the
 * right shape for a footprint and the wrong shape for this. A cell says "$4.1M traded at 64,120 in
 * this minute"; it cannot say whether that was one order or four hundred. So this reads the
 * trade-level archive instead, and does it once per day per symbol, caching the handful of prints
 * that clear the floor rather than the millions that do not.
 *
 * Two different objects come out of the same pass:
 *
 *   limit   one fill, one line in the tape. Large single fills land against orders that were
 *           already RESTING there - someone was waiting, and got filled.
 *   market  every fill at the same instant merged into one sweep. The reference's own
 *           Aggregated-Market recipe - "Big Trades combine all trades at the same instant into a
 *           single volume sweep. Grouping is done at the millisecond" - and grouping any other
 *           way draws a different set of bubbles from the same tape, which is exactly the
 *           not-one-to-one the owner measured his filters against.
 *
 * A day of BTCUSDT is a few hundred megabytes and tens of millions of trades, so the extraction
 * streams and never holds the tape in memory. The cache floor is deliberately low ($50k) so that
 * raising the on-screen filter never needs a re-read.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Trade } from '../types.js';
import { VENUES } from '../backfill/run.js';
import { journalDir } from '../live/tapeJournal.js';

export interface BigTrade {
  t: number;      // epoch ms
  p: number;      // price
  q: number;      // size in the venue's unit
  usd: number;    // notional, so one filter threshold works across every symbol
  side: 'buy' | 'sell';
  n?: number;     // fills merged into this one, market orders only
}

export interface BigTradeDay {
  symbol: string;
  venue: string;
  date: string;
  floorUsd: number;
  scanned: number;
  /* 'archive' is the venue's own published tape; 'journal' is this server's recording of it,
     which is what stands in until the venue publishes. Only an archive day is cached to disk. */
  source?: 'archive' | 'journal';
  limit: BigTrade[];
  market: BigTrade[];
}

/** Cache floor. Anything above this is served from disk; below it, re-read the archive. */
export const CACHE_FLOOR_USD = 50_000;
const MAX_KEPT = 8_000; // per side, per day: enough to draw, small enough to ship over the wire

const cachePath = (venue: string, symbol: string, date: string) =>
  `data/bigtrades/${venue}/${symbol}/${date}.json`;

/**
 * Inverse contracts quote size in USD already; everything else is base units and needs the price.
 * Getting this backwards makes a $6k BTC trade look like a $400M one, so it is explicit.
 */
function notionalOf(t: Trade, inverse: boolean): number {
  return inverse ? t.size : t.size * t.price;
}

function isInverse(venue: string, symbol: string): boolean {
  if (venue === 'bybit') return !symbol.endsWith('USDT');
  return venue === 'binance-cm';
}

/** Keep the top N by notional without sorting the whole day: insert, then trim. */
class TopN {
  private items: BigTrade[] = [];
  private min = 0;
  constructor(private readonly cap: number) {}

  add(x: BigTrade): void {
    if (this.items.length >= this.cap && x.usd <= this.min) return;
    this.items.push(x);
    if (this.items.length > this.cap * 1.5) this.trim();
  }

  private trim(): void {
    this.items.sort((a, b) => b.usd - a.usd);
    this.items.length = Math.min(this.items.length, this.cap);
    const last = this.items[this.items.length - 1];
    this.min = last ? last.usd : 0;
  }

  drain(): BigTrade[] {
    this.trim();
    return this.items.sort((a, b) => a.t - b.t);
  }
}

/**
 * One streaming pass over a day.
 *
 * Trades arrive in time order from every archive this project reads, so a single running
 * accumulator is enough - no buffering, no sort. `mergeMs` no longer widens the group: the
 * reference's millisecond is exact, and a window drew "similar but not one to one".
 */
/**
 * TODAY'S trades, from the recorder's own journal. The venue publishes its trade archive a day
 * late, so the archive path can never answer for the current day - which meant the bubbles were
 * a historical feature wearing a live product's toggle, and the owner's report was simply
 * "I can't see them". The journal is the same deduped tape the forming bars are built from
 * (epoch_ms,side,quantity,price), appended in arrival order, so the merge logic downstream can
 * treat it exactly like an archive stream.
 */
function streamJournalDay(
  venueId: string,
  symbol: string,
  date: string,
  cb: (t: Trade) => void,
): number | null {
  const file = join(journalDir(venueId, symbol), `${date}.csv`);
  if (!existsSync(file)) return null;
  let n = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const c = line.split(',');
    if (c.length < 4) continue;
    const ts = Number(c[0]);
    const size = Number(c[2]);
    const price = Number(c[3]);
    if (!Number.isFinite(ts) || !Number.isFinite(size) || !Number.isFinite(price)) continue;
    cb({ ts, side: c[1] === 'b' ? 'buy' : 'sell', size, price } as Trade);
    n++;
  }
  return n;
}

export async function extractDay(
  venueId: string,
  symbol: string,
  date: string,
  opts: { floorUsd?: number } = {},
): Promise<BigTradeDay | null> {
  const venue = VENUES[venueId];
  if (!venue?.streamDay) return null;

  const floor = opts.floorUsd ?? CACHE_FLOOR_USD;
  const inverse = isInverse(venueId, symbol);

  const limit = new TopN(MAX_KEPT);
  const market = new TopN(MAX_KEPT);
  let scanned = 0;

  interface Acc { t: number; p: number; q: number; usd: number; signed: number; n: number }
  let acc: Acc | null = null;
  const flush = () => {
    const a = acc;
    // the sweep's side is its NET direction: a millisecond holding both sides is still one
    // instant of tape, and the reference sums it into one bubble facing the way it moved
    if (a && a.usd >= floor) market.add({ t: a.t, p: a.p, q: a.q, usd: a.usd, side: a.signed >= 0 ? 'buy' : 'sell', n: a.n });
    acc = null;
  };

  const todayUtc = new Date().toISOString().slice(0, 10);
  const onTrade = (t: Trade) => {
    scanned++;
    const usd = notionalOf(t, inverse);
    if (usd >= floor) limit.add({ t: t.ts, p: t.price, q: t.size, usd, side: t.side });

    const a = acc;
    if (a && a.t === t.ts) {
      // THE SAME MILLISECOND: one aggressive sweep. Volume-weighted price, total size, net side.
      a.p = (a.p * a.usd + t.price * usd) / (a.usd + usd || 1);
      a.q += t.size;
      a.usd += usd;
      a.signed += t.side === 'buy' ? usd : -usd;
      a.n++;
    } else {
      flush();
      acc = { t: t.ts, p: t.price, q: t.size, usd, signed: t.side === 'buy' ? usd : -usd, n: 1 };
    }
  };

  /* WHERE THE DAY COMES FROM, and why there are two answers.
   *
   * The venue publishes its trade archive about a day late, so TODAY has never been in it - that
   * is what the journal branch was written for. YESTERDAY is the case nobody covered: the archive
   * does not have it yet either, so this returned null and the chart drew no big trades at all
   * over the most recent complete day on screen. The recorder has that day - it is the same tape
   * the candles beside it are built from - so it is read when the archive cannot answer, and the
   * result says which source it came from, because a journal day is only as complete as the
   * recording was and a caller has to be able to know that. */
  /* AND A THIRD CASE: a venue whose "archive" is a walk.
   *
   * Coinbase publishes no bulk file, so its streamDay is 1,330 sequential REST calls and about
   * eight minutes per day. That is the right price for a backfill somebody started on purpose and
   * the wrong price entirely for a panel opening - one click over a cold day would put this
   * server into a twenty-minute request storm against the venue, on a request whose caller has
   * long since timed out. Such a venue is served from the recording or not at all, and "not at
   * all" is honest: the day is genuinely not here. `npm run backfill:range` is how it gets here. */
  let source: 'archive' | 'journal' = 'archive';
  let n: number | null = null;
  if (date === todayUtc || venue.bulkArchive === false) {
    source = 'journal';
    n = streamJournalDay(venueId, symbol, date, onTrade);
  } else {
    n = await venue.streamDay(symbol, date, onTrade);
    if (n === null) {
      source = 'journal';
      n = streamJournalDay(venueId, symbol, date, onTrade);
    }
  }
  flush();
  if (n === null) return null;

  return { symbol, venue: venueId, date, floorUsd: floor, scanned, source, limit: limit.drain(), market: market.drain() };
}

/** Is this day already on disk? Today never is - it grows all day and is streamed every time. */
export function hasBigTradeCache(venueId: string, symbol: string, date: string): boolean {
  if (date === new Date().toISOString().slice(0, 10)) return false;
  return existsSync(cachePath(venueId, symbol, date));
}

/* One extraction per day at a time. Two tabs on the same symbol asked for the same cold day at
 * the same instant and got two full passes over the same archive, competing for the disk the live
 * recorder is writing to. The second caller now waits on the first one's promise. */
const inFlight = new Map<string, Promise<BigTradeDay | null>>();

/** Cached read. The cache is keyed by day, not by threshold, so raising a filter never re-reads. */
export async function bigTradesForDay(
  venueId: string,
  symbol: string,
  date: string,
): Promise<BigTradeDay | null> {
  /* TODAY is never cached, in either direction. It streams from the live journal and grows all
     day - a cache hit would freeze the first request's partial view, and a cache WRITE would
     shadow the real archive forever once the day completes and this key stops meaning "today". */
  const todayUtc = new Date().toISOString().slice(0, 10);
  if (date === todayUtc) return extractDay(venueId, symbol, date);

  const path = cachePath(venueId, symbol, date);
  if (existsSync(path)) {
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as BigTradeDay;
    } catch {
      /* a truncated cache file is not a reason to fail the request */
    }
  }
  const key = `${venueId}:${symbol}:${date}`;
  const running = inFlight.get(key);
  if (running) return running;
  const job = (async () => {
    const day = await extractDay(venueId, symbol, date);
    if (!day) return null;
    /* A JOURNAL day is never cached. It is the recording standing in for an archive that has not
       been published yet, and it is exactly as complete as the recording was - freezing it on
       disk would keep a partial day forever, long after the venue published the real one. */
    if (day.source === 'journal') return day;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(day));
    return day;
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}
