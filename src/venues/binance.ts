import { createInflateRaw } from 'node:zlib';
import { Readable, Transform } from 'node:stream';
import { createInterface } from 'node:readline';
import { politeFetch } from '../util/http.js';
import type { Trade, AggressorSide } from '../types.js';
import type { Venue } from './types.js';

/**
 * Binance bulk trade archive (data.binance.vision).
 *
 * Three markets, three URL shapes:
 *
 *   spot  https://data.binance.vision/data/spot/daily/{kind}/{SYM}/{SYM}-{kind}-{DATE}.zip
 *   um    https://data.binance.vision/data/futures/um/daily/{kind}/{SYM}/{SYM}-{kind}-{DATE}.zip
 *   cm    https://data.binance.vision/data/futures/cm/daily/{kind}/{SYM}/{SYM}-{kind}-{DATE}.zip
 *
 * `um` = USDT-margined linear perps (BTCUSDT). `cm` = COIN-M inverse (BTCUSD_PERP), the direct
 * analogue of the Bybit inverse book this project already ingests.
 * `kind` is `trades` (every fill) or `aggTrades` (consecutive same-price/same-side fills from one
 * taker order merged into one row).
 *
 * ---------------------------------------------------------------------------------------------
 * EVERYTHING BELOW WAS VERIFIED ON 2026-08-19 BY DOWNLOADING REAL FILES. Do not "tidy" it away.
 * ---------------------------------------------------------------------------------------------
 *
 * ZIP, NOT GZIP
 *   These are PKZIP archives holding exactly one CSV, deflate-compressed (method 8 on every file
 *   sampled, 2017 -> 2026). binanceMetrics.unzipSingle() buffers the whole archive, which is fine
 *   for a 4 KB metrics file and impossible here: BTCUSDT spot 2023-03-14 is 221,258,736 bytes
 *   compressed and 1,132,099,688 expanded (both read from the archive itself), twice the ~512 MB
 *   V8 string cap. So this module streams: read the local file header off the front of the
 *   response, then pipe the remaining bytes through zlib.createInflateRaw() into readline. Nothing
 *   is ever fully materialised - re-measured 2026-08-19, that day streams all 15,223,589 trades in
 *   78 s with a peak RSS of 93 MB while running under `--max-old-space-size=256`, and the byte
 *   count checked at the end matches the header's 1,132,099,688 exactly.
 *
 *   The sizes in the local header are never used to decide when to STOP reading a deflated entry -
 *   they are zero when the archive was written with a streaming data descriptor and 0xFFFFFFFF
 *   when it is ZIP64, and the inflate stream ends itself at the end of the deflate stream anyway.
 *   They are used only as an after-the-fact length check on what was decompressed, and only when
 *   the header actually filled them in - which on this archive it always does (cm 2020-08-11,
 *   spot 2023-03-14, um 2026-08-17 all carry flags 0x0 with a real crc32/csize/usize). Without
 *   that check a download cut short mid-file returns a short row count that the backfill would
 *   file as a complete day; with it, that day throws instead.
 *
 * COLUMN LAYOUT - varies by market AND by era, so both forms are handled
 *   trades    spot : id, price, qty, quote_qty, time, is_buyer_maker, is_best_match   (7 cols)
 *   trades    um   : id, price, qty, quote_qty, time, is_buyer_maker                  (6 cols)
 *   trades    cm   : id, price, qty, base_qty,  time, is_buyer_maker                  (6 cols)
 *   aggTrades spot : agg_trade_id, price, quantity, first_trade_id, last_trade_id,
 *                    transact_time, is_buyer_maker, is_best_match                     (8 cols)
 *   aggTrades um/cm: same without is_best_match                                       (7 cols)
 *
 *   Header rows: spot files have no header in any year sampled (2017-08-17, 2020-06-15, 2022-06-15,
 *   2024-06-15, 2024-12-15, 2025-01/03/06-15, 2026-01-15, 2026-08-17). Futures files gained one
 *   mid-history - um from 2022-08-11, cm from 2022-08-13, located by bisection - so a futures
 *   backfill that crosses those dates sees both forms in one run. Neither fact is relied on: a
 *   header is detected per file and columns are then resolved by NAME, falling back to the fixed
 *   positions above. Booleans are `true`/`false` on futures but capitalised `True`/`False` on
 *   spot, so the flag is parsed case-insensitively.
 *
 * TIMESTAMP UNITS - the trap that silently shifts a chart by 1000x
 *   Futures (um, cm) are epoch MILLISECONDS throughout.
 *   Spot was milliseconds until 2024-12-31 and switched to epoch MICROSECONDS on 2025-01-01
 *   (verified by bisection: 2024-12-31 -> 1735603200213, 2025-01-01 -> 1735689600010866; same
 *   switch day for spot aggTrades). Both eras therefore appear inside one spot backfill, so the
 *   unit is detected per row by magnitude rather than assumed - see toMillis().
 *
 * AGGRESSOR SIDE - `is_buyer_maker`
 *   TRUE means the BUYER was the resting maker, so the TAKER SOLD -> side = 'sell'.
 *   FALSE -> the taker lifted the ask -> side = 'buy'.
 *   Verified against price ticks over WHOLE days, re-measured through this module 2026-08-19:
 *     um   BTCUSDT     2026-08-17, all 2,236,208 trades: 99.40% of upticks derived 'buy',
 *                      99.17% of downticks derived 'sell' (302,176 up / 284,530 down ticks)
 *     cm   BTCUSD_PERP 2026-08-17, all 64,278 aggTrades : 97.01% / 96.96%
 *     spot TRXUSDT     2026-08-17, all 49,446 trades    : 100.00% / 100.00%
 *   (the residual is the normal case of a taker sweeping several levels, where the last print of
 *   a buy sweep can still be below the previous print.)
 *   Cross-checked a second way on BTCUSDT um 2026-08-17, where `trades` and `aggTrades` are
 *   independently formatted files describing the same tape: 2,236,208 trades and 722,836 aggTrades
 *   agree on total volume to 4e-14, on buy volume to 4e-12, on sell volume to 1e-11 and on
 *   buy-minus-sell delta to 4e-11 relative.
 *   Inverting this flag inverts CVD and every footprint delta while leaving the chart looking
 *   perfectly plausible, so the cell is asserted to be a real boolean on the first row of a file
 *   and every row after it must still start with t/T/f/F - an unreadable flag raises rather than
 *   defaulting to a side.
 *
 * SIZE UNITS
 *   spot `qty`      : BASE units (BTC for BTCUSDT).
 *   um   `qty`      : BASE units (BTC for BTCUSDT).
 *                     Proven by the file's own `quote_qty` column, which is the quote-currency
 *                     leg of the same fill: um 2026-08-17 row 1 is
 *                       7973896655,62876.0,0.003,188.628,1786924800011,false
 *                     and 62876.0 * 0.003 = 188.628 exactly. qty is therefore BTC, not USD and
 *                     not contracts.
 *   cm   `qty`      : CONTRACTS, not coins. BTCUSD_PERP is $100 of notional per contract, other
 *                     COIN-M symbols are $10. Verified both ends of history:
 *                       BTCUSD_PERP 2026-08-17  167 contracts @ 62807.0 -> base_qty 0.26589392
 *                                               167 * 100 / 62807      =      0.26589392  OK
 *                       BTCUSD_PERP 2020-08-11    1 contract  @ 11785.0 -> base_qty 0.00848536
 *                                                 1 * 100 / 11785      =      0.00848536  OK
 *                       ETHUSD_PERP 2026-06-15   82 contracts @  1723.74 -> base_qty 0.47570979
 *                                                82 *  10 / 1723.74    =      0.47570979  OK
 *   Trade.size is emitted in the venue's NATIVE unit by default, matching how Bybit inverse is
 *   already stored (see types.ts). Pass sizeIn: 'base' or 'usd' to normalise instead.
 *
 *   DO NOT read cm size from the `base_qty` column. It is corrupt for small fills, and not rarely:
 *   in a 4 MB sample of BTCUSD_PERP trades 2024-12-15, 15,328 of 74,000 rows (20.7%) carry a
 *   base_qty exactly 10^4 too large, e.g.
 *       901010889,102400.0,1.0,9.765625,1734236259093,false
 *   where 1 contract * $100 / 102400 = 0.0009765625, not 9.765625. Every deviation measured is
 *   exactly 10^4 - there is no other magnitude - and the same shape appears on 2024-12-16 and
 *   2025-06-15, so it is not a one-day glitch. It also cannot be repaired by magnitude: corrupt
 *   rows run up to a true size of 0.0099 BTC while correct rows go down to 0.0019 BTC, so the
 *   ranges overlap and no threshold separates them. Deriving size from that column produces
 *   10,000x volume spikes. Contracts * multiplier / price is computed here instead.
 *
 * DEGENERATE `is_buyer_maker` IN COIN-M `trades` - live data corruption, not a parsing bug
 *   Since 2026-07-01 the COIN-M *trades* files have is_buyer_maker stuck at `true` for 100% of
 *   rows, and carry far fewer rows than the aggTrades file for the same day - which is impossible,
 *   since aggTrades is an aggregation of trades. Sampled every day 2026-07-20..2026-08-17:
 *     BTCUSD_PERP trades   : 100.0% true on all 29 days, e.g. 2026-08-17 n=12,947
 *     BTCUSD_PERP aggTrades:  48-58% true on all 29 days, e.g. 2026-08-17 n=64,278
 *     last healthy trades day 2026-06-29: n=219,274, 50.5% true (> aggTrades n=123,578, as expected)
 *   Ingesting those files yields 100% sell-side volume, a monotonically collapsing CVD and a
 *   completely wrong chart that still looks like a chart. um and spot are unaffected (checked
 *   2026-06-29, 2026-07-01, 2026-08-17: all ~50/50).
 *
 *   Rather than hard-code that window, every day is cheaply probed before it is ingested (one
 *   64 KB range request) and a one-sided file is rejected in favour of aggTrades. aggTrades is a
 *   safe substitute for footprint work: merging consecutive same-price same-side fills from one
 *   taker preserves volume-at-price and delta exactly, and only lowers the trade COUNT.
 *
 * EARLIEST PUBLISHED DAY (from the bucket index, 2026-08-19)
 *   spot BTCUSDT      trades 2017-08-17   aggTrades 2017-08-17
 *   um   BTCUSDT      trades 2019-09-08   aggTrades 2019-12-31  <- aggTrades starts LATER here
 *   cm   BTCUSD_PERP  trades 2020-08-11   aggTrades 2020-08-11
 *   Publication lags ~2 days; 2026-08-17 was the newest day on 2026-08-19.
 */

export type BinanceMarket = 'spot' | 'um' | 'cm';
export type BinanceKind = 'trades' | 'aggTrades';

const BASE = 'https://data.binance.vision';

/** The bucket's S3 index. Listing a prefix beats probing day-by-day - see util/http.ts. */
const INDEX = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision';

/** Contract family names, matching the vocabulary Venue.markets uses for Bybit. */
const FAMILY: Record<BinanceMarket, string> = { spot: 'spot', um: 'linear', cm: 'inverse' };

/** Earliest published day for each market's flagship BTC symbol. Others differ - see earliestDay(). */
const ARCHIVE_START: Record<BinanceMarket, string> = {
  spot: '2017-08-17',
  um: '2019-09-08',
  cm: '2020-08-11',
};

export interface BinanceOptions {
  /**
   * 'auto' (default) tries `trades` and falls back to `aggTrades` when the day is unpublished or
   * fails the aggressor sanity probe. An explicit kind disables the fallback and throws instead.
   */
  kind?: BinanceKind | 'auto';
  /**
   * Unit for Trade.size.
   *   'native' (default) - spot/um: base units; cm: contracts
   *   'base'             - base units (BTC) on every market
   *   'usd'              - notional USD on every market
   */
  sizeIn?: 'native' | 'base' | 'usd';
  /** COIN-M notional per contract. Defaults to 100 for BTCUSD*, 10 otherwise (both verified). */
  contractUsd?: number;
  /** Set false to skip the pre-flight aggressor probe. Only do this if you enjoy inverted CVD. */
  probe?: boolean;
}

/** COIN-M contract multiplier in USD. BTCUSD_PERP / BTCUSD_QUARTER etc = 100, everything else 10. */
export function contractUsdFor(symbol: string): number {
  return symbol.toUpperCase().startsWith('BTCUSD') ? 100 : 10;
}

export function dayUrl(market: BinanceMarket, kind: BinanceKind, symbol: string, date: string): string {
  const seg = market === 'spot' ? 'spot' : `futures/${market}`;
  return `${BASE}/data/${seg}/daily/${kind}/${symbol}/${symbol}-${kind}-${date}.zip`;
}

// --------------------------------------------------------------------------------------------
// CSV column resolution
// --------------------------------------------------------------------------------------------

interface Columns {
  price: number;
  qty: number;
  time: number;
  buyerMaker: number;
}

/** Fixed positions for the headerless era. Identical across markets within a kind. */
const POSITIONAL: Record<BinanceKind, Columns> = {
  trades: { price: 1, qty: 2, time: 4, buyerMaker: 5 },
  aggTrades: { price: 1, qty: 2, time: 5, buyerMaker: 6 },
};

const ALIASES: Record<keyof Columns, string[]> = {
  price: ['price'],
  qty: ['qty', 'quantity'],
  time: ['time', 'transact_time'],
  buyerMaker: ['is_buyer_maker'],
};

/** A header row is one whose first field is not a number - every id column is numeric. */
function isHeaderRow(line: string): boolean {
  const end = line.indexOf(',');
  const first = end < 0 ? line : line.slice(0, end);
  return !Number.isFinite(Number(first));
}

function columnsFromHeader(line: string, kind: BinanceKind): Columns {
  const header = line.trim().split(',').map((h) => h.trim().toLowerCase());
  const out = { ...POSITIONAL[kind] };
  for (const key of ['price', 'qty', 'time', 'buyerMaker'] as const) {
    const i = ALIASES[key].map((n) => header.indexOf(n)).find((n) => n >= 0);
    if (i === undefined) {
      throw new Error(`Binance ${kind} CSV header has no column for "${key}": ${header.join(',')}`);
    }
    out[key] = i;
  }
  return out;
}

// --------------------------------------------------------------------------------------------
// Row parsing
// --------------------------------------------------------------------------------------------

/**
 * Epoch value -> epoch milliseconds, detected by magnitude because spot changes unit mid-archive.
 * At 2026 dates: seconds ~1.8e9, millis ~1.8e12, micros ~1.8e15, nanos ~1.8e18. The thresholds sit
 * in the empty decades between them and stay correct until the year 5138.
 * Micros stay exact in a double (1.8e15 < 2^53); nanos would not, hence the explicit note.
 */
function toMillis(raw: number): number {
  if (raw >= 1e17) return Math.floor(raw / 1e6); // nanoseconds - lossy past 2^53, not used today
  if (raw >= 1e14) return Math.floor(raw / 1e3); // microseconds - spot, from 2025-01-01
  if (raw >= 1e11) return raw; // milliseconds - futures always, spot until 2024-12-31
  return raw * 1000; // seconds - never seen in this archive, handled rather than silently wrong
}

const CHAR_COMMA = 44;
const CHAR_T_LOWER = 116;
const CHAR_T_UPPER = 84;
const CHAR_F_LOWER = 102;
const CHAR_F_UPPER = 70;

interface Cells {
  price: string;
  qty: string;
  time: string;
  flag: string;
}

/**
 * Pull the four fields of interest in a single pass. Avoids String.split(), which would allocate
 * an array plus every unused column for each of the ~40M rows in a busy spot day.
 * Returns null for a truncated final line rather than emitting a bogus trade.
 */
function extract(line: string, cols: Columns, last: number, out: Cells): Cells | null {
  let field = 0;
  let start = 0;
  for (let i = 0; i <= line.length; i++) {
    if (i !== line.length && line.charCodeAt(i) !== CHAR_COMMA) continue;
    if (field === cols.price) out.price = line.slice(start, i);
    else if (field === cols.qty) out.qty = line.slice(start, i);
    else if (field === cols.time) out.time = line.slice(start, i);
    else if (field === cols.buyerMaker) out.flag = line.slice(start, i);
    start = i + 1;
    if (++field > last) return out;
  }
  return null; // fewer fields than expected
}

/** Every path that cannot read the aggressor flag ends here. There is no default side. */
function badFlag(cell: string, url: string): never {
  throw new Error(`Binance is_buyer_maker is not a boolean ("${cell}") in ${url} - column layout changed`);
}

/** `true`/`True`/`TRUE` -> true. Checked strictly on the first row, per-char after that. */
function assertBooleanCell(cell: string, url: string): void {
  const v = cell.trim().toLowerCase();
  if (v !== 'true' && v !== 'false') badFlag(cell, url);
}

/**
 * is_buyer_maker -> aggressor. null when the cell is not a boolean at all, which the caller turns
 * into an error: treating an unreadable flag as one side or the other is precisely the silent
 * corruption this module exists to avoid.
 */
function sideOf(flag: string): AggressorSide | null {
  // is_buyer_maker true => the buyer was resting => the TAKER SOLD.
  const c = flag.charCodeAt(0);
  if (c === CHAR_T_LOWER || c === CHAR_T_UPPER) return 'sell';
  if (c === CHAR_F_LOWER || c === CHAR_F_UPPER) return 'buy';
  return null;
}

function sizeOf(
  qty: number,
  price: number,
  market: BinanceMarket,
  sizeIn: NonNullable<BinanceOptions['sizeIn']>,
  contractUsd: number,
): number {
  if (market === 'cm') {
    // qty is CONTRACTS. Notional is fixed in USD, so base = notional / price (never base_qty).
    if (sizeIn === 'native') return qty;
    const usd = qty * contractUsd;
    return sizeIn === 'usd' ? usd : usd / price;
  }
  // spot / um: qty is already BASE units.
  if (sizeIn === 'usd') return qty * price;
  return qty;
}

// --------------------------------------------------------------------------------------------
// Streaming zip reader
// --------------------------------------------------------------------------------------------

const LOCAL_FILE_HEADER = 0x04034b50;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
/** General-purpose bit 3: the real sizes trail the data, so the header's copies read 0. */
const FLAG_DATA_DESCRIPTOR = 0x8;
/** ZIP64 parks this in the 32-bit size fields and puts the true size in the extra field. */
const ZIP64_SENTINEL = 0xffffffff;

/**
 * Wrap a fetch chunk as a Buffer without copying. The cast is safe: a fetch body chunk is never
 * backed by a SharedArrayBuffer, and undici never writes into a chunk it has already handed out,
 * so the view stays valid until the consumer is done with it.
 */
function asBuffer(chunk: Uint8Array): Buffer {
  return Buffer.isBuffer(chunk)
    ? chunk
    : Buffer.from(chunk.buffer as ArrayBuffer, chunk.byteOffset, chunk.byteLength);
}

/** Decompressed bytes of a zip's single entry, plus the handles needed to check and stop it. */
interface ZipEntry {
  readonly stream: Readable;
  /** Uncompressed size from the local header, or null when the header carries no usable one. */
  readonly expectedBytes: number | null;
  /** Decompressed bytes delivered so far. Equals expectedBytes once the stream ends cleanly. */
  bytesOut(): number;
  /** Tear down consumer -> inflate -> fetch reader -> socket. Idempotent. */
  dispose(): void;
}

/** Passthrough that counts what flows through it and, optionally, stops dead at `limit` bytes. */
function meterStream(limit: number | null, onBytes: (n: number) => void): Transform {
  let seen = 0;
  let ended = false;
  return new Transform({
    transform(chunk: Buffer, _enc, cb): void {
      if (ended) return cb(); // past the entry: the rest of the archive is not CSV
      const take = limit === null || seen + chunk.length <= limit ? chunk : chunk.subarray(0, limit - seen);
      seen += take.length;
      onBytes(seen);
      if (take.length > 0) this.push(take);
      if (limit !== null && seen >= limit) {
        ended = true;
        this.push(null); // entry ends here; the central directory follows and is not ours
      }
      cb();
    },
  });
}

/**
 * Turn a zip response body into a stream of the single entry's decompressed bytes.
 *
 * Reads only far enough to parse the 30-byte local file header plus its variable name/extra
 * fields, then hands the rest straight to inflate. The header's sizes are never used to decide
 * when to stop reading a deflated entry - the inflate stream ends itself at the end of the deflate
 * stream, which is the only trustworthy signal (a data descriptor zeroes those fields and ZIP64
 * replaces them with 0xFFFFFFFF). They are used only as an after-the-fact length check, and only
 * when they are actually filled in - which, measured 2026-08-19, they always are on this archive:
 * every file sampled (cm 2020-08-11, spot 2023-03-14, um 2026-08-17) has flags 0x0 with a real
 * crc32, csize and usize. That check is what stops a truncated download from being recorded as a
 * complete day.
 */
async function openZipEntry(body: ReadableStream<Uint8Array>, url: string): Promise<ZipEntry> {
  const reader = body.getReader();
  let head: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  let method = -1;
  let dataStart = -1;
  let flags = 0;
  let compressedSize = 0;
  let uncompressedSize = 0;

  try {
    // Pull only until the local header is complete - a few tens of bytes, one chunk in practice.
    while (dataStart < 0) {
      const { value, done } = await reader.read();
      if (done) throw new Error(`truncated zip (no complete local header) for ${url}`);
      head = head.length === 0 ? asBuffer(value) : Buffer.concat([head, asBuffer(value)]);
      if (head.length < 30) continue;
      if (head.readUInt32LE(0) !== LOCAL_FILE_HEADER) {
        throw new Error(`not a zip archive: ${url} (signature 0x${head.readUInt32LE(0).toString(16)})`);
      }
      flags = head.readUInt16LE(6);
      method = head.readUInt16LE(8);
      compressedSize = head.readUInt32LE(18);
      uncompressedSize = head.readUInt32LE(22);
      const want = 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      if (head.length < want) continue;
      dataStart = want;
    }
    if (method !== METHOD_DEFLATE && method !== METHOD_STORE) {
      throw new Error(`unsupported zip compression method ${method} in ${url}`);
    }
  } catch (e) {
    await reader.cancel().catch(() => {}); // never leave the body downloading behind a throw
    throw e;
  }

  const usable = (n: number): number | null =>
    (flags & FLAG_DATA_DESCRIPTOR) === 0 && n !== 0 && n !== ZIP64_SENTINEL ? n : null;
  const expectedBytes = usable(uncompressedSize);

  // Copy the tail once so holding it does not pin the whole first chunk.
  const rest = Buffer.from(head.subarray(dataStart));
  const source = (async function* (): AsyncGenerator<Buffer> {
    try {
      yield rest;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        yield asBuffer(value);
      }
    } finally {
      // Runs on a clean end AND when the consumer abandons the stream. Without it, a day that
      // throws mid-parse leaves the rest of the archive downloading into a socket nobody reads
      // (measured: 10.9 MB more pulled in the 4 s after the consumer threw).
      await reader.cancel().catch(() => {});
    }
  })();

  // Readable.from pulls, so HTTP backpressure follows the reader of the decompressed stream.
  const raw = Readable.from(source);
  let bytesOut = 0;

  if (method === METHOD_STORE) {
    // Uncompressed entry: valid zip, no inflate needed - but nothing marks where the entry ends,
    // so without the declared size the central directory would be parsed as CSV rows.
    const stored = usable(compressedSize);
    if (stored === null) {
      await reader.cancel().catch(() => {});
      throw new Error(`stored (uncompressed) zip entry without a usable size in ${url}`);
    }
    const meter = meterStream(stored, (n) => (bytesOut = n));
    raw.on('error', (e) => meter.destroy(e)); // pipe() forwards data, never errors
    raw.pipe(meter);
    return {
      stream: meter,
      expectedBytes,
      bytesOut: () => bytesOut,
      dispose: () => {
        meter.destroy();
        raw.destroy();
      },
    };
  }

  const inflate = createInflateRaw();
  const meter = meterStream(null, (n) => (bytesOut = n));
  raw.on('error', (e) => inflate.destroy(e)); // pipe() forwards data, never errors
  inflate.on('error', (e) => meter.destroy(e));
  raw.pipe(inflate).pipe(meter);
  return {
    stream: meter,
    expectedBytes,
    bytesOut: () => bytesOut,
    dispose: () => {
      // Destroying only the consumer would leave `raw` pulling from the socket, so tear down the
      // whole chain; destroying `raw` runs the generator's finally, which cancels the fetch body.
      meter.destroy();
      inflate.destroy();
      raw.destroy();
    },
  };
}

// --------------------------------------------------------------------------------------------
// Pre-flight probe
// --------------------------------------------------------------------------------------------

/** Bytes of the archive pulled for the probe. ~64 KB of deflate is thousands of CSV rows. */
const PROBE_BYTES = 65_536;
/** Below this many sampled rows a one-sided file is not evidence of corruption, just a quiet day. */
const PROBE_MIN_ROWS = 400;

export interface ProbeResult {
  url: string;
  rows: number;
  buyerMaker: number;
  takerBuy: number;
  /** true when every sampled row has the same aggressor - the COIN-M corruption signature. */
  degenerate: boolean;
  /** false when the probe could not run (server ignored Range); the day is then used unchecked. */
  checked: boolean;
}

/** Inflate a deliberately truncated deflate stream, keeping whatever decoded before it ran out. */
function inflatePartial(data: Buffer, maxBytes: number): Promise<string> {
  return new Promise((resolve) => {
    const inflate = createInflateRaw();
    const parts: Buffer[] = [];
    let total = 0;
    const finish = (): void => resolve(Buffer.concat(parts).toString('utf8'));
    inflate.on('data', (c: Buffer) => {
      parts.push(c);
      total += c.length;
      if (total >= maxBytes) {
        inflate.destroy();
        finish();
      }
    });
    inflate.on('error', finish); // "unexpected end of file" is the expected outcome here
    inflate.on('end', finish);
    inflate.end(data);
  });
}

/**
 * Cheaply sample the head of a day and report the aggressor mix.
 * Resolves to null when the day is not published (404).
 */
export async function probeDay(
  market: BinanceMarket,
  kind: BinanceKind,
  symbol: string,
  date: string,
): Promise<ProbeResult | null> {
  const url = dayUrl(market, kind, symbol, date);
  const res = await politeFetch(url, { headers: { Range: `bytes=0-${PROBE_BYTES - 1}` } });
  if (res === null) return null;

  if (res.status !== 206) {
    // Range was ignored; refuse to buffer a 200 MB body just to sanity-check it.
    await res.body?.cancel().catch(() => {});
    return { url, rows: 0, buyerMaker: 0, takerBuy: 0, degenerate: false, checked: false };
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 30 || buf.readUInt32LE(0) !== LOCAL_FILE_HEADER) {
    throw new Error(`not a zip archive: ${url}`);
  }
  const dataStart = 30 + buf.readUInt16LE(26) + buf.readUInt16LE(28);
  const text = await inflatePartial(buf.subarray(dataStart), 1 << 20);

  const lines = text.split('\n');
  // The last line is almost certainly cut mid-row by the range request.
  if (lines.length > 1) lines.pop();

  let cols = POSITIONAL[kind];
  let rows = 0;
  let buyerMaker = 0;
  let takerBuy = 0;
  const cells: Cells = { price: '', qty: '', time: '', flag: '' };

  for (const line of lines) {
    if (!line) continue;
    if (rows === 0 && isHeaderRow(line)) {
      cols = columnsFromHeader(line, kind);
      continue;
    }
    const last = Math.max(cols.price, cols.qty, cols.time, cols.buyerMaker);
    if (!extract(line, cols, last, cells)) continue;
    if (rows === 0) assertBooleanCell(cells.flag, url);
    const side = sideOf(cells.flag);
    if (side === null) badFlag(cells.flag, url);
    rows++;
    if (side === 'sell') buyerMaker++;
    else takerBuy++;
  }

  const degenerate = rows >= PROBE_MIN_ROWS && (buyerMaker === 0 || takerBuy === 0);
  return { url, rows, buyerMaker, takerBuy, degenerate, checked: true };
}

// --------------------------------------------------------------------------------------------
// Bucket index
// --------------------------------------------------------------------------------------------

interface IndexPage {
  keys: string[];
  prefixes: string[];
  next: string | null;
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

async function indexPage(prefix: string, marker: string): Promise<IndexPage> {
  const url =
    `${INDEX}?delimiter=%2F&max-keys=1000&prefix=${encodeURIComponent(prefix)}` +
    (marker ? `&marker=${encodeURIComponent(marker)}` : '');
  const res = await politeFetch(url);
  if (res === null) throw new Error(`bucket index missing for prefix ${prefix}`);
  const xml = await res.text();

  const keys = [...xml.matchAll(/<Key>([^<]*)<\/Key>/g)].map((m) => decodeXml(m[1] ?? ''));
  const prefixes = [...xml.matchAll(/<Prefix>([^<]*)<\/Prefix>/g)]
    .map((m) => decodeXml(m[1] ?? ''))
    .filter((p) => p !== prefix); // the first <Prefix> echoes the request

  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const nextMarker = xml.match(/<NextMarker>([^<]*)<\/NextMarker>/);
  const next = truncated ? decodeXml(nextMarker?.[1] ?? keys[keys.length - 1] ?? '') : null;
  return { keys, prefixes, next: next || null };
}

const listPrefix = (market: BinanceMarket, kind: BinanceKind): string =>
  `data/${market === 'spot' ? 'spot' : `futures/${market}`}/daily/${kind}/`;

/**
 * Every symbol published for a market, from the bucket's CommonPrefixes.
 * COIN-M includes dated futures (ADAUSD_210326) alongside the perps (BTCUSD_PERP).
 */
export async function listSymbols(market: BinanceMarket, kind: BinanceKind = 'trades'): Promise<string[]> {
  const prefix = listPrefix(market, kind);
  const out: string[] = [];
  let marker = '';
  for (;;) {
    const page = await indexPage(prefix, marker);
    for (const p of page.prefixes) {
      const name = p.slice(prefix.length).replace(/\/$/, '');
      if (name) out.push(name);
    }
    if (!page.next) break;
    marker = page.next;
  }
  return out;
}

const DATE_IN_KEY = /-(\d{4}-\d{2}-\d{2})\.zip$/;

/**
 * Every published day for a symbol, ascending. One listing beats thousands of HEAD probes, and it
 * distinguishes a real gap from a throttled request without guessing.
 */
export async function listDays(
  market: BinanceMarket,
  symbol: string,
  kind: BinanceKind = 'trades',
): Promise<string[]> {
  const prefix = `${listPrefix(market, kind)}${symbol}/`;
  const out: string[] = [];
  let marker = '';
  for (;;) {
    const page = await indexPage(prefix, marker);
    for (const k of page.keys) {
      const m = DATE_IN_KEY.exec(k); // skips the .zip.CHECKSUM siblings
      if (m?.[1]) out.push(m[1]);
    }
    if (!page.next) break;
    marker = page.next;
  }
  out.sort();
  return out;
}

/** Earliest published day for a symbol, or null if the symbol has no data at all. */
export async function earliestDay(
  market: BinanceMarket,
  symbol: string,
  kind: BinanceKind = 'trades',
): Promise<string | null> {
  const prefix = `${listPrefix(market, kind)}${symbol}/`;
  const page = await indexPage(prefix, '');
  for (const k of page.keys) {
    const m = DATE_IN_KEY.exec(k);
    if (m?.[1]) return m[1];
  }
  return null;
}

// --------------------------------------------------------------------------------------------
// Venue
// --------------------------------------------------------------------------------------------

export interface BinanceVenue extends Venue {
  readonly market: BinanceMarket;
  streamDay(symbol: string, date: string, onTrade: (t: Trade) => void): Promise<number | null>;
  /** Which source `streamDay` would use for this day, and why. Diagnostics only. */
  resolveSource(symbol: string, date: string): Promise<{ kind: BinanceKind; probe: ProbeResult } | null>;
}

export function binanceVenue(market: BinanceMarket, options: BinanceOptions = {}): BinanceVenue {
  const wanted = options.kind ?? 'auto';
  const sizeIn = options.sizeIn ?? 'native';
  const probeEnabled = options.probe ?? true;
  const candidates: BinanceKind[] = wanted === 'auto' ? ['trades', 'aggTrades'] : [wanted];
  const id = `binance-${market}`; // distinct per market: warehouse datasetDir() uses this as a
  // path segment, so a shared id would silently merge spot and perp BTCUSDT into one dataset

  async function pick(
    symbol: string,
    date: string,
  ): Promise<{ kind: BinanceKind; probe: ProbeResult } | null> {
    let sawDegenerate: ProbeResult | null = null;

    for (const kind of candidates) {
      if (!probeEnabled) {
        const url = dayUrl(market, kind, symbol, date);
        const head = await politeFetch(url, { method: 'HEAD' });
        if (head === null) continue;
        return { kind, probe: { url, rows: 0, buyerMaker: 0, takerBuy: 0, degenerate: false, checked: false } };
      }
      const probe = await probeDay(market, kind, symbol, date);
      if (probe === null) continue; // not published in this flavour, try the next
      if (probe.degenerate) {
        sawDegenerate = probe;
        continue;
      }
      return { kind, probe };
    }

    if (sawDegenerate) {
      throw new Error(
        `Binance ${market} ${symbol} ${date}: every available source has a one-sided is_buyer_maker ` +
          `(${sawDegenerate.rows} rows sampled from ${sawDegenerate.url}, all ` +
          `${sawDegenerate.takerBuy === 0 ? 'sell' : 'buy'}-aggressor). Refusing to ingest - this is ` +
          `the known COIN-M corruption and it would produce a plausible but completely wrong chart.`,
      );
    }
    return null; // genuinely not published
  }

  return {
    id,
    market,
    markets: [FAMILY[market]],
    archiveStart: ARCHIVE_START[market],

    resolveSource: pick,

    async streamDay(symbol, date, onTrade) {
      const chosen = await pick(symbol, date);
      if (chosen === null) return null; // definitely not published

      const { kind } = chosen;
      const url = dayUrl(market, kind, symbol, date);
      const res = await politeFetch(url);
      if (res === null) return null;
      if (!res.body) throw new Error(`no response body for ${url}`);

      const contractUsd = options.contractUsd ?? contractUsdFor(symbol);
      const entry = await openZipEntry(res.body as ReadableStream<Uint8Array>, url);
      const lines = createInterface({ input: entry.stream, crlfDelay: Infinity });

      let cols = POSITIONAL[kind];
      let last = Math.max(cols.price, cols.qty, cols.time, cols.buyerMaker);
      let seenHeader = false;
      let count = 0;
      const cells: Cells = { price: '', qty: '', time: '', flag: '' };

      try {
        for await (const line of lines) {
          if (!line) continue;
          if (!seenHeader) {
            seenHeader = true;
            if (isHeaderRow(line)) {
              cols = columnsFromHeader(line, kind);
              last = Math.max(cols.price, cols.qty, cols.time, cols.buyerMaker);
              continue;
            }
          }
          if (!extract(line, cols, last, cells)) continue; // truncated final line

          const price = Number(cells.price);
          const qty = Number(cells.qty);
          const rawTs = Number(cells.time);
          if (!Number.isFinite(price) || !Number.isFinite(qty) || !Number.isFinite(rawTs)) continue;
          if (count === 0) assertBooleanCell(cells.flag, url);
          const side = sideOf(cells.flag);
          if (side === null) badFlag(cells.flag, url);

          onTrade({
            ts: toMillis(rawTs),
            price,
            size: sizeOf(qty, price, market, sizeIn, contractUsd),
            side,
            venue: id,
            symbol,
          });
          count++;
        }
      } finally {
        // Whatever ended the loop - clean end, a throw from onTrade, an inflate error - the whole
        // chain has to come down. Leaving it up keeps the rest of the file downloading.
        lines.close();
        entry.dispose();
      }

      // Reached only after a clean end of stream. A short read here means the download was cut,
      // and returning a count for it would have the backfill file a partial day as complete.
      const got = entry.bytesOut();
      if (entry.expectedBytes !== null && got !== entry.expectedBytes) {
        throw new Error(
          `Binance ${url}: decompressed ${got} bytes but the zip header declares ` +
            `${entry.expectedBytes} - truncated or corrupt download, refusing to report ${count} ` +
            `trades as a complete day`,
        );
      }
      return count;
    },
  };
}

export const binanceSpot = binanceVenue('spot');
export const binanceUm = binanceVenue('um');
export const binanceCm = binanceVenue('cm');

/**
 * Default flavour: USD-M linear perps. Binance's deepest perp book and the direct counterpart to
 * the Bybit perp already ingested here. Use binanceVenue('spot' | 'cm') for the others - their
 * ids, archive starts and size units differ, so they are separate Venue objects rather than one
 * object taking a market argument at call time.
 */
export const binance: BinanceVenue = binanceUm;
