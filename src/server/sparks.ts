/* THE 24-HOUR SHAPE, one small array per instrument.
 *
 * A watchlist row that prints -1.63% has told you the size of the move and nothing about how it
 * happened: a straight bleed and a spike that came all the way back read identically. The shape is
 * what makes a list of numbers a list of instruments, and it is the one thing every desk tool puts
 * in that column.
 *
 * WHY IT IS NOT DRAWN FROM THE LOCAL ARCHIVE. The archive only holds the handful of symbols this
 * install has backfilled; a watchlist can name any of 8,441. Reading the venue's own hourly kline
 * answers for all of them with one request per instrument, and an hourly line does not need to be
 * fresh - it is redrawn every five minutes and would look identical every thirty.
 *
 * The costs are bounded three ways: one in-flight request per key however many panels ask, a five
 * minute cache on success, and a short negative cache on failure so a delisted symbol in someone's
 * list cannot become a request every poll for the rest of the session.
 */
import { coinFromSymbol } from '../venues/hyperliquid.js';
import { fetchCandles, hlRateLimited } from '../liqmap/hl.js';

/** Hourly closes, oldest first. 24 of them, or as many as the venue has. */
export interface Spark { pts: number[]; at: number }

const OK_TTL_MS = 5 * 60_000;
const FAIL_TTL_MS = 60_000;
/* A refusal by the shared Hyperliquid governor is not this instrument failing - nothing was even
   asked - so it does not earn the full failure penalty. The line simply waits for the next poll. */
const BUSY_TTL_MS = 10_000;
const MAX_KEYS = 40;          // one request per row; a batch bigger than this is not a watchlist
const CACHE_CAP = 400;
const HOURS = 24;

const cache = new Map<string, Spark>();
const failed = new Map<string, number>();
const inflight = new Map<string, Promise<Spark | null>>();

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : NaN;
};

/* Bybit answers newest-first and hands every field back as a string. The close is index 4. */
async function bybitSpark(market: string, symbol: string): Promise<number[]> {
  const category = market === 'inverse' ? 'inverse' : market === 'spot' ? 'spot' : 'linear';
  const url = `https://api.bybit.com/v5/market/kline?category=${category}`
    + `&symbol=${encodeURIComponent(symbol)}&interval=60&limit=${HOURS + 1}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`bybit kline ${res.status}`);
  const j = (await res.json()) as { retCode?: number; result?: { list?: string[][] } };
  if (j.retCode !== 0 || !Array.isArray(j.result?.list)) throw new Error('bybit kline refused');
  return j.result!.list!.map((r) => num(r[4])).filter(Number.isFinite).reverse();
}

/* THROUGH THE RATE GOVERNOR, not around it. Hyperliquid's per-IP budget is shared by everything
   this box runs - the liquidation sweep, the wallet reads, the feed - and a line on a watchlist is
   the least important of them. `fetchCandles` observes the shared cooldown and answers null rather
   than retrying into a limit that is already refusing; a null becomes a negative cache entry here,
   so the row simply keeps yesterday's line for a minute. */
async function hlSpark(symbol: string): Promise<number[]> {
  const rows = await fetchCandles(coinFromSymbol(symbol), '1h', (HOURS + 1) * 3_600_000);
  if (!rows) throw new Error('hyperliquid refused or is rate limited');
  return rows.map((c) => num(c.c)).filter(Number.isFinite);
}

/** Nothing was asked, so nothing failed. Carries its own, much shorter, cool-off. */
class Busy extends Error {}

async function build(venue: string, market: string, symbol: string): Promise<number[]> {
  if (venue === 'hyperliquid') {
    /* Stand down while the venue is refusing everyone: the liquidation feed and the wallet reads
       share this budget and both outrank a line in a list. */
    if (hlRateLimited()) throw new Busy();
    return hlSpark(symbol);
  }
  if (venue === 'bybit') return bybitSpark(market, symbol);
  /* Binance is archive-only in this install and Coinbase publishes no bulk history, so a row on
     either gets no line rather than a line drawn from something else. */
  throw new Error(`no spark source for ${venue}`);
}

/**
 * Hourly closes for each `venue:market:symbol` key. Keys this process cannot price are simply
 * absent from the answer - a missing line is a column that says nothing, which is honest; a line
 * of zeroes is a chart of a market that crashed.
 */
export async function sparks(keys: string[]): Promise<Record<string, number[]>> {
  const now = Date.now();
  const want = [...new Set(keys)].slice(0, MAX_KEYS);
  const out: Record<string, number[]> = {};

  await Promise.all(want.map(async (key) => {
    const hit = cache.get(key);
    if (hit && now - hit.at < OK_TTL_MS) { out[key] = hit.pts; return; }
    const fail = failed.get(key);
    if (fail && now - fail < FAIL_TTL_MS) { if (hit) out[key] = hit.pts; return; }

    const parts = key.split(':');
    if (parts.length !== 3) return;
    const venue = parts[0] ?? '';
    const market = parts[1] ?? '';
    const symbol = parts[2] ?? '';
    if (!venue || !symbol) return;

    let job = inflight.get(key);
    if (!job) {
      job = build(venue, market, symbol)
        .then((pts) => {
          if (!pts.length) throw new Error('empty');
          const rec = { pts, at: Date.now() };
          cache.set(key, rec);
          failed.delete(key);
          /* oldest out first: a watchlist is small, but a session that browses the catalogue
             would otherwise keep every line it ever drew */
          if (cache.size > CACHE_CAP) cache.delete(cache.keys().next().value as string);
          return rec;
        })
        .catch((e) => {
          failed.set(key, e instanceof Busy ? Date.now() - (FAIL_TTL_MS - BUSY_TTL_MS) : Date.now());
          return null;
        })
        .finally(() => { inflight.delete(key); });
      inflight.set(key, job);
    }
    const rec = await job;
    /* A refused refresh keeps the line that was already there rather than blanking the column. */
    if (rec) out[key] = rec.pts;
    else if (hit) out[key] = hit.pts;
  }));

  return out;
}
