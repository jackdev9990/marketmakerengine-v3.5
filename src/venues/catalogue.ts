/**
 * Symbol / venue catalogue - the data behind the exchange + pair picker.
 *
 * Every endpoint below was called for real on 2026-08-19. What each venue actually offers:
 *
 *   bybit    /trading/  1,912 dirs -> 28 inverse perp, 1,089 linear perp, 44 inverse quarterlies,
 *                                     647 dated linear, 104 WC_* prediction markets
 *            /spot/     1,055 dirs -> 1,055 spot
 *   binance  s3 listing 3,702 spot -> 3,696 kept
 *                         992 um   ->   989 kept = 939 linear perp + 50 dated
 *                         272 cm   ->   272 kept =  50 inverse perp + 222 dated
 *                                  (raw -> kept drops 9 CJK-named test symbols, 6 in spot and
 *                                   3 in um; 8,441 real symbols in total)
 *   coinbase /products    832 products, 517 online - NO bulk archive at all, REST only
 *
 * Two jobs:
 *   1. `refreshCatalogue()` enumerates every symbol each venue publishes, from the real listing
 *      endpoints - 9 HTTP requests for the whole thing (see each discover* function).
 *   2. `DEFAULT_PAIRS` is a curated constant of the 12 highest-volume pairs with their per-venue
 *      symbols and verified archive start dates, so the picker renders instantly and offline.
 *
 * ---------------------------------------------------------------------------------------------
 * UNITS AND AGGRESSOR SIDE. Getting either wrong yields a chart that looks completely plausible
 * and is completely wrong, so they are spelled out here and carried on every listing. Every claim
 * below was MEASURED from real day files on 2026-08-19 (the 2026-08-17 tape unless stated), not
 * read off a docs page, and the measurement is quoted next to it. Aggressor claims are checked by
 * tick test: a taker buy lifts the ask and prints up, a taker sell hits the bid and prints down.
 *
 *   bybit /trading/ - ONE schema for the whole tree, inverse, linear and WC_* alike:
 *     timestamp,symbol,side,size,price,tickDirection,trdMatchID,grossValue,homeNotional,
 *     foreignNotional,RPI. `timestamp` is float SECONDS, `side` is capitalised 'Buy'/'Sell' and is
 *     the AGGRESSOR.
 *     INVERSE `size` is USD contracts worth $1: size/price == foreignNotional on 30,510/30,510
 *     BTCUSD rows and 2,999/2,999 rows each for ETHUSD, SOLUSD and XRPUSD, while size ==
 *     foreignNotional essentially never holds. LINEAR `size` is base units (BTCUSDT: size 0.001 ==
 *     homeNotional 0.001, foreignNotional 62.87 USD).
 *     Aggressor, BTCUSD 30,510 trades: 78.4% of upticks classify 'buy', 86.2% of downticks 'sell'.
 *     Lower than Binance because this book is thin, not because the mapping is wrong - Bybit's own
 *     tickDirection column agrees with `side` on only 82.0% of directional prints, so 78/86 sits at
 *     the book's own noise floor.
 *   bybit /spot/: DIFFERENT SCHEMA on the same host - `id,timestamp,price,volume,side,rpi`,
 *     `timestamp` is epoch MILLISECONDS, `side` is lowercase 'buy'/'sell' aggressor, `volume` is
 *     base units. Reading spot with the /trading/ parser puts every bar in the year 58595, and a
 *     x1000 timestamp error is not always obvious once it is on a chart.
 *     (BTCUSDT, 60,000 trades: 93.7% of upticks 'buy', 92.7% of downticks 'sell'.)
 *   binance spot: 7 columns, NO header row, booleans capitalised `True`/`False` -
 *     id,price,qty,quote_qty,time,is_buyer_maker,is_best_match
 *   binance um:   6 columns WITH a header row (since 2022-08-11), lowercase booleans -
 *     id,price,qty,quote_qty,time,is_buyer_maker            <- no is_best_match on futures
 *     `qty` is base units on both: qty*price == quote_qty on 60,000/60,000 rows each.
 *     `time` is epoch MILLISECONDS on um, but spot switched to MICROSECONDS on 2025-01-01
 *     (2026-08-17 spot reads 1786924800063921), so the magnitude must be checked per row, not
 *     assumed per market.
 *     is_buyer_maker=true means the BUYER was resting, so the TAKER SOLD -> side 'sell'. Measured
 *     over 60,000 trades: um 99.4% of upticks classify 'buy' and 99.3% of downticks 'sell'; spot
 *     99.6% / 99.6%. Reading that flag as the taker side inverts CVD and every footprint imbalance.
 *   binance cm (COIN-M inverse): 6 columns, `id,price,qty,base_qty,time,is_buyer_maker`. `qty` is
 *     CONTRACTS worth $100 on BTC pairs and $10 on every other pair - NOT $1 like Bybit inverse.
 *     Measured against base_qty: qty*100/price reproduces it for BTCUSD_PERP and qty*10/price never
 *     does; qty*10/price reproduces it for ETHUSD_PERP and SOLUSD_PERP and qty*100/price never does.
 *     Two traps live in these files, both handled in venues/binance.ts and neither optional:
 *       - do NOT take size from `base_qty`. It is corrupt for small fills (10^4 too large), which
 *         is why only 1,347/2,999 BTCUSD_PERP rows reproduce it exactly. Derive it from contracts.
 *       - the cm `trades` files have is_buyer_maker stuck at `true` for 100% of rows since
 *         2026-07-01 (2026-08-17: 12,947/12,947 true, 0.0% of upticks classify 'buy'). That is an
 *         all-sell tape and a monotonically falling CVD. binance.ts probes each day and falls back
 *         to aggTrades; any other reader of this catalogue has to do the same.
 *   coinbase REST /products/{id}/trades: `side` is the MAKER side, i.e. side:'buy' means a resting
 *     bid was hit and the AGGRESSOR SOLD. Inverse of every other venue here, and it inverts
 *     silently. Measured over 3,000 BTC-USD trades on 2026-08-18: taking `side` as the aggressor
 *     puts 1.3% of upticks on 'buy'; inverting it puts 98.7% of upticks on 'buy' and 93.2% of
 *     downticks on 'sell'. `size` is base units.
 *
 * `sizeUnit` on each listing records which of these applies, so the UI can label the volume axis
 * rather than silently mixing $1 contracts with BTC.
 * ---------------------------------------------------------------------------------------------
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { HttpGaveUp, politeFetch, pool } from '../util/http.js';

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

export type VenueId = 'bybit' | 'binance' | 'coinbase' | 'hyperliquid';

/**
 * How the contract settles, which is what changes the maths:
 *   inverse - coin-margined, size quoted in USD contracts
 *   linear  - stable-margined, size in base units
 *   spot    - spot book, size in base units
 *   other   - not a tradeable crypto pair (Bybit's WC_* prediction markets)
 * `dated: true` marks an expiring contract rather than a perpetual; the picker hides those.
 */
export type MarketKind = 'inverse' | 'linear' | 'spot' | 'other';

/* What an instrument IS, when the venue lists more than crypto.
 *
 * Hyperliquid's HIP-3 dexes put equities, indices, metals, energy and FX on the same exchange as
 * the perps, and "linear perp" is true of all of them and useful about none: someone looking for
 * Tesla is not browsing a list of perpetual swaps. The asset class travels beside the market kind
 * rather than replacing it, because the CONTRACT is still a perp and the fee, funding and size
 * rules follow from that. */
export type AssetClass = 'crypto' | 'equity' | 'index' | 'commodity' | 'fx' | 'rates';

/** What a trade's `size` field is denominated in for this symbol. */
export type SizeUnit =
  | 'base' // e.g. BTC
  | 'usd1' // USD contracts worth $1 each   (Bybit inverse)
  | 'usd10' // USD contracts worth $10 each  (Binance COIN-M, non-BTC)
  | 'usd100'; // USD contracts worth $100 each (Binance COIN-M, BTC)

/** One (venue, market, symbol) row - the unit the picker selects. */
export interface SymbolListing {
  venue: VenueId;
  market: MarketKind;
  /** Venue-native symbol, spelled exactly as the archive path spells it. */
  symbol: string;
  /** True when free bulk day-files exist for this symbol. */
  hasArchive: boolean;
  /** First published UTC day, ISO `YYYY-MM-DD`; null when unknown or when there is no archive. */
  archiveStart: string | null;
  /** Last published UTC day, when the venue's listing gives it for free. Archives lag ~1 day. */
  archiveEnd?: string | null;
  /** Expiring contract (quarterly / weekly), not a perpetual. */
  dated?: boolean;
  /** What the instrument tracks, when the venue lists more than crypto. */
  assetClass?: AssetClass;
  /** HIP-3 builder dex this asset belongs to; absent for a venue's core universe. */
  dex?: string;
  /** The ticker without its dex prefix - what a person calls it. */
  display?: string;
  /** 24h notional at discovery, in quote currency. Used to rank and to prove it trades. */
  dayNotional?: number;
  /* Bars come from the venue's API per request rather than from a backfilled archive.
   *
   * The catalogue used to describe two states - on disk, or downloadable - and an instrument that
   * is neither was unopenable by construction. Hyperliquid is a third: it publishes no bulk
   * archive to download AND answers a candle request for any window, so it is fully chartable
   * with nothing stored. Without this flag every equity, index and metal on it rendered as a
   * greyed live-only row that did nothing when clicked. */
  onDemand?: boolean;
  sizeUnit?: SizeUnit;
  /** Earliest trade reachable at all when there is no bulk archive (Coinbase REST paging). */
  historyStart?: string | null;
}

/** A logical pair as the picker shows it, with every venue that carries it. */
export interface CataloguePair {
  /** Canonical id, e.g. `BTC-USD`. */
  id: string;
  base: string;
  /**
   * Canonical quote. Every dollar quote in `DOLLAR_QUOTE` - USD, USDT, USDC, USDE, FDUSD, TUSD,
   * BUSD and DAI - is deliberately collapsed to `USD`: they are the same chart to a trader, and
   * each venue row's `symbol` carries the literal truth (BTCUSD vs BTCUSDT vs BTC-USD vs BTCFDUSD).
   * Non-dollar quotes (EUR, BTC, ETH, ...) stay as they are and form their own pairs.
   */
  quote: string;
  venues: SymbolListing[];
}

/* SHAPE VERSION, not a build number.
 *
 * The catalogue is cached for a week, which is right for "did a venue list a new pair" and wrong
 * for "does this file know that Hyperliquid exists": a box that refreshed yesterday would carry
 * no equities for another six days and there would be nothing on screen to explain why. Bumping
 * this whenever discovery starts producing something new forces exactly one refresh, everywhere,
 * on the next request. */
export const CATALOGUE_VERSION = 2;

export interface FullCatalogue {
  /** Shape version of the discovery that produced this file; see CATALOGUE_VERSION. */
  version?: number;
  /** ISO timestamp of the discovery run. */
  fetchedAt: string;
  /** `${venue}` -> total, and `${venue}:${market}[:dated]` -> count. */
  counts: Record<string, number>;
  /** Entries skipped as non-tradeable, `${venue}:${reason}` -> count. */
  dropped: Record<string, number>;
  symbols: SymbolListing[];
}

// ---------------------------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------------------------

const BYBIT_TRADING = 'https://public.bybit.com/trading/';
const BYBIT_SPOT = 'https://public.bybit.com/spot/';
/** Files are served from here. */
const BINANCE_FILES = 'https://data.binance.vision';
/**
 * ...but the bucket is only *listable* through the S3 REST endpoint. `?delimiter=/&prefix=...`
 * returns a ListBucketResult of CommonPrefixes, 1,000 per page, paged by NextMarker.
 */
const BINANCE_S3 = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision';
const COINBASE_API = 'https://api.exchange.coinbase.com';

export const CATALOGUE_PATH = join('data', 'catalogue.json');

const UA = { 'User-Agent': 'orderflow-mobile/0.1 (catalogue)' };

// ---------------------------------------------------------------------------------------------
// Archive paths
// ---------------------------------------------------------------------------------------------

/**
 * Directory holding a symbol's day files, or null when the venue publishes no archive.
 * (venue, market) resolves the path on its own because dated contracts keep their family's
 * settlement kind - Binance's dated linear futures still live under `um/`.
 *
 * INVARIANT: `hasArchive === true` implies this returns a path. Bybit's WC_* prediction markets
 * (market 'other') publish day files under /trading/ exactly like every other symbol, with the
 * identical CSV schema - verified 2026-08-19 on WC_ARG_ALG_USDT-17JUN26 - so they resolve here
 * too. Returning null for them while discovery sets hasArchive:true left 104 rows whose flag
 * promised day files and whose path was null. The picker drops those symbols on `market`, which
 * is what they actually are, rather than by pretending their archive is missing.
 */
export function archiveDir(venue: VenueId, market: MarketKind, symbol: string): string | null {
  if (venue === 'bybit') {
    return market === 'spot' ? `${BYBIT_SPOT}${symbol}/` : `${BYBIT_TRADING}${symbol}/`;
  }
  if (venue === 'binance') {
    const seg =
      market === 'spot'
        ? 'data/spot/daily/trades'
        : market === 'inverse'
          ? 'data/futures/cm/daily/trades'
          : market === 'linear'
            ? 'data/futures/um/daily/trades'
            : null;
    return seg === null ? null : `${BINANCE_FILES}/${seg}/${symbol}/`;
  }
  return null; // coinbase publishes no bulk archive
}

/**
 * URL of one UTC day's trade file. Three naming conventions, all verified 2026-08-19.
 * This only NAMES the file. Nothing in this module ever downloads a day - see venues/bybit.ts and
 * venues/binance.ts, which stream them - so no code path here can be fed a 400 MB body.
 */
export function archiveDayUrl(
  venue: VenueId,
  market: MarketKind,
  symbol: string,
  date: string,
): string | null {
  const dir = archiveDir(venue, market, symbol);
  if (dir === null) return null;
  if (venue === 'bybit') {
    // /trading/BTCUSD/BTCUSD2019-10-01.csv.gz   - no separator
    // /spot/BTCUSDT/BTCUSDT_2022-11-10.csv.gz   - underscore (monthly `-YYYY-MM` files coexist)
    // Caveat: a handful of days were republished as `..._v2.csv.gz`, so this URL can 404 on a day
    // that IS published. The directory listing is the only way to see those - see DATE_IN_FILENAME.
    return market === 'spot' ? `${dir}${symbol}_${date}.csv.gz` : `${dir}${symbol}${date}.csv.gz`;
  }
  return `${dir}${symbol}-trades-${date}.zip`;
}

// ---------------------------------------------------------------------------------------------
// Symbol classification
// ---------------------------------------------------------------------------------------------

/** Quote assets seen across these venues, longest first so USDT can never match as USD. */
const QUOTES = [
  'FDUSD',
  'USDT',
  'USDC',
  'USDE',
  'TUSD',
  'BUSD',
  'USD1',
  'DAI',
  'USD',
  'EUR',
  'GBP',
  'TRY',
  'BRL',
  'JPY',
  'INR',
  'AUD',
  'BTC',
  'ETH',
  'BNB',
  'SOL',
  'MNT',
] as const;

/** Split a venue-native symbol into base/quote. Null when no known quote suffix matches. */
export function splitSymbol(symbol: string): { base: string; quote: string } | null {
  /* Hyperliquid quotes everything in USD and writes no quote at all: the core perps are `BTC`,
     and the HIP-3 dexes namespace theirs as `xyz:TSLA`. Both split to base + an implied USD, or
     the whole venue - every equity, index and metal on it - would be dropped here for the crime
     of not spelling out a quote nobody trades against. */
  if (symbol.includes(':')) {
    const bare = symbol.slice(symbol.indexOf(':') + 1);
    return bare ? { base: bare, quote: 'USD' } : null;
  }
  if (symbol.includes('-')) {
    // Coinbase products are already split: BTC-USD.
    const [base, quote] = symbol.split('-');
    if (base && quote && !/\d/.test(quote)) return { base, quote };
    return null; // dated contract: BTC-26DEC25
  }
  // Bybit USDC perps are spelled BTCPERP / ETHPERP - the quote is implied, never written.
  if (symbol.endsWith('PERP') && !symbol.includes('_')) {
    return { base: symbol.slice(0, -4), quote: 'USDC' };
  }
  // Binance COIN-M spells its perps BTCUSD_PERP, dated ones BTCUSD_251226.
  const underscore = symbol.indexOf('_');
  const head = underscore >= 0 ? symbol.slice(0, underscore) : symbol;
  for (const q of QUOTES) {
    if (head.length > q.length && head.endsWith(q)) {
      return { base: head.slice(0, -q.length), quote: q };
    }
  }
  return null;
}

/** Bybit inverse quarterlies are `BTCUSDH25`: quote + CME month code + 2-digit year. */
const BYBIT_INVERSE_DATED = /USD[FGHJKMNQUVXZ]\d{2}$/;

function classifyBybitTrading(symbol: string): { market: MarketKind; dated: boolean } {
  // Prediction markets, e.g. WC_USA_PAR_USDT-14JUL26. Not a pair; must not pollute the picker.
  if (symbol.startsWith('WC_')) return { market: 'other', dated: true };
  // Expiry after a dash: BTC-26DEC25 (USDC-settled) and XRPUSDT-31OCT25 (USDT-settled).
  if (symbol.includes('-')) return { market: 'linear', dated: true };
  if (BYBIT_INVERSE_DATED.test(symbol)) return { market: 'inverse', dated: true };
  if (symbol.endsWith('USDT') || symbol.endsWith('USDC') || symbol.endsWith('PERP')) {
    return { market: 'linear', dated: false };
  }
  if (symbol.endsWith('USD')) return { market: 'inverse', dated: false };
  return { market: 'other', dated: false };
}

function classifyBinance(
  segment: 'spot' | 'um' | 'cm',
  symbol: string,
): { market: MarketKind; dated: boolean } {
  if (segment === 'spot') return { market: 'spot', dated: false };
  const dated = /_\d{6}$/.test(symbol); // BTCUSDT_210326
  return { market: segment === 'cm' ? 'inverse' : 'linear', dated };
}

const bybitSizeUnit = (market: MarketKind): SizeUnit => (market === 'inverse' ? 'usd1' : 'base');

/** COIN-M contract size: $100 for BTC pairs, $10 for the rest. See the units block above. */
function binanceSizeUnit(market: MarketKind, symbol: string): SizeUnit {
  if (market !== 'inverse') return 'base';
  return symbol.startsWith('BTCUSD') ? 'usd100' : 'usd10';
}

// ---------------------------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------------------------

/**
 * Parse a Python `SimpleHTTPServer`-style directory listing.
 * Bybit serves two different templates: /trading/ writes `href="BTCUSD/"` with a trailing slash,
 * /spot/ writes `href="0GUSDT"` without one. Both have to parse, hence the tolerant strip.
 */
function parseDirectoryListing(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<a\s+href="([^"]+)"/gi)) {
    const raw = m[1];
    if (raw === undefined) continue;
    if (raw.startsWith('?') || raw.startsWith('/') || raw.startsWith('..')) continue;
    const name = decodeURIComponent(raw).replace(/\/$/, '');
    if (name) out.push(name);
  }
  return out;
}

/** Listing body, or null when the venue answers a genuine 404 (the symbol is not published). */
async function getTextOrNull(url: string): Promise<string | null> {
  const res = await politeFetch(url, { headers: UA });
  return res === null ? null : res.text();
}

async function getText(url: string): Promise<string> {
  const body = await getTextOrNull(url);
  if (body === null) throw new Error(`listing not found (404): ${url}`);
  return body;
}

/** Bybit: 2 requests, one directory listing per archive root. */
export async function discoverBybit(): Promise<SymbolListing[]> {
  const [trading, spot] = await Promise.all([getText(BYBIT_TRADING), getText(BYBIT_SPOT)]);
  const out: SymbolListing[] = [];

  for (const symbol of parseDirectoryListing(trading)) {
    const { market, dated } = classifyBybitTrading(symbol);
    out.push({
      venue: 'bybit',
      market,
      symbol,
      hasArchive: true, // presence in the archive index is the definition of having one
      archiveStart: null, // one request per symbol - resolved on demand, not during discovery
      ...(dated ? { dated: true } : {}),
      sizeUnit: bybitSizeUnit(market),
    });
  }
  for (const symbol of parseDirectoryListing(spot)) {
    out.push({
      venue: 'bybit',
      market: 'spot',
      symbol,
      hasArchive: true,
      archiveStart: null,
      sizeUnit: 'base',
    });
  }
  return out;
}

/**
 * List the CommonPrefixes under an S3 prefix, following NextMarker until the listing ends.
 * The bucket is public and unsigned; `delimiter=/` makes each symbol directory one prefix.
 * ~4 pages for spot, 1 each for um and cm, at 1,000 keys per page.
 */
async function listS3Prefixes(prefix: string, maxPages = 40): Promise<string[]> {
  const out: string[] = [];
  let marker = '';
  for (let page = 0; page < maxPages; page++) {
    const url =
      `${BINANCE_S3}?delimiter=%2F&max-keys=1000&prefix=${encodeURIComponent(prefix)}` +
      (marker ? `&marker=${encodeURIComponent(marker)}` : '');
    const xml = await getText(url);
    for (const m of xml.matchAll(/<Prefix>([^<]+)<\/Prefix>/g)) {
      const p = m[1];
      if (p === undefined || p === prefix || !p.startsWith(prefix)) continue;
      out.push(p.slice(prefix.length).replace(/\/$/, ''));
    }
    if (!/<IsTruncated>true<\/IsTruncated>/.test(xml)) return out;
    const next = /<NextMarker>([^<]*)<\/NextMarker>/.exec(xml);
    marker = next?.[1] ?? '';
    if (!marker) return out; // truncated with no marker: stop rather than loop forever
  }
  throw new Error(`S3 listing for ${prefix} did not terminate within ${maxPages} pages`);
}

/** Binance test artefacts are named in CJK ("...USDT" with Chinese chars); real ones are A-Z0-9_. */
const REAL_SYMBOL = /^[A-Z0-9_]+$/;

/** Binance: ~6 requests. Returns spot + um (linear) + cm (inverse). */
export async function discoverBinance(): Promise<{ listings: SymbolListing[]; dropped: number }> {
  const segments: Array<['spot' | 'um' | 'cm', string]> = [
    ['spot', 'data/spot/daily/trades/'],
    ['um', 'data/futures/um/daily/trades/'],
    ['cm', 'data/futures/cm/daily/trades/'],
  ];
  const listings: SymbolListing[] = [];
  let dropped = 0;

  for (const [segment, prefix] of segments) {
    for (const symbol of await listS3Prefixes(prefix)) {
      if (!REAL_SYMBOL.test(symbol)) {
        dropped++;
        continue;
      }
      const { market, dated } = classifyBinance(segment, symbol);
      listings.push({
        venue: 'binance',
        market,
        symbol,
        hasArchive: true,
        archiveStart: null,
        ...(dated ? { dated: true } : {}),
        sizeUnit: binanceSizeUnit(market, symbol),
      });
    }
  }
  return { listings, dropped };
}

/**
 * Coinbase: 1 request. There is no free bulk trade archive, so `hasArchive` is false for every
 * product and history is only reachable by paging REST `/products/{id}/trades` backwards.
 * Offline and delisted products are dropped: they can be neither streamed live nor backfilled.
 */
export async function discoverCoinbase(): Promise<{ listings: SymbolListing[]; dropped: number }> {
  const res = await politeFetch(`${COINBASE_API}/products`, { headers: UA });
  if (res === null) throw new Error('coinbase /products returned 404');
  const products = (await res.json()) as Array<{
    id: string;
    base_currency: string;
    quote_currency: string;
    status: string;
    trading_disabled?: boolean;
  }>;

  const listings: SymbolListing[] = [];
  let dropped = 0;
  for (const p of products) {
    if (p.status !== 'online' || p.trading_disabled) {
      dropped++;
      continue;
    }
    listings.push({
      venue: 'coinbase',
      market: 'spot',
      symbol: p.id,
      hasArchive: false,
      archiveStart: null,
      sizeUnit: 'base',
    });
  }
  return { listings, dropped };
}

/* ------------------------------------------------------------------ hyperliquid
 *
 * One venue, three universes: the 232 core perps, the HIP-3 builder dexes - which is where the
 * equities, indices and metals live - and spot. Everything comes from two POSTs per dex against
 * the public info endpoint, and each asset arrives with its 24h notional, which is the only
 * honest way to decide what to LIST: a builder can deploy a dex and never trade a contract on it,
 * and five of the ten currently have exactly zero volume. Those are kept out rather than shipped
 * as instruments that open an empty chart.
 */
const HL_INFO = 'https://api.hyperliquid.xyz/info';

/* THROUGH THE RATE LIMITER, not straight at the venue.
 *
 * This used to be a bare fetch that threw on the first non-200, and on 2026-08-25 that quietly
 * cost the picker its entire Hyperliquid section: the box had just started recording 73 tapes off
 * the same host, discovery ran into the venue's per-IP budget, one request came back non-200, and
 * the whole venue was dropped from the catalogue - 320 instruments, including every HIP-3 equity
 * and metal - leaving a rebuilt catalogue that looked complete and was missing a venue.
 *
 * politeFetch is the per-host queue and backoff every other venue here already goes through. It
 * learned POST for this one: Hyperliquid's entire read API is a single POST endpoint with the
 * question in the body, so there is no GET to make. */
async function hlInfo(body: unknown): Promise<any> {
  const res = await politeFetch(HL_INFO, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    absentOn: [],           // nothing here is a 404; every failure is worth retrying
  });
  if (!res) throw new Error('hyperliquid info: no response');
  return res.json();
}

/* The asset class, read off the ticker. The dexes do not declare one, and the names are the only
   signal there is - so this is a best-effort labelling that fails toward 'crypto' rather than
   inventing certainty. Wrong on a handful is fine; the label is a filter, not a fact anyone
   trades on. */
/* MEASURED AGAINST THE LIVE UNIVERSE on 2026-08-25 rather than imagined: every ticker the dexes
   actually list was read back out of the catalogue and the ones sitting in the wrong tab were
   named. `CL` is the floor code for light sweet crude and `BRENTOIL` says what it is - both were
   filed as equities because the pattern only knew the words BRENT and WTI on their own, and a
   trader looking for oil was looking at the Stocks tab. `JP225` and `KR200` are the Nikkei and
   the KOSPI 200, which are indices whatever the local naming. */
/* `GAS` IS NOT NATURAL GAS. It is Neo's gas token, one of Hyperliquid's core crypto perps, and it
   sat on the Commodities tab next to NATGAS wearing its own green coin logo - which is what a
   three-letter pattern match looks like when it is wrong. Natural gas is spelled NATGAS here. */
const HL_COMMODITY = /^(GOLD|SILVER|OIL|USOIL|COPPER|PALLADIUM|PLATINUM|WHEAT|CORN|BRENT|BRENTOIL|WTI|WTIOIL|CL|NATGAS|ALUMINIUM|ALUMINUM|NICKEL|ZINC|COCOA|COFFEE|SUGAR)$/;
const HL_INDEX = /^(US500|USA500|SP500|USTECH|SMALL2000|MAG7|SEMIS|XYZ100|H100|TOTAL2|OTHERS|BTCD|US30|NAS100|DAX|NIKKEI|JP225|KR200|HK50|FTSE100|INFOTECH|ROBOT|NUCLEAR|DEFENSE|ENERGY|BIOTECH|USENERGY)$/;
const HL_FX = /^(EUR|GBP|JPY|CHF|AUD|CAD|NZD|CNH|MXN|USDJPY|EURUSD|GBPUSD)$/;
const HL_RATES = /^(USBOND|US10Y|US2Y|BOND)$/;

/* WHAT A DEX IS FOR is a better signal than what a ticker looks like.
 *
 * Guessing per-ticker got `hyna:BASED` and `hyna:XPL` filed as equities - they are memecoins on a
 * crypto dex - because any short uppercase string that is not a known major looks like a stock.
 * The builder, though, has already made the decision: a dex is deployed to list equities, or
 * indices, or crypto, and its whole universe follows. So the DEX sets the default and the ticker
 * only overrides it when the name is unambiguous (gold is gold on any venue). Unknown dexes fall
 * back to crypto, which is what the rest of this catalogue is. */
const HL_DEX_CLASS: Record<string, AssetClass> = {
  xyz: 'equity', para: 'equity', cash: 'equity', io: 'equity', vntl: 'equity',
  mkts: 'index', km: 'index', abcd: 'index',
  flx: 'commodity',
  hyna: 'crypto',
};
const HL_CRYPTO_TICKER = /^(BTC|ETH|SOL|HYPE|XRP|DOGE|BNB|LTC|ZEC|SUI|PUMP|LIT|AVAX|LINK|ADA|TRX|DOT|NEAR|APT|ARB|OP|INJ|SEI|TIA|PEPE|WIF|BONK|ENA|AAVE|CRV|LDO|XMR|LIGHTER|BASED|XPL|GAS|TOTAL2|OTHERS|BTCD)$/;

function hlClassOf(bare: string, dex: string): AssetClass {
  if (HL_COMMODITY.test(bare)) return 'commodity';
  if (HL_FX.test(bare)) return 'fx';
  if (HL_RATES.test(bare)) return 'rates';
  if (HL_INDEX.test(bare)) return 'index';
  if (!dex) return 'crypto';                 // the core universe is crypto by construction
  if (HL_CRYPTO_TICKER.test(bare)) return 'crypto';
  return HL_DEX_CLASS[dex] ?? 'crypto';
}

export async function discoverHyperliquid(): Promise<{ listings: SymbolListing[]; dropped: number }> {
  let dexNames: string[] = [];
  try {
    const dexs = (await hlInfo({ type: 'perpDexs' })) as Array<{ name?: string } | null>;
    dexNames = (dexs || []).map((d) => d?.name).filter((n): n is string => !!n);
  } catch {
    /* the core universe is still worth having if the dex list is unavailable */
  }

  const listings: SymbolListing[] = [];
  let dropped = 0;

  for (const dex of ['', ...dexNames]) {
    let meta: any;
    let ctxs: any[];
    try {
      [meta, ctxs] = await hlInfo(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' });
    } catch {
      continue;
    }
    const universe: Array<{ name: string; szDecimals?: number }> = meta?.universe ?? [];
    universe.forEach((u, i) => {
      const vol = Number(ctxs?.[i]?.dayNtlVlm) || 0;
      /* No volume in 24 hours means no candles either - the snapshot endpoint answers with an
         empty array - so listing it would put an instrument in the picker that opens a blank
         chart. Counted rather than silently skipped. */
      if (vol <= 0) {
        dropped++;
        return;
      }
      const bare = u.name.includes(':') ? u.name.slice(u.name.indexOf(':') + 1) : u.name;
      listings.push({
        venue: 'hyperliquid',
        market: 'linear',
        symbol: u.name,
        hasArchive: false,
        archiveStart: null,
        sizeUnit: 'base',
        assetClass: hlClassOf(bare, dex),
        onDemand: true,
        dex: dex || undefined,
        display: bare,
        dayNotional: Math.round(vol),
      });
    });
  }
  return { listings, dropped };
}

/** Run every venue's discovery and fold it into one catalogue. 9 HTTP requests total. */
export async function refreshCatalogue(): Promise<FullCatalogue> {
  const [bybit, binance, coinbase, hyperliquid] = await Promise.all([
    discoverBybit(),
    discoverBinance(),
    discoverCoinbase(),
    /* Hyperliquid is allowed to fail without taking the catalogue with it: it is the newest
       source here and the only one whose shape is set by third-party builders. LOUDLY, though -
       a swallowed failure here writes a catalogue that is missing a whole venue and says nothing,
       and the picker then shows an empty Stocks tab as though the venue had stopped listing them. */
    discoverHyperliquid().catch((e: unknown) => {
      console.error('[catalogue] hyperliquid discovery failed - its instruments, including every '
        + `HIP-3 equity and metal, are NOT in this catalogue: ${(e as Error).message}`);
      return { listings: [] as SymbolListing[], dropped: 0 };
    }),
  ]);
  const symbols = [...bybit, ...binance.listings, ...coinbase.listings, ...hyperliquid.listings];

  const counts: Record<string, number> = {};
  for (const s of symbols) {
    counts[s.venue] = (counts[s.venue] ?? 0) + 1;
    const key = `${s.venue}:${s.market}${s.dated ? ':dated' : ''}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return {
    version: CATALOGUE_VERSION,
    fetchedAt: new Date().toISOString(),
    counts,
    dropped: {
      'binance:non-ascii-test-symbols': binance.dropped,
      'coinbase:offline-or-delisted': coinbase.dropped,
      'hyperliquid:no-24h-volume': hyperliquid.dropped,
    },
    symbols,
  };
}

// ---------------------------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------------------------

const WEEK_MS = 7 * 24 * 3_600_000;

/**
 * Return the catalogue, fetching only when the cache is missing, older than `maxAgeMs`, or
 * `refresh` is set. Written atomically (tmp + rename) so a killed run cannot leave a half file.
 * If discovery fails and a stale cache exists, the stale copy is returned - a picker with slightly
 * old symbols beats a picker with none - and the failure is logged, never swallowed.
 */
export async function loadCatalogue(
  opts: { refresh?: boolean; maxAgeMs?: number; path?: string } = {},
): Promise<FullCatalogue> {
  const path = opts.path ?? CATALOGUE_PATH;
  const maxAgeMs = opts.maxAgeMs ?? WEEK_MS;
  const cached = readCatalogue(path);

  if (!opts.refresh && cached && (cached.version ?? 1) >= CATALOGUE_VERSION) {
    const age = Date.now() - Date.parse(cached.fetchedAt);
    if (Number.isFinite(age) && age >= 0 && age < maxAgeMs) return cached;
  }

  try {
    const fresh = await refreshCatalogue();
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(fresh));
    renameSync(tmp, path);
    return fresh;
  } catch (e) {
    if (cached) {
      console.error(`[catalogue] refresh failed, serving cache from ${cached.fetchedAt}:`, e);
      return cached;
    }
    throw e;
  }
}

function readCatalogue(path: string): FullCatalogue | null {
  if (!existsSync(path) || !statSync(path).isFile()) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as FullCatalogue;
    return Array.isArray(parsed.symbols) ? parsed : null;
  } catch {
    return null; // a truncated cache is just a cache miss
  }
}

// ---------------------------------------------------------------------------------------------
// Archive coverage
// ---------------------------------------------------------------------------------------------

/**
 * `BTCUSD2019-10-01.csv.gz`, `BTCUSDT_2022-11-10.csv.gz`, monthly `BTCUSDT-2022-11.csv.gz`, and
 * the occasional republished day `BTCUSDZ212021-07-26_v2.csv.gz`. The `_vN` suffix is rare (zero
 * in BTCUSD's 2,513 files, zero in BTCUSDT spot's 1,422) but it exists on dated contracts, and
 * without the optional group here that day would be read as unpublished.
 */
const DATE_IN_FILENAME = /(\d{4})-(\d{2})(?:-(\d{2}))?(?:_v\d+)?\.csv\.gz$/;
/** Anything ending in a full ISO day, i.e. NOT one of Bybit spot's monthly rollups. */
const DAILY_FILENAME = /\d{4}-\d{2}-\d{2}(?:_v\d+)?\.csv\.gz$/;
const DATE_IN_S3_KEY = /-trades-(\d{4}-\d{2}-\d{2})\.zip$/;

const utcToday = (): string => new Date().toISOString().slice(0, 10);

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * First and last published day for one symbol, by the cheapest authoritative route:
 *
 *   bybit    - GET the symbol's directory listing (1 request, ~180 KB for 2,500 files) and read
 *              the first and last filename. Strictly better than probing: exact, and it also
 *              gives the end date for free.
 *   binance  - 1 S3 listing capped at `max-keys=1`. Keys sort lexicographically and the filenames
 *              embed ISO dates, so the very first key IS the first published day.
 *   coinbase - no archive; nulls.
 *
 * An empty listing is authoritative absence and returns nulls. The binary-search probe is used
 * only when the listing HOST itself gives up (e.g. S3 blocked on this network while
 * data.binance.vision is reachable) - i.e. when the answer is unknown rather than "none".
 */
export async function resolveArchiveRange(
  l: Pick<SymbolListing, 'venue' | 'market' | 'symbol' | 'hasArchive'>,
): Promise<{ start: string | null; end: string | null }> {
  if (!l.hasArchive) return { start: null, end: null };
  const dir = archiveDir(l.venue, l.market, l.symbol);
  if (dir === null) return { start: null, end: null };

  if (l.venue === 'bybit') {
    const html = await getTextOrNull(dir);
    if (html === null) return { start: null, end: null }; // 404: this symbol is not published
    const files = parseDirectoryListing(html).filter((f) => f.endsWith('.csv.gz'));
    // Bybit spot publishes BOTH monthly `SYM-2022-11.csv.gz` and daily `SYM_2022-11-10.csv.gz`
    // files in the same directory, overlapping in time. This pipeline is day-based, so only the
    // daily files count; folding a month file in as a day would pack 30 days into one bar.
    const daily = files.filter((f) => DAILY_FILENAME.test(f));
    const dates = (daily.length ? daily : files)
      .map((f) => {
        const m = DATE_IN_FILENAME.exec(f);
        if (!m || !m[1] || !m[2]) return null;
        return `${m[1]}-${m[2]}-${m[3] ?? '01'}`; // month-only rollup counts from day 1
      })
      .filter((d): d is string => d !== null)
      .sort();
    return { start: dates[0] ?? null, end: dates[dates.length - 1] ?? null };
  }

  if (l.venue === 'binance') {
    const prefix = dir.slice(`${BINANCE_FILES}/`.length);
    let xml: string | null;
    try {
      xml = await getTextOrNull(`${BINANCE_S3}?max-keys=1&prefix=${encodeURIComponent(prefix)}`);
    } catch (e) {
      // The S3 host gave up (blocked network, throttled). data.binance.vision serves the files
      // from a different host, so probe there instead of reporting an absence we cannot see.
      if (!(e instanceof HttpGaveUp)) throw e;
      return { start: await probeArchiveStart(l), end: null };
    }
    // An empty ListBucketResult is authoritative: the symbol has no daily archive under this
    // market. Probing 12 more days for it would just be noise.
    const key = xml === null ? '' : (/<Key>([^<]+)<\/Key>/.exec(xml)?.[1] ?? '');
    // The end date is not free here - it would mean paging every key - and the archive always
    // lags about a day, so callers should treat "yesterday" as the end.
    return { start: DATE_IN_S3_KEY.exec(key)?.[1] ?? null, end: null };
  }

  return { start: null, end: null };
}

/** HEAD one day file. `null` from politeFetch is a real 404; a throttled 403 throws instead. */
export async function archiveDayExists(
  l: Pick<SymbolListing, 'venue' | 'market' | 'symbol'>,
  date: string,
): Promise<boolean> {
  const url = archiveDayUrl(l.venue, l.market, l.symbol, date);
  if (url === null) return false;
  // Deliberately NOT catching HttpGaveUp: a throttling episode has to abort the probe, never be
  // recorded as "day missing". That mistake would report archiveStart years too late and the
  // resulting backfill would quietly skip real data.
  const res = await politeFetch(url, { method: 'HEAD', headers: UA });
  await res?.body?.cancel().catch(() => {});
  return res !== null;
}

/**
 * Binary-search the first published day. The fallback for any venue with no directory listing.
 *
 * Availability is assumed to be one broadly contiguous block [start, end], which holds for every
 * perpetual and spot archive here. It does NOT hold for Bybit's expired quarterlies: BTCUSDZ21
 * publishes 28 files in total - one in July 2021, the last few weeks of December 2021, and a
 * stray 2022-12-12 - so an anchor sweep can miss the block entirely and this returns null.
 * That is why the directory listing, not this probe, is the primary route for Bybit.
 *
 * Three phases, so a delisted symbol (whose newest day is absent) still resolves:
 *
 *   1. Probe ~12 anchor dates spread over the window, newest first, to find ANY published day.
 *      An active symbol resolves this on probe #1.
 *   2. Binary search below it, holding `lo` known-absent and `hi` known-present.
 *   3. Re-check the 3 days under the answer; if one exists, the boundary sat on a hole, so the
 *      search restarts below it. Without this a single missing day reports a late start.
 *
 * ~27 HEADs worst case against ~2,500 for a day-by-day walk. If the true start is before
 * `earliest`, `earliest` is returned - widen the window rather than trusting the edge.
 */
export async function probeArchiveStart(
  l: Pick<SymbolListing, 'venue' | 'market' | 'symbol'>,
  opts: { earliest?: string; latest?: string; anchors?: number } = {},
): Promise<string | null> {
  const earliest = opts.earliest ?? '2017-07-01'; // before every archive named in this file
  const latest = opts.latest ?? shiftDate(utcToday(), -1); // today's file is not published yet
  const anchors = Math.max(2, opts.anchors ?? 12);

  const loMs = Date.parse(`${earliest}T00:00:00Z`);
  const hiMs = Date.parse(`${latest}T00:00:00Z`);
  if (!Number.isFinite(loMs) || !Number.isFinite(hiMs) || hiMs < loMs) return null;
  const span = Math.round((hiMs - loMs) / 86_400_000);

  // Phase 1
  let present: number | null = null;
  for (let i = 0; i < anchors; i++) {
    const offset = Math.round((span * (anchors - 1 - i)) / (anchors - 1));
    if (await archiveDayExists(l, shiftDate(earliest, offset))) {
      present = offset;
      break;
    }
  }
  if (present === null) return null; // nothing published anywhere in the window

  // Phase 2: invariant - offset `absentLo` is absent, offset `hi` is present.
  let absentLo = -1; // -1 means "before the window", treated as absent
  let hi = present;
  while (hi - absentLo > 1) {
    const mid = absentLo + Math.floor((hi - absentLo) / 2);
    if (await archiveDayExists(l, shiftDate(earliest, mid))) hi = mid;
    else absentLo = mid;
  }

  // Phase 3
  for (let back = 1; back <= 3 && hi - back >= 0; back++) {
    const below = shiftDate(earliest, hi - back);
    if (await archiveDayExists(l, below)) {
      return probeArchiveStart(l, { earliest, latest: below, anchors });
    }
  }
  return shiftDate(earliest, hi);
}

/**
 * Earliest trade Coinbase will serve for a product. Trade ids start at 1 and `after` pages
 * backwards, so `after=2&limit=1` returns trade #1 - the first fill in that book's life - in one
 * request. This is REST history, NOT a bulk archive: backfilling it means paging 1,000 trades at
 * a time, which is why `hasArchive` stays false.
 */
export async function probeCoinbaseHistoryStart(productId: string): Promise<string | null> {
  const res = await politeFetch(
    `${COINBASE_API}/products/${encodeURIComponent(productId)}/trades?after=2&limit=1`,
    { headers: UA },
  );
  if (res === null) return null;
  const rows = (await res.json()) as Array<{ time?: string }>;
  const time = rows[0]?.time;
  return time ? time.slice(0, 10) : null;
}

/** Fill in `archiveStart`/`archiveEnd` for many listings, politely and in bounded parallel. */
export async function resolveArchiveRanges(
  listings: readonly SymbolListing[],
  concurrency = 3,
): Promise<SymbolListing[]> {
  return pool(listings, concurrency, async (l) => {
    if (l.venue === 'coinbase') {
      return { ...l, historyStart: await probeCoinbaseHistoryStart(l.symbol) };
    }
    const { start, end } = await resolveArchiveRange(l);
    return { ...l, archiveStart: start, ...(end !== null ? { archiveEnd: end } : {}) };
  });
}

// ---------------------------------------------------------------------------------------------
// Picker helpers
// ---------------------------------------------------------------------------------------------

const DOLLAR_QUOTE = /^(USD|USDT|USDC|USDE|FDUSD|TUSD|BUSD|DAI)$/;

/**
 * Group a flat listing set into picker pairs. Dated contracts, prediction markets and symbols
 * with no recognisable quote are skipped. Use this to build a picker over the FULL catalogue;
 * `DEFAULT_PAIRS` is the curated subset that ships offline.
 */
/* Hyperliquid writes NO QUOTE AT ALL.
 *
 * Every other venue here spells the pair - BTCUSDT, BTC-USD - so the generic splitter works by
 * finding a known quote on the end. Hyperliquid quotes everything in USD and says so nowhere: its
 * core perps are bare (`BTC`, `HYPE`, `ZEC`) and its HIP-3 assets carry a dex prefix instead
 * (`xyz:TSLA`). The bare ones therefore split to nothing and were dropped from the pair list
 * entirely - 177 instruments, including the most liquid book on the venue, listed by discovery
 * and then quietly filtered out one step later. The equities survived only because a colon is
 * something to split ON.
 *
 * Venue-aware rather than a looser generic rule: teaching splitSymbol that a bare uppercase word
 * is a base would make every unparseable symbol on every venue into a pair. */
function splitListing(s: SymbolListing): { base: string; quote: string } | null {
  if (s.venue === 'hyperliquid') {
    const bare = s.symbol.includes(':') ? s.symbol.slice(s.symbol.indexOf(':') + 1) : s.symbol;
    return bare ? { base: bare, quote: 'USD' } : null;
  }
  return splitSymbol(s.symbol);
}

export function groupIntoPairs(symbols: readonly SymbolListing[]): CataloguePair[] {
  const byId = new Map<string, CataloguePair>();
  for (const s of symbols) {
    if (s.market === 'other' || s.dated) continue;
    const parts = splitListing(s);
    if (!parts || !parts.base || !parts.quote) continue;
    const quote = DOLLAR_QUOTE.test(parts.quote) ? 'USD' : parts.quote;
    const id = `${parts.base}-${quote}`;
    let pair = byId.get(id);
    if (!pair) {
      pair = { id, base: parts.base, quote, venues: [] };
      byId.set(id, pair);
    }
    pair.venues.push(s);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Quote preference within one match rank. Symbol length alone is not a tie-break a trader would
 * recognise: on the real catalogue it answered "BTC" with BTCAUD, BTCBRL, BTCDAI, BTCEUR - all
 * six characters, all ahead of BTCUSD and BTCUSDT. Someone typing a base wants the dollar book.
 */
const QUOTE_RANK: Record<string, number> = { USD: 0, USDT: 0, USDC: 1 };

function quoteRank(quote: string | undefined): number {
  if (quote === undefined) return 4; // no recognisable quote: test symbols, *SETTLED contracts
  return QUOTE_RANK[quote] ?? (DOLLAR_QUOTE.test(quote) ? 2 : 3); // other stables, then EUR/BTC/...
}

/** Substring search over a catalogue, exact symbol matches first. Drives the picker's search box. */
export function searchSymbols(
  cat: FullCatalogue,
  query: string,
  opts: { venue?: VenueId; market?: MarketKind; limit?: number; includeDated?: boolean } = {},
): SymbolListing[] {
  const q = query.trim().toUpperCase();
  const hits: SymbolListing[] = [];
  for (const s of cat.symbols) {
    if (opts.venue && s.venue !== opts.venue) continue;
    if (opts.market && s.market !== opts.market) continue;
    if (!opts.includeDated && (s.dated === true || s.market === 'other')) continue;
    if (q && !s.symbol.toUpperCase().includes(q)) continue;
    hits.push(s);
  }
  // Rank by base asset first: typing "HYPE" must surface HYPEUSD / HYPEUSDT above HYPERBNB, which
  // only matches because HYPE is literally a prefix of HYPER. Then by quote, so the dollar book
  // wins the tie. Both are precomputed so the comparator never re-splits a symbol.
  const scored = hits.map((s) => {
    const sym = s.symbol.toUpperCase();
    const parts = splitSymbol(s.symbol);
    const r = !q ? 0 : sym === q ? 0 : parts?.base.toUpperCase() === q ? 1 : sym.startsWith(q) ? 2 : 3;
    return { s, r, qr: quoteRank(parts?.quote) };
  });
  scored.sort(
    (a, b) =>
      a.r - b.r ||
      a.qr - b.qr ||
      a.s.symbol.length - b.s.symbol.length ||
      a.s.symbol.localeCompare(b.s.symbol),
  );
  return scored.slice(0, opts.limit ?? 50).map((x) => x.s);
}

// ---------------------------------------------------------------------------------------------
// Curated defaults
//
// The 12 highest-volume pairs, each mapped to every venue that carries it. Archive starts were
// read from the venues' own listings on 2026-08-19 and spot-checked with HEAD probes at `start`
// (200) and `start - 1` (404). Regenerate with `npm run catalogue -- --starts`.
//
// Missing rows are real gaps found by the generator, not oversights: BNB has no Bybit inverse
// contract, and HYPE has neither a Binance COIN-M perp nor a Binance spot listing. Bybit's USDC
// perps (BTCPERP and friends) are excluded by choice - low volume, and a third dollar quote per
// pair is noise in a picker; they are still in the full catalogue.
// ---------------------------------------------------------------------------------------------

export const DEFAULT_PAIRS: readonly CataloguePair[] = [
  {
    id: 'BTC-USD',
    base: 'BTC',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'BTCUSD', hasArchive: true, archiveStart: '2019-10-01', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'BTCUSDT', hasArchive: true, archiveStart: '2020-03-25', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'BTCUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'BTCUSD_PERP', hasArchive: true, archiveStart: '2020-08-11', sizeUnit: 'usd100' },
      { venue: 'binance', market: 'linear', symbol: 'BTCUSDT', hasArchive: true, archiveStart: '2019-09-08', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'BTCUSDT', hasArchive: true, archiveStart: '2017-08-17', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'BTC-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2014-12-01' },
    ],
  },
  {
    id: 'ETH-USD',
    base: 'ETH',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'ETHUSD', hasArchive: true, archiveStart: '2019-10-01', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'ETHUSDT', hasArchive: true, archiveStart: '2020-10-21', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'ETHUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'ETHUSD_PERP', hasArchive: true, archiveStart: '2020-08-18', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'ETHUSDT', hasArchive: true, archiveStart: '2019-11-27', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'ETHUSDT', hasArchive: true, archiveStart: '2017-08-17', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'ETH-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2016-05-18' },
    ],
  },
  {
    id: 'SOL-USD',
    base: 'SOL',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'SOLUSD', hasArchive: true, archiveStart: '2022-03-25', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'SOLUSDT', hasArchive: true, archiveStart: '2021-06-29', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'SOLUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'SOLUSD_PERP', hasArchive: true, archiveStart: '2021-09-02', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'SOLUSDT', hasArchive: true, archiveStart: '2020-09-14', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'SOLUSDT', hasArchive: true, archiveStart: '2020-08-11', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'SOL-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2021-06-17' },
    ],
  },
  {
    id: 'XRP-USD',
    base: 'XRP',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'XRPUSD', hasArchive: true, archiveStart: '2019-10-01', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'XRPUSDT', hasArchive: true, archiveStart: '2021-05-13', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'XRPUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'XRPUSD_PERP', hasArchive: true, archiveStart: '2020-09-09', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'XRPUSDT', hasArchive: true, archiveStart: '2020-01-06', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'XRPUSDT', hasArchive: true, archiveStart: '2018-05-04', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'XRP-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2019-02-26' },
    ],
  },
  {
    id: 'DOGE-USD',
    base: 'DOGE',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'DOGEUSD', hasArchive: true, archiveStart: '2025-03-05', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'DOGEUSDT', hasArchive: true, archiveStart: '2021-06-02', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'DOGEUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'DOGEUSD_PERP', hasArchive: true, archiveStart: '2021-02-02', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'DOGEUSDT', hasArchive: true, archiveStart: '2020-07-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'DOGEUSDT', hasArchive: true, archiveStart: '2019-07-05', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'DOGE-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2021-06-03' },
    ],
  },
  {
    id: 'BNB-USD',
    base: 'BNB',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'linear', symbol: 'BNBUSDT', hasArchive: true, archiveStart: '2021-06-29', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'BNBUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'BNBUSD_PERP', hasArchive: true, archiveStart: '2020-08-21', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'BNBUSDT', hasArchive: true, archiveStart: '2020-02-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'BNBUSDT', hasArchive: true, archiveStart: '2017-11-06', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'BNB-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2025-10-22' },
    ],
  },
  {
    id: 'ADA-USD',
    base: 'ADA',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'ADAUSD', hasArchive: true, archiveStart: '2022-03-25', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'ADAUSDT', hasArchive: true, archiveStart: '2021-03-18', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'ADAUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'ADAUSD_PERP', hasArchive: true, archiveStart: '2020-08-26', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'ADAUSDT', hasArchive: true, archiveStart: '2020-01-31', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'ADAUSDT', hasArchive: true, archiveStart: '2018-04-17', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'ADA-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2021-03-18' },
    ],
  },
  {
    id: 'SUI-USD',
    base: 'SUI',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'SUIUSD', hasArchive: true, archiveStart: '2025-03-06', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'SUIUSDT', hasArchive: true, archiveStart: '2023-05-03', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'SUIUSDT', hasArchive: true, archiveStart: '2023-05-03', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'SUIUSD_PERP', hasArchive: true, archiveStart: '2024-09-18', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'SUIUSDT', hasArchive: true, archiveStart: '2023-05-03', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'SUIUSDT', hasArchive: true, archiveStart: '2023-05-03', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'SUI-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2023-05-18' },
    ],
  },
  {
    id: 'LINK-USD',
    base: 'LINK',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'LINKUSD', hasArchive: true, archiveStart: '2025-03-05', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'LINKUSDT', hasArchive: true, archiveStart: '2020-10-21', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'LINKUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'LINKUSD_PERP', hasArchive: true, archiveStart: '2020-08-19', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'LINKUSDT', hasArchive: true, archiveStart: '2020-01-17', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'LINKUSDT', hasArchive: true, archiveStart: '2019-01-16', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'LINK-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2019-06-27' },
    ],
  },
  {
    id: 'AVAX-USD',
    base: 'AVAX',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'AVAXUSD', hasArchive: true, archiveStart: '2025-03-05', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'AVAXUSDT', hasArchive: true, archiveStart: '2021-09-15', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'AVAXUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'AVAXUSD_PERP', hasArchive: true, archiveStart: '2021-11-24', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'AVAXUSDT', hasArchive: true, archiveStart: '2020-09-23', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'AVAXUSDT', hasArchive: true, archiveStart: '2020-09-22', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'AVAX-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2021-09-30' },
    ],
  },
  {
    id: 'LTC-USD',
    base: 'LTC',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'LTCUSD', hasArchive: true, archiveStart: '2022-03-31', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'LTCUSDT', hasArchive: true, archiveStart: '2020-10-21', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'LTCUSDT', hasArchive: true, archiveStart: '2022-11-10', sizeUnit: 'base' },
      { venue: 'binance', market: 'inverse', symbol: 'LTCUSD_PERP', hasArchive: true, archiveStart: '2020-09-08', sizeUnit: 'usd10' },
      { venue: 'binance', market: 'linear', symbol: 'LTCUSDT', hasArchive: true, archiveStart: '2020-01-09', sizeUnit: 'base' },
      { venue: 'binance', market: 'spot', symbol: 'LTCUSDT', hasArchive: true, archiveStart: '2017-12-13', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'LTC-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2016-08-17' },
    ],
  },
  {
    id: 'HYPE-USD',
    base: 'HYPE',
    quote: 'USD',
    venues: [
      { venue: 'bybit', market: 'inverse', symbol: 'HYPEUSD', hasArchive: true, archiveStart: '2026-07-07', sizeUnit: 'usd1' },
      { venue: 'bybit', market: 'linear', symbol: 'HYPEUSDT', hasArchive: true, archiveStart: '2024-12-05', sizeUnit: 'base' },
      { venue: 'bybit', market: 'spot', symbol: 'HYPEUSDT', hasArchive: true, archiveStart: '2025-07-11', sizeUnit: 'base' },
      { venue: 'binance', market: 'linear', symbol: 'HYPEUSDT', hasArchive: true, archiveStart: '2025-05-30', sizeUnit: 'base' },
      { venue: 'coinbase', market: 'spot', symbol: 'HYPE-USD', hasArchive: false, archiveStart: null, sizeUnit: 'base', historyStart: '2026-02-05' },
    ],
  },
];

/** The curated pair for `id` (e.g. 'BTC-USD'), or undefined. */
export const findDefaultPair = (id: string): CataloguePair | undefined =>
  DEFAULT_PAIRS.find((p) => p.id === id);

/** Bases in the curated list, ordered by 2026 perpetual volume. */
export const CURATED_BASES = [
  'BTC',
  'ETH',
  'SOL',
  'XRP',
  'DOGE',
  'BNB',
  'ADA',
  'SUI',
  'LINK',
  'AVAX',
  'LTC',
  'HYPE',
] as const;

/**
 * Candidate venue rows for one curated base, before archive dates are known. Every venue is
 * offered for every base and the generator drops whatever does not resolve, so a listing that
 * appears (or disappears) upstream shows up as a diff in DEFAULT_PAIRS rather than as a
 * hand-maintained exception list. Regenerate with `npm run catalogue -- --starts`.
 */
export function curatedCandidates(base: string): SymbolListing[] {
  const rows: Array<[VenueId, MarketKind, string, SizeUnit]> = [
    ['bybit', 'inverse', `${base}USD`, 'usd1'],
    ['bybit', 'linear', `${base}USDT`, 'base'],
    ['bybit', 'spot', `${base}USDT`, 'base'],
    ['binance', 'inverse', `${base}USD_PERP`, base === 'BTC' ? 'usd100' : 'usd10'],
    ['binance', 'linear', `${base}USDT`, 'base'],
    ['binance', 'spot', `${base}USDT`, 'base'],
    ['coinbase', 'spot', `${base}-USD`, 'base'],
  ];
  return rows.map(([venue, market, symbol, sizeUnit]) => ({
    venue,
    market,
    symbol,
    hasArchive: venue !== 'coinbase',
    archiveStart: null,
    sizeUnit,
  }));
}
