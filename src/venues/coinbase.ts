import { politeFetch } from '../util/http.js';
import type { Trade } from '../types.js';
import type { Venue } from './types.js';

/**
 * Coinbase Exchange (formerly Coinbase Pro / GDAX) - spot.
 *
 * Everything below was measured against the live API on 2026-08-18/19, not taken from docs.
 * Where a doc claim and a measurement disagreed, the measurement is recorded and the doc claim is
 * called out as wrong.
 *
 * ============================================================================================
 * 1. THE AGGRESSOR INVERSION - the one bug that silently ruins every chart on this venue
 * ============================================================================================
 *
 * Coinbase's `side` field is the MAKER's side. Every other venue in this project reports the
 * TAKER (aggressor). So the mapping is inverted here and ONLY here:
 *
 *     Coinbase side="buy"   ->  the resting MAKER was buying (bid)  ->  taker SOLD  ->  our 'sell'
 *     Coinbase side="sell"  ->  the resting MAKER was selling (ask) ->  taker BOUGHT ->  our 'buy'
 *
 * Get this backwards and delta, CVD, imbalance and the whole footprint invert. The chart still
 * looks completely plausible - it just says the opposite of the truth - which is why this is
 * proven below rather than asserted, and why `normalizeSide()` is the single place it happens.
 *
 * EVIDENCE A - tick test, 3,000 consecutive real BTC-USD trades
 * (2026-08-18T23:14:12Z -> 23:22:05Z, pulled over three /trades pages, replayed chronologically):
 *
 *                                     upticks   downticks   -> agreement
 *     INVERTED (this file's rule)
 *       our 'buy'                         679          36      95.0% are UPTICKS
 *       our 'sell'                         20         511      96.2% are DOWNTICKS
 *       overall tick agreement                                 95.5%
 *
 *     NAIVE (side taken as aggressor)
 *       overall tick agreement                                  4.5%
 *
 *   95.5% vs 4.5%. The residual ~4.5% is ordinary tick-test noise (a taker can lift the ask
 *   without moving the price when size rests behind it), not ambiguity about the direction.
 *   1,753 of the 3,000 were zero-ticks and are excluded from the ratios above.
 *
 * EVIDENCE B - book test, independent of the tick rule, 386 live matches over 60s
 * (`matches` + `level2_batch` on one socket; each match classified against the best bid/ask
 * maintained from the L2 book at the moment it printed):
 *
 *       our 'sell' trades:  174 at/below the BID   vs   1 at/above the ASK   -> 99.4% hit the bid
 *       our 'buy'  trades:  204 at/above the ASK   vs   1 at/below the BID   -> 99.5% lifted the ask
 *       overall: 99.5% (378 correct vs 2), 6 more printed strictly inside the spread
 *
 *   A taker sell executes against the resting bid and a taker buy against the resting ask, by
 *   definition. 99.5% agreement, with the 2 exceptions explained by 50ms level2_batch lag.
 *
 * Two independent methods, same answer. `verifyAggressorInversion()` at the bottom of this file
 * re-runs Evidence A on demand so the claim can be re-checked rather than trusted.
 *
 * EVIDENCE C - re-run 2026-08-19 by an independent review, on fresh trades, same conclusion:
 *   3,000 REST trades (23:46:34Z -> 23:55:24Z), 1,413 ticked, 1,586 zero-ticks
 *     our 'buy'   706 upticks vs   34 downticks   95.4% UP
 *     our 'sell'   25 upticks vs  648 downticks   96.3% DOWN
 *     overall 95.8% inverted vs 4.2% naive
 *   307 live `matches` off the websocket over 35s, 175 ticked: 99.4% agreement after inversion.
 *   The second one matters on its own - it proves the WS `match` payload carries the same MAKER
 *   convention as REST, so one normalizeSide() is right for both feeds.
 *
 * ============================================================================================
 * 2. UNITS - stated explicitly, because guessing here is a silent 10^n error
 * ============================================================================================
 *
 *   ts     epoch MILLISECONDS.
 *          The wire format is ISO-8601 with MICROSECOND precision ("2026-08-18T23:19:10.137070Z").
 *          Date.parse() truncates to ms, so sub-ms ordering is lost. That is fine for footprint
 *          bucketing; if true tick ordering is ever needed, order by trade_id, not by ts.
 *   price  QUOTE currency per 1 BASE unit - USD per BTC for BTC-USD. quote_increment = 0.01.
 *   size   BASE units - BTC for BTC-USD. base_increment = 0.00000001 (1 satoshi).
 *          NOT USD and NOT contracts. Contrast Bybit inverse BTCUSD, where size is USD contracts
 *          (1 = $1). Summing Coinbase size and Bybit inverse size into one number is meaningless.
 *   side   the AGGRESSOR after inversion - see section 1.
 *
 * ============================================================================================
 * 3. BULK ARCHIVE - the claim "none exists" was checked, and it is only true for FREE data
 * ============================================================================================
 *
 * >>> A BULK TICK ARCHIVE DOES EXIST. IT IS PAID. <<<
 *
 * Coinbase Data Marketplace / Coinbase Institutional "Market Data" sells Coinbase Exchange trade
 * data as gzipped CSV over SFTP, foldered by asset and date, one file per pair per day:
 *
 *     /marketplace/trades/coinbase/coinbase/btc/2022/04/27
 *       trades.coinbase.coinbase.btc.usd.2022-04-27.1651017600000.1.csv.gz
 *
 * That is the same shape as the Bybit dumps this project already streams, so if a subscription is
 * ever bought, `streamDay` should be repointed at SFTP and will get ~2 orders of magnitude faster
 * (see section 5). It needs a paid entitlement plus SFTP credentials, so it cannot be used here.
 *
 * What was probed and found genuinely absent (2026-08-18), i.e. no FREE public archive:
 *     data.exchange.coinbase.com        DNS does not resolve
 *     public.exchange.coinbase.com      DNS does not resolve
 *     archive.exchange.coinbase.com     DNS does not resolve
 *     public.coinbase.com               DNS does not resolve
 *     s3://coinbase-market-data         bucket EXISTS but 403 AccessDenied - gated, not public
 *     s3://exchange-public-data         404 NoSuchBucket
 *
 * So PLAN.md's "no bulk dump exists" should read "no FREE bulk dump exists". The REST path below
 * is the free option, and it is slow.
 *
 * (`/products/{id}/candles` does serve years of OHLCV cheaply, but candles carry no per-trade
 * side, so they can never produce a footprint, a delta or a CVD. Not a substitute.)
 *
 * ============================================================================================
 * 4. REST PAGINATION - measured semantics, including one trap that silently loops forever
 * ============================================================================================
 *
 * GET https://api.exchange.coinbase.com/products/{id}/trades?limit=1000[&after=ID]
 *
 *   - Rows come back NEWEST FIRST, descending trade_id.
 *   - `limit` caps at 1000 and CLAMPS SILENTLY: ?limit=5000 returns 1000 rows with a 200 and no
 *     warning. Code that trusts the requested limit will think it read 5x what it read.
 *   - trade_id is a DENSE per-product sequence: 1000 consecutive rows stepped by exactly -1,
 *     0 exceptions. That density is what makes WS gap detection by trade_id sound.
 *   - Response headers carry the cursor: `cb-before` = highest id in the page,
 *     `cb-after` = lowest id in the page.
 *   - `?after=X` returns strictly OLDER trades (id < X, exclusive). Confirmed to work all the way
 *     down to trade_id 1, so the entire history IS reachable this way.
 *
 *   !! TRAP: `?before=X` DOES NOT WALK FORWARD. !!
 *     It returns the newest page clamped to the tip, not the page immediately after X. Measured:
 *       before = tip-50      -> ids tip+5 .. tip-49   (looks like it walked forward - it did not,
 *                                                      the whole range simply fit under the tip)
 *       before = tip-5000    -> ids tip+9 .. tip-90   (jumped to the tip, skipping ~4,900 trades)
 *       before = tip-500000  -> ids tip+13 .. tip-86  (jumped to the tip, skipping ~500,000)
 *     A forward pager built on `before` therefore silently skips almost all the range and then
 *     re-reads the tip forever. Ascending iteration is impossible on this endpoint; this file
 *     only ever walks BACKWARD with `after`.
 *
 *   - 404 means UNKNOWN PRODUCT, not missing data. politeFetch maps 404 to null, so this file
 *     converts that null into a thrown error. Returning it as "day absent" would let
 *     backfill-range record real days as permanently absent - the exact silent-skip failure
 *     util/http.ts exists to prevent. Coinbase has no day-keyed resource that can 404.
 *   - `?after=0` and `?after=1` return `[]`. An empty page is the end-of-history sentinel.
 *   - BTC-USD trade_id 1 is 2014-12-01T05:33:56.761Z at $300.00. That is the start of history.
 *
 * ============================================================================================
 * 5. RATE LIMITS AND THROUGHPUT - measured, and the documented limit is wrong
 * ============================================================================================
 *
 * Coinbase documents 10 req/s per IP for public endpoints. That is NOT sustainable. Throttling
 * responds 429 with body {"message":"Public rate limit exceeded"} and NO Retry-After header.
 *
 *   pattern                          result
 *   20-request burst @ 15 req/s      0% throttled   (short bursts are fine - a burst allowance)
 *   sustained 10 req/s, conc 10      34% throttled  (only ~4 good req/s got through)
 *   sustained 15 req/s, conc 15      52% throttled
 *   sustained 20 req/s, conc 20      59% throttled
 *   sustained  8 req/s, conc 4       29% throttled  <- the setting currently in util/http.ts
 *   sustained  6 req/s, conc 3        5% throttled
 *   sustained  5 req/s, conc 3        0% throttled  <- clean, 5.0 good req/s, ~4,800 trades/s
 *   serial, one request in flight     0% throttled  <- ~3.8 req/s, latency-bound
 *
 * Note 8/4 and 5/3 deliver the SAME ~5.6 good req/s - the extra pressure buys nothing and just
 * burns retries. util/http.ts is shared and not modified here, but its 8 rps / conc 4 entry for
 * api.exchange.coinbase.com is measurably too aggressive; 5 / 3 is the clean setting.
 *
 * !! RE-MEASURED 2026-08-19 AND THE TABLE ABOVE DID NOT REPRODUCE. !!
 *   200 requests at a sustained 8 req/s, concurrency 4 - the exact row called "29% throttled" -
 *   ran 27s and came back 200x HTTP 200, ZERO 429s, 7.4 good req/s. 5/3 was also 0%, at 4.9 good
 *   req/s, so the "8/4 and 5/3 deliver the same throughput" note is wrong too. The likeliest
 *   explanation is that the original run shared this IP with other traffic to the same host (the
 *   catalogue scraper hits it as well) and the AGGREGATE rate, not 8 req/s on its own, is what
 *   tripped the limiter. Treat the table as indicative of shape, not as exact thresholds.
 *
 *   MIN_REQUEST_GAP_MS stays at 200 regardless, deliberately: a full BTC-USD day is ~760 requests
 *   over ~6 minutes, 13x longer than that re-test, and the reader is a serial cursor chain that
 *   cannot spend a higher rate anyway. Running under the ceiling costs nothing here; getting
 *   throttled 400 pages into a day costs a retry storm. Confirmed at this setting: 724 consecutive
 *   pages for 2026-08-17 with zero 429s and zero retries.
 *
 * This file does not depend on that: the REST reader is a cursor chain, so it is serial by
 * construction (page N+1's cursor comes from page N), and MIN_REQUEST_GAP_MS caps it at 5 req/s
 * on top. At observed latency (p50 ~260ms, p95 ~600ms) that cap is not the binding constraint -
 * serialization already holds the rate near 2.9 req/s. The cap exists for the case where Coinbase
 * answers fast: one burst measured p50 107ms, which serially would be ~9 req/s and would throttle.
 *
 * THROUGHPUT. Two different numbers, and the honest one for this file is the second:
 *
 *   (a) protocol ceiling, 5 req/s with concurrency 3   ~4,800 trades/s
 *   (b) WHAT THIS FILE ACTUALLY DOES, measured         ~2,858 trades/s  (2.86 req/s)
 *
 * (b) is lower because the reader is a cursor chain: page N+1's `after` comes from page N, so it
 * cannot be parallelised and the rate is 1/(latency + handling) ~= 350ms per page. Reaching (a)
 * needs concurrency, which is only available ACROSS products or days, not within one range scan.
 * Measured end to end by reading 60,000 consecutive BTC-USD trades: 21.0s, 2,858 trades/s.
 *
 * At (b), on BTC-USD volume as of 2026-08:
 *   760,438 trades in the trailing 24h    =     761 requests  =  ~4.4 MINUTES per day
 *   209,249,953 trades in trailing 365d   = 209,250 requests  = ~20.3 HOURS   per year
 *   1,072,542,548 trades since 2014-12-01 = 1.07M   requests  =  ~4.3 DAYS    for all history
 * (Older years are far cheaper - volume grew ~10x. Measured: 2015-06-15 is 15,776 trades / 21s,
 * 2016-01-15 is 42,696 trades / 38s, so a whole month of 2015 costs less than a day of 2026.)
 *
 * For scale: Bybit publishes one gzip CSV per day, so a Bybit day is 1 request and a Bybit YEAR
 * is 365 requests. Coinbase costs 761 requests for a SINGLE day - ~760x more requests per day,
 * and a year takes ~20 hours instead of ~20 minutes. That gap is why section 3 matters.
 *
 * VERIFIED COMPLETE, not just fast. Because trade_id is dense, a correct day read must return
 * exactly (first id of the next day - first id of this day) trades. Measured:
 *   2015-06-15  ids 2180435..2196210  expected 15,776  got 15,776  0 dupes  0 out-of-window
 *   2016-01-15  ids 6100966..6143661  expected 42,696  got 42,696  0 dupes  0 out-of-window
 * Re-verified 2026-08-19, including a modern high-volume day and the awkward boundary days:
 *   BTC-USD 2015-06-15                expected 15,776   got 15,776   (15.1s)
 *   BTC-USD 2026-08-17                expected 723,411  got 723,411  (349s, 2,072 trades/s,
 *                                     peak RSS 114.6 MB while retaining nothing)
 *   BNB-USD 2025-10-22 (listing day)  expected 1,141    got 1,141    (walks down to trade_id 1)
 *   BNB-USD 2026-08-18                expected 4,059    got 4,059
 *   BNB-USD today, day runs to the tip: got exactly tip - firstIdOfDay + 1, 0 dupes
 *   BNB-USD 2020-01-01 (pre-listing)  returned null, 0 trades - the one legitimate "absent"
 * The modern day is the honest cost figure: 349s and 724 requests, not 4.4 minutes.
 * Sanity on direction: 2016-01-15 (a hard down day) came out delta -5,698, i.e. net selling,
 * which is a third independent confirmation that the inversion in section 1 is the right way up.
 *
 * ============================================================================================
 * 6. WEBSOCKET - wss://ws-feed.exchange.coinbase.com
 * ============================================================================================
 *
 * Unauthenticated channel availability, probed 2026-08-18 (this changed at some point - several
 * channels that used to be open now are not):
 *     matches       GRANTED
 *     ticker        GRANTED
 *     heartbeat     GRANTED
 *     status        GRANTED
 *     level2_batch  GRANTED, but renamed in the ack to `level2_50`
 *     ticker_batch  GRANTED, but renamed in the ack to `ticker_1000`
 *     level2        REQUIRES AUTH
 *     level3        REQUIRES AUTH
 *     full          REQUIRES AUTH   <- so the taker's own side is no longer observable for free;
 *                                      that is why Evidence B uses the book instead of `full`
 * A subscribe ack that silently omits a channel is the failure mode here: asking for `full`
 * returns a subscriptions message listing only the channels you actually got. This file checks.
 *
 * `matches` behaviour, measured:
 *   - On subscribe it sends exactly ONE `last_match` per product - the single most recent trade,
 *     not a replay burst. It is a real trade and is emitted (deduped by trade_id).
 *   - Live trade_ids are contiguous +1: 90 matches over 40s with 0 gaps, 0 dupes, 0 out-of-order.
 *   - First match landed ~700ms after subscribe. Wire lag p50 ~320ms (includes local clock skew).
 *   - `heartbeat` fires ~1/s carrying `last_trade_id`, which detects a gap even when the product
 *     is quiet and doubles as the liveness signal for the stall watchdog.
 *
 * The 30-second REST poll used elsewhere (APEP's of_spot.py) is deliberately NOT used: it samples
 * the tape and drops every trade between polls, which is survivable for CVD and fatal for a
 * footprint. This tails `matches` for full tick completeness.
 */

// ---------------------------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------------------------

const REST_BASE = 'https://api.exchange.coinbase.com';
const WS_URL = 'wss://ws-feed.exchange.coinbase.com';

/** Hard server-side cap. Asking for more returns 1000 rows and a 200 - it does not error. */
const MAX_PAGE = 1000;

/** 200ms floor => <=5 req/s, the fastest rate measured with 0% throttling. See section 5. */
const MIN_REQUEST_GAP_MS = 200;

/** First BTC-USD trade: id 1, 2014-12-01T05:33:56.761Z, $300.00. Other products start later. */
const BTC_USD_HISTORY_START = '2014-12-01';

const DAY_MS = 86_400_000;

/**
 * Slack applied at day boundaries. Time is near-monotonic in trade_id but not guaranteed to be,
 * so the seek is deliberately overshot and every row is filtered on its own timestamp instead.
 */
const BOUNDARY_SKEW_MS = 5_000;

/** Extra trade_ids to start above the seeked boundary, for the same reason. Cheap insurance. */
const BOUNDARY_SEEK_MARGIN_IDS = 2_000;

/** No message (match OR heartbeat) for this long means the socket is dead. Heartbeat is ~1/s. */
const WS_STALL_MS = 15_000;

/** Ceiling on a single reconnect gap-fill. Beyond this the tape is reported incomplete, loudly. */
const MAX_GAP_FILL_TRADES = 250_000;

// ---------------------------------------------------------------------------------------------
// Wire shapes
// ---------------------------------------------------------------------------------------------

/** A row from GET /products/{id}/trades, and the `match` / `last_match` WS payload. */
interface CoinbaseTradeRow {
  trade_id: number;
  /** MAKER side. See section 1. Never use this directly - go through normalizeSide(). */
  side: 'buy' | 'sell';
  size: string;
  price: string;
  time: string;
}

interface CoinbaseWsMessage {
  type: string;
  product_id?: string;
  trade_id?: number;
  last_trade_id?: number;
  side?: 'buy' | 'sell';
  size?: string;
  price?: string;
  time?: string;
  message?: string;
  reason?: string;
  channels?: Array<{ name: string; product_ids: string[] }>;
}

// ---------------------------------------------------------------------------------------------
// The inversion, isolated to one function
// ---------------------------------------------------------------------------------------------

/**
 * Map Coinbase's MAKER side to our AGGRESSOR side. This is the inversion, and it lives here and
 * nowhere else so there is exactly one line to audit.
 *
 *   maker bought (side="buy")  => the taker must have SOLD into that bid   => 'sell'
 *   maker sold   (side="sell") => the taker must have BOUGHT from that ask => 'buy'
 *
 * Proven empirically two ways - see Evidence A and Evidence B in the header.
 */
export function normalizeSide(makerSide: string): 'buy' | 'sell' {
  return makerSide === 'buy' ? 'sell' : 'buy';
}

/** Normalize one wire row into the project's Trade shape. Returns null on a malformed row. */
function toTrade(row: CoinbaseTradeRow, symbol: string): Trade | null {
  const ts = Date.parse(row.time); // ISO-8601 with microseconds; truncated to ms
  const price = parseFloat(row.price);
  const size = parseFloat(row.size); // BASE units (BTC for BTC-USD), not USD
  if (!Number.isFinite(ts) || !Number.isFinite(price) || !Number.isFinite(size)) return null;
  return { ts, price, size, side: normalizeSide(row.side), venue: 'coinbase', symbol };
}

// ---------------------------------------------------------------------------------------------
// REST plumbing
// ---------------------------------------------------------------------------------------------

/**
 * Serializes every REST call this venue makes and floors the spacing at MIN_REQUEST_GAP_MS.
 *
 * util/http.ts allows this host 8 rps / concurrency 4, which measured 29% throttled (section 5).
 * The cursor chain is inherently serial anyway, but latency alone is not a safe limiter: one burst
 * measured p50 107ms, which serially would be ~9 rps and would throttle. So the gap is explicit.
 */
let restChain: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const run = restChain.then(async () => {
    const wait = lastRequestAt + MIN_REQUEST_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
    return fn();
  });
  restChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export interface TradesPage {
  rows: CoinbaseTradeRow[];
  /** `cb-after` - the lowest trade_id in this page. Feed it back as `after` to go further back. */
  cursorOlder: number | null;
  /** `cb-before` - the highest trade_id in this page. */
  cursorNewer: number | null;
}

/**
 * One page of trades, newest first.
 *
 * @param after when set, returns only trades with trade_id STRICTLY LESS than this (older).
 *              There is no working forward equivalent - see the `before` trap in section 4.
 *
 * Resolves to null only at the end of history (empty page). A 404 from Coinbase means the product
 * does not exist and is raised as an error, never reported as absent data.
 */
export async function fetchTradesPage(
  symbol: string,
  after?: number,
  limit = MAX_PAGE,
  signal?: AbortSignal,
): Promise<TradesPage | null> {
  const capped = Math.min(limit, MAX_PAGE); // the API would clamp silently; be explicit
  const qs = new URLSearchParams({ limit: String(capped) });
  if (after !== undefined) qs.set('after', String(after));
  const url = `${REST_BASE}/products/${encodeURIComponent(symbol)}/trades?${qs}`;

  const res = await serialized(() => politeFetch(url, { signal }));

  // politeFetch returns null on 404. On this endpoint 404 = unknown product, NOT missing data.
  // Passing that through as "absent" would make backfill-range mark real days permanently absent.
  if (res === null) {
    throw new Error(
      `Coinbase returned 404 for product "${symbol}" - unknown product, not missing data. ` +
        `Check the id (Coinbase uses BTC-USD, not BTCUSD).`,
    );
  }

  const rows = (await res.json()) as CoinbaseTradeRow[];
  if (!Array.isArray(rows) || rows.length === 0) return null; // end of history

  const before = res.headers.get('cb-before');
  const cbAfter = res.headers.get('cb-after');
  // Fall back to the rows themselves if the headers are ever absent: the page is descending, so
  // the last row holds the lowest id.
  const lowest = rows[rows.length - 1]?.trade_id ?? null;
  const highest = rows[0]?.trade_id ?? null;

  return {
    rows,
    cursorOlder: cbAfter !== null ? Number(cbAfter) : lowest,
    cursorNewer: before !== null ? Number(before) : highest,
  };
}

/** The most recent trade on a product, i.e. the tip of the sequence. */
export async function fetchTip(symbol: string, signal?: AbortSignal): Promise<CoinbaseTradeRow> {
  const page = await fetchTradesPage(symbol, undefined, 1, signal);
  const tip = page?.rows[0];
  if (!tip) throw new Error(`Coinbase product "${symbol}" has no trades at all`);
  return tip;
}

/**
 * The timestamp of the newest trade with trade_id <= id (a floor lookup).
 * Costs one request. Returns null below the start of history.
 */
async function timeAtOrBelow(
  symbol: string,
  id: number,
  signal?: AbortSignal,
): Promise<{ id: number; ts: number } | null> {
  const page = await fetchTradesPage(symbol, id + 1, 1, signal);
  const row = page?.rows[0];
  if (!row) return null;
  const ts = Date.parse(row.time);
  return Number.isFinite(ts) ? { id: row.trade_id, ts } : null;
}

/**
 * Binary-search the smallest trade_id whose timestamp is >= `ts`.
 *
 * This is the seek primitive that makes day-scoped reads possible at all: without it, reaching an
 * arbitrary date means paging back from the tip through every intervening trade. ~30 requests for
 * BTC-USD (log2 of ~1.07e9 ids), measured at ~12s - negligible against the 761 requests a day of
 * BTC-USD actually costs.
 *
 * Assumes time is monotonic in trade_id. It is in practice, and callers must not rely on it being
 * exact anyway: every row is filtered on its own timestamp downstream.
 */
export async function seekTradeIdAtTime(
  symbol: string,
  ts: number,
  signal?: AbortSignal,
): Promise<number> {
  const tip = await fetchTip(symbol, signal);
  if (Date.parse(tip.time) < ts) return tip.trade_id + 1; // whole history is older than the target

  let lo = 1;
  let hi = tip.trade_id;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const probe = await timeAtOrBelow(symbol, mid, signal);
    if (probe === null || probe.ts < ts) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface BackwardOptions {
  /** Start strictly below this trade_id. Omit to start at the tip. */
  startBelowId?: number;
  /** Stop once a trade older than this timestamp is reached (epoch ms). */
  stopAtTs?: number;
  /** Stop once trade_id drops to or below this. */
  stopAtId?: number;
  signal?: AbortSignal;
}

/**
 * Walk trades BACKWARD in time, page by page, calling `onTrade` per row.
 *
 * Backward is the only direction available - `?before=` does not paginate forward (section 4).
 * Rows are therefore delivered NEWEST FIRST. That is safe for this project: FootprintAccumulator
 * is explicitly order independent (it resolves open/close from earliest/latest timestamps, not
 * arrival order) because Bybit's dumps are not chronological either.
 *
 * Streams: one bounded 1000-row page is held at a time and rows are handed off individually.
 * Nothing accumulates, so memory is O(page) no matter how long the range is.
 *
 * @returns the number of trades passed to onTrade.
 */
export async function streamBackward(
  symbol: string,
  onTrade: (t: Trade, row: CoinbaseTradeRow) => void,
  opts: BackwardOptions = {},
): Promise<number> {
  const { startBelowId, stopAtTs, stopAtId, signal } = opts;
  let cursor = startBelowId;
  let count = 0;

  for (;;) {
    if (signal?.aborted) throw new Error('aborted');
    const page = await fetchTradesPage(symbol, cursor, MAX_PAGE, signal);
    if (page === null) return count; // start of history

    let exhausted = false;
    for (const row of page.rows) {
      if (stopAtId !== undefined && row.trade_id <= stopAtId) {
        exhausted = true;
        break;
      }
      const t = toTrade(row, symbol);
      if (t === null) continue;
      if (stopAtTs !== undefined && t.ts < stopAtTs) {
        // Do not stop on the first straggler: timestamps are only near-monotonic in trade_id.
        // Keep reading until the page is clearly past the boundary (checked below).
        continue;
      }
      onTrade(t, row);
      count++;
    }
    if (exhausted) return count;

    const oldest = page.rows[page.rows.length - 1];
    if (!oldest) return count;
    if (stopAtTs !== undefined && Date.parse(oldest.time) < stopAtTs - BOUNDARY_SKEW_MS) {
      return count;
    }

    const next = page.cursorOlder;
    if (next === null || next <= 1) return count;
    if (cursor !== undefined && next >= cursor) {
      // Cursor failed to advance. Bail rather than spin: this is what a `before`-style forward
      // pager does forever, and it must never happen silently.
      throw new Error(
        `Coinbase cursor did not advance for ${symbol} (cursor ${cursor} -> ${next}); aborting to avoid an infinite loop`,
      );
    }
    cursor = next;
  }
}

// ---------------------------------------------------------------------------------------------
// Venue
// ---------------------------------------------------------------------------------------------

export const coinbase: Venue = {
  id: 'coinbase',
  markets: ['spot'],

  /**
   * `archiveStart` on other venues means "earliest bulk file". Coinbase publishes no free bulk
   * files at all (section 3), so this is the earliest date `streamDay` can RECONSTRUCT: BTC-USD
   * trade_id 1 is 2014-12-01. Other products start later and simply return 0 trades before their
   * own first trade.
   */
  archiveStart: BTC_USD_HISTORY_START,

  /**
   * Stream one UTC day.
   *
   * HONEST COST WARNING. This is not comparable to a bulk archive and should not be used as if it
   * were. A Bybit day is ONE request against a gzip CSV, done in seconds. A Coinbase day is a
   * ~30-request binary-search seek plus ~761 paged requests at current BTC-USD volume, which
   * measured ~4.4 MINUTES per day. Backfilling one year is ~20 hours of continuous polite
   * requests; all history since 2014 is ~4.3 days. Older years are much cheaper because volume
   * was ~10x lower (2015-06-15 took 21s), but the shape of the cost does not change.
   *
   * If Coinbase history is ever needed at scale, buy the SFTP archive in section 3 and repoint
   * this method - do not scale this up.
   *
   * Returns null only when the day is entirely before this product's first trade, which is the
   * only meaning of "not published" that exists here. It never returns null for a throttled or
   * failed read: politeFetch raises HttpGaveUp instead, so backfill-range stops rather than
   * recording a real day as absent.
   *
   * Trades arrive NEWEST FIRST within the day - see streamBackward.
   */
  async streamDay(symbol, date, onTrade): Promise<number | null> {
    const dayStart = Date.parse(`${date}T00:00:00Z`);
    if (!Number.isFinite(dayStart)) throw new Error(`bad date "${date}", expected YYYY-MM-DD`);
    const dayEnd = dayStart + DAY_MS;

    // Is the whole day before this product's first trade? That is the one legitimate "absent".
    const first = await fetchTradesPage(symbol, 2, 1);
    const firstTs = first?.rows[0] ? Date.parse(first.rows[0].time) : null;
    if (firstTs !== null && dayEnd <= firstTs) return null;

    // Seek the boundary, then deliberately start ABOVE it and let the per-row time filter trim.
    // Timestamps are only near-monotonic in trade_id, so an exact seek is not trusted.
    const tip = await fetchTip(symbol);
    let startBelowId: number | undefined;
    if (dayEnd < Date.parse(tip.time)) {
      const boundary = await seekTradeIdAtTime(symbol, dayEnd);
      startBelowId = Math.min(boundary + BOUNDARY_SEEK_MARGIN_IDS, tip.trade_id + 1);
    } // else the day runs to the tip: start at the tip (cursor undefined)

    let count = 0;
    await streamBackward(
      symbol,
      (t) => {
        // Belt and braces: the caller only ever sees trades inside [dayStart, dayEnd).
        if (t.ts >= dayStart && t.ts < dayEnd) {
          onTrade(t);
          count++;
        }
      },
      { startBelowId, stopAtTs: dayStart },
    );
    return count;
  },
};

// ---------------------------------------------------------------------------------------------
// Live WebSocket tail
// ---------------------------------------------------------------------------------------------

export interface TailStatus {
  kind:
    | 'connected'
    | 'subscribed'
    | 'disconnected'
    | 'reconnecting'
    | 'gap-detected'
    | 'gap-filled'
    | 'gap-dropped'
    | 'error';
  productId?: string;
  /** Trades missed, for gap-* events. */
  missing?: number;
  detail?: string;
}

export interface TailOptions {
  /** Coinbase product ids, e.g. ['BTC-USD']. */
  productIds: string[];
  onTrade: (t: Trade) => void;
  onStatus?: (s: TailStatus) => void;
  /** Backfill trades missed across a reconnect via REST. Default true. */
  fillGaps?: boolean;
  signal?: AbortSignal;
}

export interface TailHandle {
  close(): void;
  /** Last trade_id seen per product - the gap-detection anchor. */
  lastTradeIds(): Record<string, number>;
}

/**
 * Tail the `matches` channel for full tick completeness.
 *
 * Deliberately NOT a REST poll. A 30s poll drops every trade between samples, which is tolerable
 * for CVD and useless for a footprint, where the whole point is every print at every price.
 *
 * Correctness machinery:
 *   - `matches` + `heartbeat`. Heartbeat carries `last_trade_id` ~1/s, so a gap is caught even
 *     when the product is quiet, and it doubles as the liveness signal.
 *   - trade_id is dense per product (verified: 1000 consecutive REST rows stepping by exactly 1,
 *     and 90 live matches with 0 gaps), so `expected = last + 1` is a sound gap test.
 *   - A stall watchdog force-closes a socket that has gone quiet for WS_STALL_MS. A TCP
 *     connection that is black-holing looks identical to a quiet market without it.
 *   - On reconnect, the hole between the last id seen and the first id of the new socket is
 *     re-read over REST and replayed in ascending order.
 *   - EVERY hole that is not actually filled reports 'gap-dropped': one bigger than
 *     MAX_GAP_FILL_TRADES, one whose REST fill failed, and one seen while `fillGaps` is off.
 *     Silently carrying on would leave the consumer believing it has a complete tape when it does
 *     not, so no path advances the anchor over missing trades without saying so.
 *   - The first anchor for a product is taken one BELOW the heartbeat's `last_trade_id`, so the
 *     trade that heartbeat refers to is not mistaken for a duplicate and dropped.
 *
 * VERIFIED. Live: 60s on BTC-USD produced 681 trades, 0 malformed, 0 spurious gap events, and
 * every one of the 681 cross-checked against the same trades re-read over REST - 0 side, price or
 * timestamp mismatches, so the WS and REST paths normalize identically (same inversion, both).
 * Failure paths were then driven deterministically through a stub socket carrying real trade_ids:
 * `last_match` emitted once, duplicate id ignored, older id ignored, a 5-id hole detected and
 * REST-filled with exactly the 5 missing trades replayed in ascending order, a heartbeat-only gap
 * detected and filled while no match arrived, and a socket close followed by reconnect.
 *
 * RE-VERIFIED 2026-08-19, which found two real holes in the version above - both now fixed and
 * both re-tested against the old and the new code so the failure is on record:
 *   - a heartbeat that beat `last_match` to the socket anchored lastId AT that trade id, so the
 *     match carrying it was dedupe'd away and the print was lost. Stub socket, old code: 0 trades
 *     emitted. New code: 1, correctly inverted.
 *   - with `fillGaps: false` a hole was skipped in total silence - no status, no signal. Stub
 *     socket, old code: statuses were connected, subscribed, nothing else, while 4 trades went
 *     missing. New code: 'gap-dropped' with missing = 4.
 * Live re-run: 35s on BTC-USD, 307 trades, 0 malformed, 0 spurious gap events, subscribe ack
 * granted "heartbeat, matches"; and a real 5-id hole was again REST-filled with exactly 5 trades
 * in ascending order.
 */
export function tailTrades(opts: TailOptions): TailHandle {
  const { productIds, onTrade, onStatus, fillGaps = true, signal } = opts;
  if (typeof WebSocket === 'undefined') {
    throw new Error(
      'global WebSocket is unavailable - Node >= 22 is required for the Coinbase live tail ' +
        '(Node 21 needs --experimental-websocket). No ws dependency is used by design.',
    );
  }

  const lastId = new Map<string, number>();
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  const status = (s: TailStatus) => onStatus?.(s);

  const clearStall = () => {
    if (stallTimer !== null) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  };

  const armStall = () => {
    clearStall();
    stallTimer = setTimeout(() => {
      status({ kind: 'error', detail: `no message for ${WS_STALL_MS}ms - forcing reconnect` });
      try {
        ws?.close();
      } catch {
        /* the socket is already gone; the close handler still schedules the reconnect */
      }
    }, WS_STALL_MS);
  };

  /** Re-read [afterId+1, beforeId-1] over REST and replay ascending. */
  const fillGap = async (productId: string, afterId: number, beforeId: number): Promise<void> => {
    const missing = beforeId - afterId - 1;
    if (missing <= 0) return;
    status({ kind: 'gap-detected', productId, missing });

    if (missing > MAX_GAP_FILL_TRADES) {
      status({
        kind: 'gap-dropped',
        productId,
        missing,
        detail: `gap of ${missing} exceeds MAX_GAP_FILL_TRADES=${MAX_GAP_FILL_TRADES}; tape is INCOMPLETE`,
      });
      return;
    }

    // Bounded by MAX_GAP_FILL_TRADES, so buffering here is deliberate and capped. It buys
    // ascending replay, which is what a live consumer expects; REST only walks backward.
    const buf: Trade[] = [];
    try {
      await streamBackward(
        productId,
        (t) => {
          buf.push(t);
        },
        { startBelowId: beforeId, stopAtId: afterId, signal },
      );
    } catch (e) {
      status({
        kind: 'gap-dropped',
        productId,
        missing,
        detail: `gap fill failed: ${(e as Error).message}`,
      });
      return;
    }
    for (let i = buf.length - 1; i >= 0; i--) onTrade(buf[i]!);
    status({ kind: 'gap-filled', productId, missing: buf.length });
  };

  const handleTrade = (m: CoinbaseWsMessage): void => {
    const productId = m.product_id;
    if (
      productId === undefined ||
      m.trade_id === undefined ||
      m.side === undefined ||
      m.price === undefined ||
      m.size === undefined ||
      m.time === undefined
    ) {
      return;
    }
    const prev = lastId.get(productId);

    // Dedupe. `last_match` on subscribe repeats the newest trade, and a gap fill may overlap.
    if (prev !== undefined && m.trade_id <= prev) return;

    if (prev !== undefined && m.trade_id > prev + 1) {
      const from = prev;
      const to = m.trade_id;
      lastId.set(productId, m.trade_id); // claim it now so re-entrancy cannot double-fill
      if (fillGaps) {
        void fillGap(productId, from, to);
      } else {
        // Gap filling is off, so the hole stays a hole - but it is still announced. Advancing the
        // anchor without a word would leave the consumer holding an incomplete tape it believes is
        // complete, which is the exact failure this module exists to prevent (same reason a
        // too-large gap reports 'gap-dropped' rather than carrying on quietly).
        status({
          kind: 'gap-dropped',
          productId,
          missing: to - from - 1,
          detail: 'fillGaps is disabled; tape is INCOMPLETE across this hole',
        });
      }
    } else {
      lastId.set(productId, m.trade_id);
    }

    const t = toTrade(
      { trade_id: m.trade_id, side: m.side, size: m.size, price: m.price, time: m.time },
      productId,
    );
    if (t) onTrade(t);
  };

  const connect = (): void => {
    if (closed) return;
    const sock = new WebSocket(WS_URL);
    ws = sock;

    sock.onopen = () => {
      attempt = 0;
      status({ kind: 'connected' });
      sock.send(
        JSON.stringify({
          type: 'subscribe',
          product_ids: productIds,
          channels: ['matches', 'heartbeat'],
        }),
      );
      armStall();
    };

    sock.onmessage = (ev: MessageEvent) => {
      armStall();
      let m: CoinbaseWsMessage;
      try {
        m = JSON.parse(String(ev.data)) as CoinbaseWsMessage;
      } catch {
        return;
      }

      switch (m.type) {
        case 'subscriptions': {
          // A denied channel is omitted from the ack rather than raising an error - `full`,
          // `level2` and `level3` all behave this way now. Never assume the subscribe worked.
          const granted = (m.channels ?? []).map((c) => c.name);
          if (!granted.includes('matches')) {
            status({
              kind: 'error',
              detail: `subscribe did not grant "matches" (granted: ${granted.join(', ') || 'none'})`,
            });
          } else {
            status({ kind: 'subscribed', detail: granted.join(', ') });
          }
          return;
        }
        case 'match':
        case 'last_match':
          handleTrade(m);
          return;
        case 'heartbeat': {
          // Catches a gap while the product is quiet, before the next match ever arrives.
          const productId = m.product_id;
          if (productId === undefined || m.last_trade_id === undefined) return;
          const prev = lastId.get(productId);
          if (prev === undefined) {
            // First anchor for this product, set from a heartbeat because no match has arrived yet
            // (heartbeat fires ~1/s and can beat the `last_match` that subscribe sends).
            //
            // Anchor one BELOW the tip, never AT it. Anchoring at last_trade_id makes the
            // `last_match`/`match` carrying that very trade look like a duplicate, so it is
            // dropped - one real print silently lost on every connect a heartbeat wins. Anchored
            // below, that trade is either delivered by the socket or pulled in by the next
            // heartbeat's one-trade gap fill, and the dedupe still guarantees exactly once.
            if (m.last_trade_id > 0) lastId.set(productId, m.last_trade_id - 1);
            return;
          }
          // With fillGaps off the heartbeat stays inert: advancing the anchor here would dedupe
          // away matches the socket is still going to deliver. The hole is announced by
          // handleTrade instead, when the next match lands.
          if (m.last_trade_id > prev && fillGaps) {
            lastId.set(productId, m.last_trade_id);
            void fillGap(productId, prev, m.last_trade_id + 1);
          }
          return;
        }
        case 'error':
          status({ kind: 'error', detail: `${m.message ?? ''} ${m.reason ?? ''}`.trim() });
          return;
        default:
          return;
      }
    };

    sock.onerror = () => {
      status({ kind: 'error', detail: 'socket error' });
    };

    sock.onclose = () => {
      clearStall();
      if (closed) return;
      status({ kind: 'disconnected' });
      // Exponential backoff with jitter, same shape as util/http.ts.
      const delay = Math.min(30_000, 500 * 2 ** attempt) * (1 + Math.random() * 0.3);
      attempt++;
      status({ kind: 'reconnecting', detail: `in ${Math.round(delay)}ms` });
      setTimeout(connect, delay);
    };
  };

  const close = () => {
    closed = true;
    clearStall();
    try {
      ws?.close();
    } catch {
      /* already closed */
    }
  };

  signal?.addEventListener('abort', close, { once: true });
  connect();

  return {
    close,
    lastTradeIds: () => Object.fromEntries(lastId),
  };
}

// ---------------------------------------------------------------------------------------------
// Executable proof of the inversion
// ---------------------------------------------------------------------------------------------

export interface InversionCheck {
  sampled: number;
  ticked: number;
  /** Share of ticked trades whose tick direction agrees with our aggressor call, 0..1. */
  agreement: number;
  /** Same statistic if the inversion were dropped. Must come out near 1 - agreement. */
  naiveAgreement: number;
  buyUpticks: number;
  buyDownticks: number;
  sellUpticks: number;
  sellDownticks: number;
  verdict: 'inverted (correct)' | 'NOT inverted - INVESTIGATE';
}

/**
 * Re-run Evidence A against live data: pull real trades, classify with normalizeSide(), and check
 * that our 'sell's land on downticks and our 'buy's on upticks.
 *
 * A taker sell hits the bid and pushes price down; a taker buy lifts the ask and pushes it up. So
 * if the inversion is right, agreement is high (~95%) and naiveAgreement is its complement (~5%).
 * If those two ever swap, Coinbase changed the field's meaning and every Coinbase chart in the
 * product is now backwards - which is exactly the failure this exists to catch.
 *
 * Not a unit test with a fixture: the fact being verified is a live property of someone else's
 * API, and a frozen fixture would keep passing after they changed it.
 */
export async function verifyAggressorInversion(
  symbol = 'BTC-USD',
  sampleSize = 3000,
): Promise<InversionCheck> {
  const rows: CoinbaseTradeRow[] = [];
  let cursor: number | undefined;
  while (rows.length < sampleSize) {
    const page = await fetchTradesPage(symbol, cursor, MAX_PAGE);
    if (page === null) break;
    rows.push(...page.rows);
    if (page.cursorOlder === null) break;
    cursor = page.cursorOlder;
  }
  rows.reverse(); // API is newest-first; a tick test needs chronological order

  let buyUp = 0,
    buyDown = 0,
    sellUp = 0,
    sellDown = 0;
  for (let i = 1; i < rows.length; i++) {
    const prev = parseFloat(rows[i - 1]!.price);
    const px = parseFloat(rows[i]!.price);
    if (px === prev) continue; // zero-ticks carry no directional information
    const side = normalizeSide(rows[i]!.side);
    if (side === 'buy') px > prev ? buyUp++ : buyDown++;
    else px > prev ? sellUp++ : sellDown++;
  }

  const ticked = buyUp + buyDown + sellUp + sellDown;
  const agreement = ticked ? (buyUp + sellDown) / ticked : 0;
  return {
    sampled: rows.length,
    ticked,
    agreement,
    naiveAgreement: ticked ? (buyDown + sellUp) / ticked : 0,
    buyUpticks: buyUp,
    buyDownticks: buyDown,
    sellUpticks: sellUp,
    sellDownticks: sellDown,
    verdict: agreement > 0.75 ? 'inverted (correct)' : 'NOT inverted - INVESTIGATE',
  };
}
