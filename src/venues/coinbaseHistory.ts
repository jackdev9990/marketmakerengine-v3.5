import { politeFetch } from '../util/http.js';
import type { Trade } from '../types.js';
import type { Venue } from './types.js';
import { normalizeSide } from './coinbase.js';

const BASE = 'https://api.exchange.coinbase.com';
const PAGE = 1000;

/**
 * Coinbase history, walked one page at a time, because Coinbase publishes no bulk archive.
 *
 * Every other venue here hands over a day as one gzip file. Coinbase hands over a thousand trades
 * per request and a cursor, and BTC-USD prints a thousand trades a minute - so a day is about
 * 1,330 requests and roughly three minutes at the polite rate. That is the price of the venue, it
 * is paid once per day, and the nightly catch-up then only ever fetches yesterday.
 *
 * THE CURSOR IS AN INTEGER, WHICH IS WHAT MAKES THIS DETERMINISTIC. `?after=X` returns the
 * thousand trades with ids X-1 down to X-1000, newest first. Trade ids on a product are dense and
 * strictly increasing with time, so a page is addressable by arithmetic rather than by following
 * an opaque cursor: to read ids C+1..C+1000 you ask for `after=C+1001`. There is no "page token
 * expired", no risk of the newest-first cursor sliding under a live tape, and a killed run
 * resumes at an id rather than at a guess.
 *
 * Finding where a day STARTS is then a binary search on that same id - about thirty requests to
 * locate a midnight in a quarter of a billion trades - rather than a walk back from the present.
 *
 * `size` is the base asset, `side` is the MAKER's, and the inversion to an aggressor lives in
 * venues/coinbase.ts and nowhere else.
 */
export const coinbaseHistory: Venue = {
  id: 'coinbase',
  markets: ['spot'],
  /* NOT A PUBLISHED ARCHIVE. See the note on the interface: everything that serves a request
     rather than running a backfill has to know the difference between a download and a walk. */
  bulkArchive: false,
  /* Not a real limit: the endpoint served 2025-06-18 at 240 million ids back, and older still is
     reachable. It is the point past which a backfill costs more requests than it is worth. */
  archiveStart: '2025-06-01',

  async streamDay(symbol, date, onTrade) {
    const dayStart = Date.parse(`${date}T00:00:00Z`);
    const dayEnd = dayStart + 86_400_000;
    if (!Number.isFinite(dayStart)) return null;

    const newest = await newestTrade(symbol);
    if (!newest) return null;
    if (dayStart > newest.ts) return null;                 // the day has not happened yet

    const startId = await idAtOrAfter(symbol, dayStart, newest);
    if (startId === null) return null;                     // older than anything served

    let cursor = startId - 1;                              // the last id already behind us
    let count = 0;
    for (;;) {
      const page = await fetchPage(symbol, cursor + PAGE + 1);
      if (page === null || !page.length) break;
      /* Newest first on the wire; the accumulator wants time moving forward. */
      let done = false;
      for (let i = page.length - 1; i >= 0; i--) {
        const row = page[i]!;
        /* PAST THE CURSOR ONLY. `after=C+1001` asks for ids C+1..C+1000, but the venue answers
           with the nearest thousand BELOW C+1001 - so wherever ids are not contiguous, the page
           back-fills with rows we have already emitted. Without this line those came round again
           as extra volume, indistinguishable from real prints once they were in a cell. */
        if (row.trade_id <= cursor) continue;
        const t = toTrade(row, symbol);
        if (!t) continue;
        if (t.ts < dayStart) continue;
        if (t.ts >= dayEnd) { done = true; break; }
        onTrade(t);
        count++;
      }
      if (done) break;
      const highest = page[0]!.trade_id;
      if (highest <= cursor) break;                        // no forward progress; stop rather than spin
      cursor = highest;
      if (cursor >= newest.id) break;                      // caught up with the live edge
    }
    return count;
  },
};

interface Row {
  trade_id: number;
  side: string;
  size: string;
  price: string;
  time: string;
}

function toTrade(row: Row, symbol: string): Trade | null {
  const ts = Date.parse(row.time);
  const price = parseFloat(row.price);
  const size = parseFloat(row.size);
  if (!Number.isFinite(ts) || !(price > 0) || !(size > 0)) return null;
  return {
    ts,
    price,
    size,
    side: normalizeSide(row.side),
    venue: 'coinbase',
    symbol,
    id: String(row.trade_id),
  };
}

async function fetchPage(symbol: string, after: number): Promise<Row[] | null> {
  const url = `${BASE}/products/${encodeURIComponent(symbol)}/trades?limit=${PAGE}`
    + (after > 0 ? `&after=${Math.floor(after)}` : '');
  const res = await politeFetch(url);
  if (!res) return null;
  const body = (await res.json()) as Row[] | { message?: string };
  return Array.isArray(body) ? body : null;
}

async function newestTrade(symbol: string): Promise<{ id: number; ts: number } | null> {
  const res = await politeFetch(`${BASE}/products/${encodeURIComponent(symbol)}/trades?limit=1`);
  if (!res) return null;
  const body = (await res.json()) as Row[];
  const row = Array.isArray(body) ? body[0] : undefined;
  if (!row) return null;
  return { id: row.trade_id, ts: Date.parse(row.time) };
}

/** The timestamp of one id, or null where the venue no longer serves it. */
async function timeOf(symbol: string, id: number): Promise<number | null> {
  const res = await politeFetch(
    `${BASE}/products/${encodeURIComponent(symbol)}/trades?limit=1&after=${Math.floor(id) + 1}`,
  );
  if (!res) return null;
  const body = (await res.json()) as Row[];
  const row = Array.isArray(body) ? body[0] : undefined;
  if (!row) return null;
  return Date.parse(row.time);
}

/**
 * The first trade id at or after a moment.
 *
 * Binary search over the id space rather than the time space, which is why it converges in about
 * thirty requests whatever the depth. The low bound starts at one and is lifted the moment the
 * venue answers nothing for an id, so a product that has been trimmed still finds its own floor.
 */
async function idAtOrAfter(
  symbol: string,
  targetMs: number,
  newest: { id: number; ts: number },
): Promise<number | null> {
  if (targetMs >= newest.ts) return newest.id;
  let lo = 1;
  let hi = newest.id;
  let answer: number | null = null;
  for (let step = 0; step < 48 && lo <= hi; step++) {
    const mid = Math.floor((lo + hi) / 2);
    const ts = await timeOf(symbol, mid);
    if (ts === null) { lo = mid + 1; continue; }   // trimmed away: the floor is above this
    if (ts >= targetMs) { answer = mid; hi = mid - 1; } else { lo = mid + 1; }
  }
  return answer;
}
