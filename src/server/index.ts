/**
 * Local preview server.
 *
 *   npm run serve            -> http://localhost:8080
 *
 * Serves the footprint viewer plus the JSON API over whatever the backfills have written.
 * The API never recomputes from raw trades: it slices day files, rolls the base grid up to the
 * requested (timeframe, tick), and returns only the window asked for. That is the same shape the
 * VPS will run, so the client only ever receives what it can actually draw.
 */
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { rollup, canRollup, applyCvd } from '../aggregate/rollup.js';
import { buildBars, suggestParam, type BarType } from '../aggregate/bartypes.js';
import { buildFromPrints, tapeCapable } from '../aggregate/tapebars.js';
import { subscribe, subscribeTape, liveStatus } from '../live/bybitLive.js';
import { tapeFeedFor, TAPE_FEED_VENUES, tapeFeedStatus } from '../live/feeds.js';
import { startRecorder, foldTodaySync } from '../live/recorder.js';
import { integrityStatus } from '../live/integrity.js';
import { recorderLockStatus, recorderLockFile, rivalRecorder } from '../live/recorderLock.js';
import { instrumentTick, warmInstrumentTicks } from '../venues/instrumentTick.js';
import { journalDir } from '../live/tapeJournal.js';
import { parseTapeCsv } from '../ingest/importTape.js';
import { symbolFromPath } from '../util/symbolPath.js';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { subscribeBybitBook, bybitBookStatus } from '../live/bybitBook.js';
import { subscribeHlBook, hlBookStatus } from '../live/hlBook.js';
import { subscribeAggBook } from '../live/aggBook.js';
import { subscribeCoinbaseFullBook } from '../live/coinbaseBook.js';
import { subscribeHlTape } from '../live/hlTape.js';
import { subscribeRekt, rektRecent, rektHistory, rektStatus, recordRekt, subscribeFlow, flowRecent } from '../live/bybitLiq.js';
import { startHlLiq, subscribeHlLiq, hlLiqRecent, hlLiqHistory, hlLiqStatus } from '../live/hlLiq.js';
import { installHlBudget, hlBudgetStats } from '../live/hlBudget.js';
import { hlCtxFor } from '../live/hlCtx.js';
import { subscribeDepth, depthStatus } from '../live/depthHeat.js';
import { readDepthGrid, depthDays, depthJournalStatus } from '../live/depthJournal.js';
import { backfillRange, VENUES } from '../backfill/run.js';
import { bigTradesForDay, hasBigTradeCache, CACHE_FLOOR_USD } from './bigtrades.js';
import { handleFeedback } from './feedback.js';
import { tickers } from './tickers.js';
import { sparks } from './sparks.js';
import { assetLogo, logosFor, cleanBase, warmAssetLogos } from './logos.js';
import { startLiqmap, liqmapCoins, liqmapTotals, liqmapFor, liqmapStatus, stopCoins, stopsFor } from '../liqmap/worker.js';
import { fetchMarks, fetchTpSl } from '../liqmap/hl.js';
import { fetchAccount, fetchFills, type AccountView, fetchCandles, fetchOpenOrders, fetchTwaps,
  fetchBalances, fetchTransfers, fetchOrderHistory, fetchFunding } from '../liqmap/hl.js';

/* wallet-inspector reads, cached briefly per address */
const hlAccountCache = new Map<string, { at: number; view: AccountView }>();
/* One refresh per address at a time: a page polling every fifteen seconds must not stack a
   second queued read under the first when the budget window is full. */
const hlAccountInflight = new Map<string, Promise<void>>();
const hlPortfolioCache = new Map<string, { at: number; view: unknown }>();
const hlFillsCache = new Map<string, { at: number; fills: unknown }>();
import { readDay, archivedDays, archivedCoins } from '../liqmap/archive.js';
import { cvdSeedBefore, warmCvdIndex } from '../store/cvdIndex.js';
import {
  streamFramesDay, framesDayPath, FRAMES_RETENTION_DAYS, TAPE_RETENTION_DAYS,
} from '../store/frames.js';
import { diskState } from '../live/diskGuard.js';
import { scheduleCatchUp } from '../backfill/catchup.js';
import { scheduleGapFill } from '../live/gapFill.js';
import { scheduleOiCatchUp } from '../backfill/oiCatchUp.js';
import { startBybitOiLive, bybitOiLiveLatest } from '../live/bybitOiLive.js';
import { startHlOiRecorder, hlOiLatest } from '../live/hlOiRecorder.js';
import { loadCatalogue, groupIntoPairs, type SymbolListing } from '../venues/catalogue.js';
import { loadManifest } from '../store/warehouse.js';
import { dateRange } from '../venues/types.js';
import { subscribeBook, coinFromSymbol, fetchHlCandles, hlIntervalFor, fetchHlPortfolio } from '../venues/hyperliquid.js';

/* The news feed. Its own directory because it is its own product surface: a registry of wires, a
   tagger that turns a headline into instruments, a poller with per-source health, and a store
   that dedupes and archives. See src/news/poller.ts for why X is read through one queue. */
import { startNews, subscribeNews, newsHealth, newsStatus, newsSourceList as newsSources } from '../news/poller.js';
import { step, watchBootLag } from './bootLag.js';
import { geoFor } from './geo.js';
import { recent as newsRecent, history as newsHistory, archiveDays } from '../news/store.js';
import { quotes as newsQuotes } from '../news/quotes.js';
import { mark as newsMark } from '../news/marks.js';
import { logo as newsLogo, logoSyms } from '../news/logos.js';
import type { NewsCategory } from '../news/types.js';
import { startSquawk, subscribeSquawk, recentSquawk, audioFor, squawkStatus, setArmed, squawkSettings, updateSquawkSettings, testSpeak } from '../news/squawk.js';
import { piperFile } from '../news/piper.js';

/* One id per process: see /api/version. Every deploy restarts the service, so a change in
   this value is the signal that the build underneath a long-lived tab has moved on. */
const BOOT_ID = randomUUID();

/* The build stamp deploy.sh writes next to the tree: "<short-hash> <iso-time>". A dev checkout
   has no build.txt and honestly says so.

   Read ON DEMAND, cached by the file's mtime - not once at boot, which is what this was. That was
   true while every deploy restarted the service ("writing it is what the restart is FOR"), and it
   is what made every deploy have to. A deploy that only changes web/ leaves nothing in this
   process stale: the static handler reads each file off disk per request, so the only thing a
   restart bought was this seven-character string - at the price of dropping every open stream on
   the site, the news feed's SSE and every live room with it. Reading the stamp when it is asked
   for is what lets that deploy skip the restart: the HTML starts stamping the new build onto its
   assets immediately, and one ordinary refresh moves the page over.

   Cached rather than re-read, because this is on the path of every HTML response; keyed on mtime
   and size so the deploy's write is picked up on the next request after it lands. */
let buildStamp: { key: string; hash: string; at: string | null } = { key: 'unread', hash: 'dev', at: null };
function build() {
  let key = '';
  try {
    const st = statSync('build.txt');
    key = `${st.mtimeMs}:${st.size}`;
  } catch { /* dev tree: no file, and the empty key is as stable as the file's absence */ }
  if (key !== buildStamp.key) {
    buildStamp = { key, hash: 'dev', at: null };
    try {
      const [hash, at] = readFileSync('build.txt', 'utf8').trim().split(/\s+/);
      if (hash) buildStamp = { key, hash, at: at ?? null };
    } catch { /* dev tree */ }
  }
  return buildStamp;
}
import type { FootprintBar, Trade } from '../types.js';
/* The browser's module, imported rather than re-implemented: the session table decides where a
   trading day starts and two copies of that rule would drift. Resolved by tsconfig's allowJs;
   checkJs is off, so web/ is not typechecked from here. See web/lib/session-time.js. */
import { sessionStartOf } from '../../web/lib/session-time.js';

/* The box sets NODE_ENV=production in its unit file; a development machine does not. The only
   thing this decides is who gets the venue's per-IP weight budget - see hlBudget.ts. */
const PROD = process.env.NODE_ENV === 'production';

const PORT = Number(process.env.PORT ?? 8080);
const BARS_ROOT = join('data', 'bars');
const OI_ROOT = join('data', 'oi');
const WEB = 'web';

interface Dataset {
  venue: string;
  symbol: string;
  tick: number;
  tfMs: number;
  dir: string;
  dates: string[];
}

/** Directory names look like `t10_15m` / `t1_1m`. */
function parseDatasetDir(name: string): { tick: number; tfMs: number } | null {
  const m = /^t([0-9.]+)_(\d+)([mh])$/.exec(name);
  if (!m) return null;
  const tick = Number(m[1]);
  const n = Number(m[2]);
  const tfMs = m[3] === 'h' ? n * 3_600_000 : n * 60_000;
  return Number.isFinite(tick) && Number.isFinite(tfMs) ? { tick, tfMs } : null;
}

const listDates = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.ndjson'))
    .map((f) => f.slice(0, -7))
    .sort();

let cache: { at: number; sets: Dataset[] } = { at: 0, sets: [] };

function scanDatasets(): Dataset[] {
  // the backfills are writing continuously, so refresh often but not per request
  if (Date.now() - cache.at < 4000) return cache.sets;
  const out: Dataset[] = [];
  if (existsSync(BARS_ROOT)) {
    for (const venue of readdirSync(BARS_ROOT)) {
      const vDir = join(BARS_ROOT, venue);
      if (!statSync(vDir).isDirectory()) continue;
      for (const dirName of readdirSync(vDir)) {
        const sDir = join(vDir, dirName);
        if (!statSync(sDir).isDirectory()) continue;
        const symbol = symbolFromPath(dirName);
        for (const dsName of readdirSync(sDir)) {
          const parsed = parseDatasetDir(dsName);
          if (!parsed) continue;
          const dir = join(sDir, dsName);
          const dates = listDates(dir);
          if (dates.length) out.push({ venue, symbol, ...parsed, dir, dates });
        }
      }
    }
  }
  cache = { at: Date.now(), sets: out };
  return out;
}

function loadDay(ds: Dataset, date: string): FootprintBar[] {
  const p = join(ds.dir, `${date}.ndjson`);
  if (!existsSync(p)) return [];
  const bars: FootprintBar[] = [];
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    if (line) bars.push(JSON.parse(line) as FootprintBar);
  }
  return bars;
}

function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const stop = new Date(`${to}T00:00:00Z`);
  while (d <= stop) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/* ------------------------------------------------------------ open interest */

interface OiPoint {
  ts: number;
  openInterest: number;
  openInterestValue: number;
  globalAccountRatio: number;
  topTraderPositionRatio: number;
  takerBuySellRatio: number;
}

/** Catalogue venue+market -> the venue id the backfill and warehouse use. */
function venueIdOf(v: { venue: string; market: string }): string {
  /* Hyperliquid is one venue with one market kind - everything on it is a USD-margined perp,
     including the equities and metals its HIP-3 dexes list - so there is nothing to disambiguate
     and the id is the venue's own name. Without this line every Hyperliquid listing resolved to
     an empty id and was filtered straight back out of the catalogue the picker reads. */
  if (v.venue === 'hyperliquid') return 'hyperliquid';
  if (v.venue === 'bybit') {
    if (v.market === 'inverse' || v.market === 'linear') return 'bybit';
    /* SPOT IS ITS OWN VENUE ID, not another market on the derivatives one. Bybit publishes it
       from a different tree with different columns and different types, and - the reason this is
       not a preference - BTCUSDT names a linear perp AND a spot pair on the same exchange. One id
       for both would have put two different instruments in one folder. */
    if (v.market === 'spot') return 'bybit-spot';
    return '';
  }
  if (v.venue === 'binance') {
    if (v.market === 'spot') return 'binance-spot';
    if (v.market === 'linear') return 'binance-um';
    if (v.market === 'inverse') return 'binance-cm';
  }
  /* Coinbase publishes no bulk archive, so it has no backfill - but it does have a live tape and
     a REST history walk, and a venue with nothing to fetch is still a venue worth listing. */
  if (v.venue === 'coinbase') return 'coinbase';
  return '';
}

/* The venues with a live socket AND a trade journal behind it. Both properties travel together:
   the journal is written by the live layer, so a venue that has one has the other. Everything
   that used to test `venue === 'bybit'` on the live path tests this instead - the test was never
   about Bybit, it was about whether anything is recording. */
const LIVE_VENUES = new Set(['bybit', ...TAPE_FEED_VENUES]);

/** The live module for a venue, or null when nothing records it. */
function liveFor(venue: string) {
  if (venue === 'bybit') return { subscribe, subscribeTape };
  const feed = tapeFeedFor(venue);
  return feed ? { subscribe: feed.subscribe, subscribeTape: feed.subscribeTape } : null;
}

/** Symbols this install stores bars for on one venue. */
function storedSymbols(venue: string): string[] {
  const dir = join('data', 'bars', venue);
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir)
      .filter((s) => statSync(join(dir, s)).isDirectory())
      .map(symbolFromPath);
  } catch {
    return [];
  }
}

/** Contract family, derived from the venue id rather than guessed from the symbol suffix. */
function marketOf(venue: string, symbol: string): string {
  if (venue === 'binance-spot' || venue === 'bybit-spot' || venue === 'coinbase') return 'spot';
  if (venue === 'binance-um') return 'linear perp';
  if (venue === 'binance-cm') return 'inverse perp';
  if (venue === 'bybit') return symbol.endsWith('USDT') ? 'linear perp' : 'inverse perp';
  return '';
}

function oiDir(venue: string, market: string, symbol: string): string {
  return join(OI_ROOT, venue, market, symbol);
}

function listOiSets(): Array<{ venue: string; market: string; symbol: string; first: string; last: string; days: number }> {
  const out: Array<{ venue: string; market: string; symbol: string; first: string; last: string; days: number }> = [];
  if (!existsSync(OI_ROOT)) return out;
  /* Every venue, not just Binance. The pane used to show Binance open interest under a Bybit
     chart - correctly labelled, but still a different exchange's book, and it never matched what
     the owner saw in his own terminal. */
  for (const venue of readdirSync(OI_ROOT)) {
    const vDir = join(OI_ROOT, venue);
    if (!statSync(vDir).isDirectory()) continue;
    for (const market of readdirSync(vDir)) {
      const mDir = join(vDir, market);
      if (!statSync(mDir).isDirectory()) continue;
      for (const symbol of readdirSync(mDir)) {
        const dir = join(mDir, symbol);
        if (!statSync(dir).isDirectory()) continue;
        const dates = listDates(dir);
        if (dates.length) {
          out.push({ venue, market, symbol, first: dates[0]!, last: dates[dates.length - 1]!, days: dates.length });
        }
      }
    }
  }
  return out;
}

function oiBars(venue: string, market: string, symbol: string, from: string, to: string, tfMs: number) {
  const dir = oiDir(venue, market, symbol);
  if (!existsSync(dir)) return [];
  const buckets = new Map<number, { open: number; high: number; low: number; close: number; lsr: number; n: number }>();
  for (const date of datesBetween(from, to)) {
    const p = join(dir, `${date}.ndjson`);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      if (!line) continue;
      const r = JSON.parse(line) as OiPoint;
      const k = Math.floor(r.ts / tfMs) * tfMs;
      const b = buckets.get(k);
      const v = r.openInterest;
      if (!b) {
        buckets.set(k, { open: v, high: v, low: v, close: v, lsr: r.globalAccountRatio, n: 1 });
      } else {
        if (v > b.high) b.high = v;
        if (v < b.low) b.low = v;
        b.close = v;
        b.lsr += r.globalAccountRatio;
        b.n++;
      }
    }
  }
  /* OPEN INTEREST IS A LEVEL, NOT A TRADE SERIES, and that decides where a bar opens.
   *
   * Bucketed naively - open = the first sample INSIDE the bucket - every bar on a timeframe at or
   * below the publish interval collapses to a point. Bybit publishes once every five minutes, so
   * at 5m each bucket holds exactly one reading and open === high === low === close on 100% of
   * bars. The pane then draws every one of them through the `flat` branch: a 2px dash in neutral
   * ink, never the up/down pair. That is the "weird dash line" - the candles were switched on the
   * whole time and had nothing to open from.
   *
   * A level series opens where it last was. The bar's open is the PREVIOUS bucket's close, which
   * is what the reference draws and what makes close-vs-open mean something: closing above the
   * previous reading is open interest rising (positions opened), below it is falling (positions
   * closed). Across a gap the carry is still correct - an unsampled stretch is "no new figure",
   * not a reset.
   *
   * High and low must be widened to include that open, or a bucket whose samples all sit under the
   * previous close would draw a body hanging outside its own range. */
  const ordered = [...buckets.entries()].sort((a, b) => a[0] - b[0]);
  let prevClose: number | null = null;
  return ordered.map(([ts, b]) => {
    /* The first bar in the range has no reading before it, so it opens at its own first sample and
       is legitimately flat. One neutral bar at the left edge is honest; inventing an open for it
       would draw a move that was never sampled. */
    const open = prevClose ?? b.open;
    prevClose = b.close;
    return {
      ts,
      open,
      high: Math.max(b.high, open),
      low: Math.min(b.low, open),
      close: b.close,
      longShortRatio: b.lsr / b.n,
    };
  });
}

/* ---------------------------------------------------------------- routing */

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  /* Served with the right type or the browser silently refuses the face and falls back to a
     system font, which looks like "the theme did not apply" rather than "the font 404'd". */
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/* Seconds bars are folded from journal CSVs on request; the fold is pure in the file's content,
 * so it is cached per (symbol, day, timeframe, tick, mtime). Today's entry naturally invalidates
 * itself every journal flush; the bound keeps a browsing session from pinning old days. */
const secondsFoldCache = new Map<string, FootprintBar[]>();

/* /api/hl/candles: one short-lived snapshot per coin+interval serves every open map. */
const candleCache = new Map<string, { at: number; rows: unknown[] }>();
/* Which keys already have a background refresh running, so a burst of viewers on one coin
   costs the venue one request rather than one each. */
const candleInflight = new Set<string>();
const ordersCache = new Map<string, { at: number; rows: unknown[] }>();
/* One marks read serves every wallet on screen; one TP/SL read serves one wallet's whole table. */
let marksCache: { at: number; marks: Record<string, number> } | null = null;
const tpslCache = new Map<string, { at: number; rows: unknown[] }>();
const twapsCache = new Map<string, { at: number; rows: unknown[] }>();
/* One cache per room rather than one shared one: the rooms have genuinely different lifetimes -
   a balance moves when money moves, an order book of one account moves every few seconds - and a
   single TTL would either hammer the venue for the slow rooms or serve stale numbers for the fast
   one. */
const balancesCache = new Map<string, { at: number; rows: unknown[] }>();
const transfersCache = new Map<string, { at: number; rows: unknown[] }>();
/* Funding is written once an hour per position by the venue, so this is the longest-lived of the
   wallet rooms and the cheapest to serve twice. */
const fundingCache = new Map<string, { at: number; rows: unknown[] }>();
const orderHistCache = new Map<string, { at: number; rows: unknown[] }>();
/* One refresh per (room, address) at a time, and STALE SERVES INSTANTLY: every room read here
   queues in the same weight-budget accountant as the sweep, and a page that opened onto a tab
   that waited tens of seconds for numbers it already had was the wrong trade. A hit past its
   TTL now answers at once from the cache while one refresh runs behind; the next poll of the
   room picks the fresh rows up. */
const roomInflight = new Map<string, Promise<void>>();

/* WALLET CACHES SURVIVE A RESTART.
 *
 * Every cache above is memory, and memory dies with the process - which is exactly when the
 * wallet is at its coldest: a deploy restarts the server, and the first wallet opened afterwards
 * waits the FULL venue round trip on every room at once (orders and order history are minute-
 * scale reads when the venue is busy), so the page looked broken for half a minute after every
 * restart. The caches are mirrored to one JSON file on a trailing timer and read back at boot.
 * Entries older than a day are dropped on load and the per-room caps keep the file small; a
 * mirror that cannot be written must never take a route down with it. */
const HL_CACHE_FILE = join('data', 'hl-wallet-cache.json');
let hlCacheDirty = false;
let hlCacheTimer: ReturnType<typeof setTimeout> | null = null;
function saveSoon(): void {
  hlCacheDirty = true;
  if (hlCacheTimer) return;
  hlCacheTimer = setTimeout(() => {
    hlCacheTimer = null;
    if (!hlCacheDirty) return;
    hlCacheDirty = false;
    try {
      const prune = (m: Map<string, { at: number }>, cap: number) => {
        if (m.size <= cap) return;
        const rows = [...m.entries()].sort((a, b) => b[1].at - a[1].at).slice(0, cap);
        m.clear();
        for (const [k, v] of rows) m.set(k, v);
      };
      prune(hlAccountCache, 120);
      for (const m of [ordersCache, twapsCache, tpslCache, balancesCache, transfersCache, fundingCache, orderHistCache, hlFillsCache]) prune(m as Map<string, { at: number }>, 80);
      const rec = {
        at: Date.now(),
        accounts: Object.fromEntries(hlAccountCache),
        marks: marksCache,
        rooms: {
          orders: Object.fromEntries(ordersCache), twaps: Object.fromEntries(twapsCache),
          tpsl: Object.fromEntries(tpslCache), balances: Object.fromEntries(balancesCache),
          transfers: Object.fromEntries(transfersCache), funding: Object.fromEntries(fundingCache),
          orderhistory: Object.fromEntries(orderHistCache), fills: Object.fromEntries(hlFillsCache),
        },
      };
      const tmp = HL_CACHE_FILE + '.tmp';
      writeFileSync(tmp, JSON.stringify(rec));
      renameSync(tmp, HL_CACHE_FILE);
    } catch { /* the mirror is an optimisation, not a dependency */ }
  }, 5_000);
}
try {
  const rec = JSON.parse(readFileSync(HL_CACHE_FILE, 'utf8'));
  if (rec && typeof rec === 'object') {
    const DAY = 24 * 3600_000;
    const load = (m: Map<string, { at: number }>, rows: unknown, maxAge = DAY) => {
      if (!(rows && typeof rows === 'object')) return;
      for (const [k, v] of Object.entries(rows as Record<string, { at?: number }>)) {
        if (v && typeof v.at === 'number' && Date.now() - v.at < maxAge) m.set(k, v as { at: number });
      }
    };
    load(hlAccountCache, rec.accounts);
    if (rec.marks?.at && Date.now() - rec.marks.at < 3600_000) marksCache = rec.marks;
    if (rec.rooms && typeof rec.rooms === 'object') {
      const targets: Array<[string, Map<string, { at: number }>]> = [
        ['orders', ordersCache], ['twaps', twapsCache], ['tpsl', tpslCache], ['balances', balancesCache],
        ['transfers', transfersCache], ['funding', fundingCache], ['orderhistory', orderHistCache], ['fills', hlFillsCache],
      ];
      for (const [name, target] of targets) load(target, (rec.rooms as Record<string, unknown>)[name], name === 'fills' ? 3600_000 : DAY);
    }
    console.log('  wallet cache: ' + hlAccountCache.size + ' accounts, rooms restored from disk');
  }
} catch { /* first boot, or an unreadable mirror: start cold */ }

/* What the liquidation flow watches when nobody names a set.
 *
 * The majors carry most of the notional and the high-beta alts carry most of the COUNT, and a
 * feed needs both or it is quiet for an hour and then unreadable for a minute. Names are checked
 * against the catalogue before they reach a socket, so a delisted one here costs nothing. */
const FLOW_SYMBOLS = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT', 'BNBUSDT', 'ADAUSDT', 'LINKUSDT',
  'AVAXUSDT', 'LTCUSDT', 'SUIUSDT', 'TONUSDT', 'TRXUSDT', 'DOTUSDT', 'NEARUSDT', 'APTUSDT',
  'ARBUSDT', 'OPUSDT', 'INJUSDT', 'SEIUSDT', 'TIAUSDT', 'PEPEUSDT', 'WIFUSDT', 'BONKUSDT',
  'FARTCOINUSDT', 'PUMPUSDT', 'ZECUSDT', 'HYPEUSDT', 'ENAUSDT', 'AAVEUSDT', 'CRVUSDT', 'LDOUSDT',
  'BTCUSD', 'ETHUSD',
];

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const send = (code: number, body: string | Buffer, type: string) => {
    res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(body);
  };
  const json = (code: number, obj: unknown) => send(code, JSON.stringify(obj), 'application/json');

  /* Every identifier that reaches a PATH is validated once, here, at the boundary.
   *
   * Symbol, venue and market are joined into directory names in a dozen handlers. None of them
   * validated the shape, so `symbol=../../../etc/passwd` was accepted and the request only failed
   * because the resulting path happened not to exist. That is luck, not a defence, and it is the
   * kind of thing that is fine on a laptop and indefensible on a public site.
   *
   * An allow-list, not an escape: a real instrument is letters, digits, dash and underscore, so
   * anything else is not a symbol we could serve even if it were safe.
   *
   * ONE COLON is allowed, in the middle, because Hyperliquid's HIP-3 dexes namespace their assets
   * that way - `xyz:TSLA`, `mkts:USTECH` - and that is the venue's own spelling for the equities
   * and indices. It stays an allow-list: a colon cannot climb a directory, cannot start or end the
   * name, and cannot appear twice, so nothing about the path-safety argument changes. */
  const SAFE_ID = /^[A-Za-z0-9_-]{1,32}(:[A-Za-z0-9_-]{1,32})?$/;
  const unsafe = (...ids: (string | null | undefined)[]) =>
    ids.some((v) => v != null && v !== '' && !SAFE_ID.test(v));

  if (url.pathname.startsWith('/api/')
    && unsafe(url.searchParams.get('symbol'), url.searchParams.get('venue'),
      url.searchParams.get('market'), url.searchParams.get('venueId'),
      url.searchParams.get('coin'))) {
    return void json(400, { error: 'symbol, venue, market and coin must be letters, digits, dash or underscore' });
  }

  try {
    /* The boot beacon: the shell polls it and offers a reload when it changes, which ends the
       "why do I still see the old thing" class of confusion for a tab open all day. A random id
       rather than a version string - the box runs from a tar, not a git checkout, so a commit
       hash is not available here, and a restart is the event that matters anyway. */
    if (url.pathname === '/api/version') {
      /* MEMORY TRAVELS WITH THE VERSION, because on this box it is the thing that goes wrong.
       *
       * 956MB of RAM, shared with another site, and this service was measured wanting about 890 -
       * 554 resident against a 560 ceiling with 338 pushed out to swap, 22,117 major faults and a
       * boot that blocked the event loop for fifty-two seconds paging itself back in. Guessing at
       * that from outside took two deploys. The split between heap and everything else is what
       * says whether the answer is a data structure or the box, and it costs a microsecond. */
      const m = process.memoryUsage();
      const mb = (n: number): number => Math.round(n / 1048576);
      return void json(200, {
        boot: BOOT_ID,
        build: build().hash,
        builtAt: build().at,
        upSec: Math.round(process.uptime()),
        mem: {
          rss: mb(m.rss), heap: mb(m.heapUsed), heapTotal: mb(m.heapTotal),
          external: mb(m.external), buffers: mb(m.arrayBuffers),
        },
      });
    }

    /* ------------------------------------------------------------------ THE TRADE GATE
     *
     * Two endpoints, and between them they are the only thing this server does about trading.
     * Orders themselves never come through here: the panel signs them in the browser with a
     * trade-only agent key and posts them straight to Hyperliquid, which is what keeps this box
     * out of the custody question entirely. What it DOES do is answer where the request is from.
     *
     *   GET  /api/trade/geo      the verdict, for the panel to render honestly.
     *   POST /api/trade/session  the same verdict as a gate: 200 to go on, 451 to stop. The panel
     *                            must clear this before it will approve an agent or send an order.
     *
     * They are deliberately the same computation behind two shapes rather than two checks that
     * could drift. The POST is the one the client treats as authoritative; the GET exists so the
     * panel can say WHY it is disabled instead of just being dead. */
    if (url.pathname === '/api/trade/geo') {
      return void (async () => {
        const v = await geoFor(req);
        res.setHeader('cache-control', 'no-store');
        json(200, v);
      })();
    }

    if (url.pathname === '/api/trade/session') {
      if (req.method !== 'POST') return void json(405, { error: 'POST only' });
      return void (async () => {
        const v = await geoFor(req);
        res.setHeader('cache-control', 'no-store');
        /* 451 Unavailable For Legal Reasons, which is the honest status code for this and the one
           the client checks for by number. */
        json(v.allowed ? 200 : 451, v);
      })();
    }

    /* The wallet inspector: one Hyperliquid account in full. Ten-second cache per address keeps
       repeated clicks cheap and the public API polite; the address is validated to the one shape
       it can have before anything leaves this process. */
    if (url.pathname === '/api/hl/account') {
      const address = (url.searchParams.get('address') ?? '').toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(address)) {
        return void json(400, { error: 'address must be 0x + 40 hex characters' });
      }
      const hit = hlAccountCache.get(address);
      /* STALE WHILE THE VENUE IS BUSY. The read is weight-metered like everything else on this
         box, and in a saturated minute a queued clearinghouse read is tens of seconds - long
         enough that a page opened onto a skeleton and stayed there. Last-known numbers now come
         back at once (flagged stale, so the footer can say their age) and the refresh runs on
         behind; the NEXT poll picks the fresh view up. A wallet with no last-known view - a
         first-ever open - still waits, once. */
      if (hit) {
        if (Date.now() - hit.at >= 10_000 && !hlAccountInflight.has(address)) {
          const job = fetchAccount(address, String(process.env.LIQMAP_DEXES ?? 'xyz').split(',').filter(Boolean), [], true)
            .then((view) => {
              if (view) hlAccountCache.set(address, { at: Date.now(), view }); saveSoon();
            })
            .catch(() => {})
            .finally(() => hlAccountInflight.delete(address));
          hlAccountInflight.set(address, job);
        }
        return void json(200, Date.now() - hit.at < 10_000 ? hit.view : { ...hit.view, stale: true });
      }
      return void (async () => {
        try {
          const view = await fetchAccount(address, String(process.env.LIQMAP_DEXES ?? 'xyz').split(',').filter(Boolean));
          /* 200 WITH AN ERROR IN IT, not a 502: this is polled every fifteen seconds by a page
             that stays open, and the venue refuses for three seconds at a time under its own rate
             limit. A 502 puts a red line in the browser console on every one of those, in a
             console the probes here are gated on - and every caller already reads `.error`, so
             what the page does with it does not change. */
          if (!view) return json(200, { error: 'Hyperliquid did not answer', unavailable: true });
          hlAccountCache.set(address, { at: Date.now(), view }); saveSoon();
          /* the cache is per-click, not a registry: keep it from growing unbounded */
          if (hlAccountCache.size > 500) {
            const oldest = [...hlAccountCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
            if (oldest) hlAccountCache.delete(oldest[0]);
          }
          return json(200, view);
        } catch (e) {
          return json(502, { error: String((e as Error).message ?? e) });
        }
      })();
    }

    /* THE ACCOUNT'S CURVE. Hyperliquid keeps it, so the wallet page does not have to rebuild
       equity or PnL by replaying fills - and cannot, honestly, because an open position's
       mark-to-market move is in the venue's series and is not in a closed-fill sum.

       Cached longer than the account view: the buckets are aggregated server-side and the shortest
       of them is a day, so a thirty-second cache is fresher than the data can actually be. Same
       200-with-an-error contract as /api/hl/account - this is polled by a page that stays open,
       and a 502 per refusal fills a console the probes here are gated on. */
    if (url.pathname === '/api/hl/portfolio') {
      const address = (url.searchParams.get('address') ?? '').toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(address)) {
        return void json(400, { error: 'address must be 0x + 40 hex characters' });
      }
      const hit = hlPortfolioCache.get(address);
      if (hit && Date.now() - hit.at < 30_000) return void json(200, hit.view);
      return void (async () => {
        try {
          const periods = await fetchHlPortfolio(address);
          if (!periods) return json(200, { error: 'Hyperliquid did not answer', unavailable: true });
          const view = { address, periods };
          hlPortfolioCache.set(address, { at: Date.now(), view });
          if (hlPortfolioCache.size > 500) {
            const oldest = [...hlPortfolioCache.entries()].sort((a2, b2) => a2[1].at - b2[1].at)[0];
            if (oldest) hlPortfolioCache.delete(oldest[0]);
          }
          return json(200, view);
        } catch (e) {
          return json(200, { error: String((e as Error).message ?? e), unavailable: true });
        }
      })();
    }

    /* The inspector's second room: the account's most recent fills. Same address validation,
       same short cache - a fills list two clicks deep must not hammer the public API. */
    if (url.pathname === '/api/hl/fills') {
      const address = (url.searchParams.get('address') ?? '').toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(address)) {
        return void json(400, { error: 'address must be 0x + 40 hex characters' });
      }
      const hit = hlFillsCache.get(address);
      if (hit && Date.now() - hit.at < 15_000) return void json(200, hit.fills);
      return void (async () => {
        try {
          const fills = await fetchFills(address);
          if (!fills) return json(200, { error: 'Hyperliquid did not answer', unavailable: true });
          hlFillsCache.set(address, { at: Date.now(), fills }); saveSoon();
          if (hlFillsCache.size > 500) {
            const oldest = [...hlFillsCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
            if (oldest) hlFillsCache.delete(oldest[0]);
          }
          return json(200, fills);
        } catch (e) {
          return json(502, { error: String((e as Error).message ?? e) });
        }
      })();
    }

    /* Support tickets from the in-app "Send feedback" window. Handled in its own module; it is the
       one route that takes a body. */
    /* The inspector's third tab: resting intent. Same shape as the fills route - address in,
     * short cache out - because a wallet window on refresh cadence must not be a request
     * amplifier against the venue. */
    if (url.pathname === '/api/hl/orders') {
      const address = (url.searchParams.get('address') ?? '').toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(address)) return json(400, { error: 'address required' });
      const hit = ordersCache.get(address);
      if (hit) {
        if (Date.now() - hit.at >= 12_000 && !roomInflight.has('orders:' + address)) {
          roomInflight.set('orders:' + address, fetchOpenOrders(address).then((rows) => {
            if (rows) { ordersCache.set(address, { at: Date.now(), rows }); saveSoon(); if (ordersCache.size > 300) ordersCache.delete(ordersCache.keys().next().value as string); }
          }).catch(() => {}).finally(() => roomInflight.delete('orders:' + address)));
        }
        return void json(200, hit.rows);
      }
      /* COLD ANSWERS AT ONCE. A first-ever read of a room is a minute-scale venue call - order
         history especially - and the page held its skeleton for all of it. The fetch runs here in
         the background, the route answers {pending:true} immediately, and the page re-polls: the
         room fills the moment the venue answers instead of holding the request for a minute. */
      if (!roomInflight.has('orders:' + address)) {
        roomInflight.set('orders:' + address, fetchOpenOrders(address).then((rows) => {
          if (rows) { ordersCache.set(address, { at: Date.now(), rows }); saveSoon(); saveSoon(); if (ordersCache.size > 300) ordersCache.delete(ordersCache.keys().next().value as string); }
        }).catch(() => {}).finally(() => roomInflight.delete('orders:' + address)));
      }
      return void json(200, { pending: true });
    }

    /* The fourth room: how the account builds. Running TWAPs are the live accumulation
     * signal; the cache is longer than the orders route's because a TWAP is minutes-scale. */
    if (url.pathname === '/api/hl/twaps') {
      const address = (url.searchParams.get('address') ?? '').toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(address)) return json(400, { error: 'address required' });
      const hit = twapsCache.get(address);
      if (hit) {
        if (Date.now() - hit.at >= 30_000 && !roomInflight.has('twaps:' + address)) {
          roomInflight.set('twaps:' + address, fetchTwaps(address).then((rows) => {
            if (rows) { twapsCache.set(address, { at: Date.now(), rows }); saveSoon(); if (twapsCache.size > 300) twapsCache.delete(twapsCache.keys().next().value as string); }
          }).catch(() => {}).finally(() => roomInflight.delete('twaps:' + address)));
        }
        return void json(200, hit.rows);
      }
      if (!roomInflight.has('twaps:' + address)) {
        roomInflight.set('twaps:' + address, fetchTwaps(address).then((rows) => {
          if (rows) { twapsCache.set(address, { at: Date.now(), rows }); saveSoon(); saveSoon(); if (twapsCache.size > 300) twapsCache.delete(twapsCache.keys().next().value as string); }
        }).catch(() => {}).finally(() => roomInflight.delete('twaps:' + address)));
      }
      return void json(200, { pending: true });
    }

    /* THE REST OF THE ACCOUNT, one room per question, all on the same contract as the four
     * above: an address in, a validated shape out, a short cache so a panel on a refresh cadence
     * is not a request amplifier against a public API.
     *
     * They exist because a cell in the grid should be able to BE one of these. A wallet page with
     * six tabs answers "show me everything about this account"; a cell that is only the transfers
     * answers "did money move", which is a different question and one someone wants beside a
     * chart rather than two clicks into a page. */
    if (url.pathname === '/api/hl/balances' || url.pathname === '/api/hl/transfers'
        || url.pathname === '/api/hl/orderhistory' || url.pathname === '/api/hl/funding') {
      const address = (url.searchParams.get('address') ?? '').toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(address)) return json(400, { error: 'address required' });
      const room = url.pathname === '/api/hl/balances' ? 'balances'
        : url.pathname === '/api/hl/transfers' ? 'transfers'
          : url.pathname === '/api/hl/funding' ? 'funding' : 'orderhistory';
      const cache = room === 'balances' ? balancesCache
        : room === 'transfers' ? transfersCache
          : room === 'funding' ? fundingCache : orderHistCache;
      /* Balances move when money moves, which is rarely; a transfer list even less often, and a
         funding history changes once an hour by construction. Both are cached far longer than the
         orders route, which is seconds-scale by nature. */
      const ttl = room === 'balances' ? 15_000 : 60_000;
      const hit = cache.get(address);
      const fetcher = room === 'balances' ? fetchBalances
        : room === 'transfers' ? fetchTransfers
          : room === 'funding' ? fetchFunding : fetchOrderHistory;
      if (hit) {
        if (Date.now() - hit.at >= ttl) {
          const key = room + ':' + address;
          if (!roomInflight.has(key)) {
            roomInflight.set(key, fetcher(address).then((rows) => {
              if (rows) { cache.set(address, { at: Date.now(), rows }); saveSoon(); if (cache.size > 300) cache.delete(cache.keys().next().value as string); }
            }).catch(() => {}).finally(() => roomInflight.delete(key)));
          }
          return void json(200, hit.rows);
        }
        return void json(200, hit.rows);
      }
      if (!roomInflight.has(room + ':' + address)) {
        roomInflight.set(room + ':' + address, fetcher(address).then((rows) => {
          if (rows) { cache.set(address, { at: Date.now(), rows }); saveSoon(); saveSoon(); if (cache.size > 300) cache.delete(cache.keys().next().value as string); }
        }).catch(() => {}).finally(() => roomInflight.delete(room + ':' + address)));
      }
      return void json(200, { pending: true });
    }

    /* MARK PRICES, the whole perp universe in one read.
     *
     * The wallet page had a Mark Price column that printed a dash on every row, because nothing
     * ever filled it - the account read carries entry and unrealized PnL, not the mark. One read
     * answers for every coin on every tracked wallet at once, and a ten second cache means a page
     * of positions costs the venue one request however many rows it has.
     *
     * It is also what lets the page move between account polls: the venue is polite about
     * clearinghouse reads every fifteen seconds, and marks make the PnL on screen current at five. */
    if (url.pathname === '/api/hl/marks') {
      if (marksCache && Date.now() - marksCache.at < 30_000) {
        return void json(200, { marks: marksCache.marks });
      }
      /* A REFUSAL IS NOT A SERVER ERROR HERE. Hyperliquid rate-limits this box in three second
         bursts, and a 502 on a five-second poll puts a red line in the browser's console every
         time that happens - noise that hides the failures worth reading, in a console this
         project's probes are gated on. The answer is 200 with nothing in it, and the page keeps
         the marks it already had. */
      return void fetchMarks(String(process.env.LIQMAP_DEXES ?? 'xyz').split(',').filter(Boolean))
        .then((m) => {
          const marks = Object.fromEntries(m);
          if (m.size) { marksCache = { at: Date.now(), marks }; saveSoon(); }
          json(200, m.size ? { marks } : { marks: {}, unavailable: true });
        })
        .catch(() => json(200, { marks: {}, unavailable: true }));
    }

    /* WHERE AN ACCOUNT MEANS TO GET OUT. The TP / SL column stood empty for the same reason the
     * mark did: nothing was read for it. Reduce-only trigger orders are the exits, and the nearest
     * to the mark is the one the position meets first. Cached longer than the account, because a
     * resting exit is a decision someone made minutes or days ago. */
    if (url.pathname === '/api/hl/tpsl') {
      const address = (url.searchParams.get('address') ?? '').toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(address)) return void json(400, { error: 'address required' });
      const hit = tpslCache.get(address);
      if (hit) {
        if (Date.now() - hit.at >= 20_000 && !roomInflight.has('tpsl:' + address)) {
          roomInflight.set('tpsl:' + address, fetchTpSl(address, marksCache ? new Map(Object.entries(marksCache.marks)) : undefined).then((rows) => {
            if (rows) { tpslCache.set(address, { at: Date.now(), rows }); saveSoon(); if (tpslCache.size > 300) tpslCache.delete(tpslCache.keys().next().value as string); }
          }).catch(() => {}).finally(() => roomInflight.delete('tpsl:' + address)));
        }
        return void json(200, hit.rows);
      }
      /* Same as the marks route: "the venue is busy" is an expected state of a polling read.
         A cold read answers {pending:true} at once and fills in the background - the page re-polls
         rather than holding the request for the length of a venue round trip. */
      if (!roomInflight.has('tpsl:' + address)) {
        roomInflight.set('tpsl:' + address, fetchTpSl(address, marksCache ? new Map(Object.entries(marksCache.marks)) : undefined).then((rows) => {
          if (rows) { tpslCache.set(address, { at: Date.now(), rows }); saveSoon(); if (tpslCache.size > 300) tpslCache.delete(tpslCache.keys().next().value as string); }
        }).catch(() => {}).finally(() => roomInflight.delete('tpsl:' + address)));
      }
      return void json(200, { pending: true });
    }

    /* THE TRACKED LIST, in one call.
     *
     * A board of eight wallets polled from the browser is eight requests every refresh from every
     * panel showing it. Fanned out here they share the account cache the inspector already fills,
     * so opening a wallet the board is showing costs nothing extra, and a refused read leaves that
     * one row unanswered rather than failing the board.
     *
     * Bounded at twelve. Beyond that this stops being a list someone watches and starts being a
     * crawler pointed at a public API on somebody else's budget. */
    if (url.pathname === '/api/hl/accounts') {
      const raw = (url.searchParams.get('addresses') ?? '').toLowerCase();
      const list = [...new Set(raw.split(',').map((a) => a.trim()).filter(Boolean))].slice(0, 12);
      if (!list.length) return void json(200, { accounts: [] });
      if (list.some((a) => !/^0x[0-9a-f]{40}$/.test(a))) {
        return void json(400, { error: 'every address must be 0x + 40 hex characters' });
      }
      const dexes = String(process.env.LIQMAP_DEXES ?? 'xyz').split(',').filter(Boolean);
      /* A REFUSED READ FALLS BACK ON THE LAST GOOD ONE, for three minutes.
       *
       * Hyperliquid refuses this box in bursts, and every wallet on the board asks at the same
       * moment - so one burst turned an entire board into "not answering", which is a far bigger
       * claim than "the venue was busy for three seconds". Numbers a minute old are the honest
       * answer to that, and the row says how old they are. */
      const CARRY_MS = 180_000;
      return void Promise.all(list.map(async (address) => {
        const hit = hlAccountCache.get(address);
        if (hit && Date.now() - hit.at < 10_000) return { ...hit.view, at: hit.at };
        try {
          const view = await fetchAccount(address, dexes);
          if (view) {
            hlAccountCache.set(address, { at: Date.now(), view }); saveSoon();
            return { ...view, at: Date.now() };
          }
        } catch {
          /* fall through to whatever was last known */
        }
        if (hit && Date.now() - hit.at < CARRY_MS) return { ...hit.view, at: hit.at, stale: true };
        return null;
      })).then((views) => {
        /* A wallet that did not answer is returned as ITSELF WITH NO NUMBERS rather than dropped:
           the row stays on the board, says nothing, and comes back on the next poll. A vanishing
           row reads as "I removed this", which nobody did. */
        const accounts = views.map((v, i) => v ?? { address: list[i], unread: true });
        json(200, { accounts });
      }).catch((e) => json(502, { error: String(e) }));
    }

    if (url.pathname === '/api/feedback') {
      return void handleFeedback(req, res).catch((e) => json(500, { error: (e as Error).message }));
    }

    /* The full discovered catalogue, with a flag for what is already on disk. The picker shows
       everything; anything without local data can be fetched on demand below. */
    /* TICKERS: last price and the day's move, for every symbol at once.
     *
     * The watchlist needs a price for twenty instruments and refreshing them one at a time is
     * twenty requests for numbers the venue publishes in one. Bybit's tickers endpoint returns a
     * whole category, so a watchlist of any length costs the same three calls, cached for a few
     * seconds and shared by every panel - a four-cell layout with a watchlist in each must not be
     * four times the upstream traffic.
     *
     * Cached rather than streamed on purpose. A watchlist is read at a glance and a value that
     * changes every 100ms is harder to read, not easier; the tape and the book are where live
     * belongs. */
    if (url.pathname === '/api/tickers') {
      return void (async () => {
        try {
          json(200, { fetchedAt: new Date().toISOString(), ...(await tickers()) });
        } catch (e) {
          json(500, { error: (e as Error).message });
        }
      })();
    }

    /* THE 24-HOUR SHAPE for a whole watchlist in one call.
     *
     * Per-row requests would have been one fetch per instrument per panel; this takes the list and
     * answers with the lines it has, sharing one upstream request per instrument across every
     * panel that asks. A key the process cannot price is simply absent - see sparks.ts on why a
     * missing line beats an invented one. */
    if (url.pathname === '/api/spark') {
      const raw = url.searchParams.get('keys') ?? '';
      /* `keys` carries colons and commas, so the blanket id guard above does not cover it: it is
         validated here, to the one shape a key can have, before any of it reaches a venue URL. */
      if (raw.length > 2000 || !/^[A-Za-z0-9_,:-]*$/.test(raw)) {
        return void json(400, { error: 'keys must be comma-separated venue:market:symbol' });
      }
      const keys = raw.split(',').map((k) => k.trim()).filter(Boolean);
      if (!keys.length) return void json(200, { spark: {} });
      return void sparks(keys)
        .then((spark) => json(200, { spark }))
        .catch((e) => json(500, { error: (e as Error).message }));
    }

    /* AN ASSET'S OWN MARK, cached here rather than hot-linked from two other hosts.
     *
     * Two calls, because a list must paint before its decoration arrives. `/api/logos?syms=` says
     * which of these assets have art RIGHT NOW and starts fetching the rest in the background, so
     * a row with no mark draws its initials and never asks for a picture that would 404; the next
     * poll finds the file and the mark appears in place. `/api/logo/BTC` serves the bytes.
     */
    if (url.pathname === '/api/logos') {
      const raw = url.searchParams.get('syms') ?? '';
      if (raw.length > 2000) return void json(400, { error: 'too many symbols' });
      const syms = raw.split(',').map((s) => cleanBase(s.trim())).filter(Boolean).slice(0, 200);
      return void json(200, { have: logosFor(syms) });
    }

    if (url.pathname.startsWith('/api/logo/')) {
      const l = assetLogo(decodeURIComponent(url.pathname.slice('/api/logo/'.length)));
      /* 404 is a NORMAL answer here and the client draws around it - DXY has no coin logo because
         it is not a coin. Cached hard: a mark for an asset does not change on a timescale a chart
         cares about, and this is the request every row of every panel makes. */
      if (!l) return void json(404, { error: 'no logo for that asset' });
      res.writeHead(200, {
        'content-type': l.type,
        'content-length': l.bytes.length,
        'cache-control': 'public, max-age=604800',
      });
      res.end(l.bytes);
      return;
    }

    if (url.pathname === '/api/catalogue') {
      return void (async () => {
        try {
          const cat = await loadCatalogue();
          const local = new Set(scanDatasets().map((d) => `${d.venue}:${d.symbol}`));
          const pairs = groupIntoPairs(cat.symbols)
            .map((p) => ({
              ...p,
              venues: p.venues
                .map((v) => ({ ...v, venueId: venueIdOf(v), local: local.has(`${venueIdOf(v)}:${v.symbol}`) }))
                .filter((v) => v.venueId),
            }))
            .filter((p) => p.venues.length);

          // relevance order, not alphabetical: what is already on disk, then the majors a trader
          // actually opens, then breadth of venue coverage as a proxy for liquidity
          const MAJORS = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI',
            'LTC', 'DOT', 'MATIC', 'TRX', 'TON', 'HYPE'];
          const rank = (p: { base: string; quote: string; venues: Array<{ local: boolean }> }) => {
            const i = MAJORS.indexOf(p.base);
            return [
              p.venues.some((v) => v.local) ? 0 : 1,
              p.quote === 'USD' ? 0 : 1,
              i < 0 ? MAJORS.length : i,
              -p.venues.length,
            ];
          };
          pairs.sort((a, b) => {
            const ra = rank(a);
            const rb = rank(b);
            for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i]! - rb[i]!;
            return a.id < b.id ? -1 : 1;
          });

          json(200, { fetchedAt: cat.fetchedAt, pairs });
        } catch (e) {
          json(500, { error: (e as Error).message });
        }
      })();
    }

    let instrumentTicks: Record<string, number> | null = null;
    const serverTickFor = (venueId: string, symbol: string): number => {
      try {
        if (!instrumentTicks) instrumentTicks = JSON.parse(readFileSync('data/instrument-ticks.json', 'utf8')).ticks;
        const t = instrumentTicks[venueId + ':' + symbol];
        if (typeof t === 'number' && t > 0) return t / 10;
      } catch { /* fall through to the old default */ }
      return 10;
    };

    /* On-demand backfill. Streams progress as server-sent events and ends when the range is in. */
    if (url.pathname === '/api/fetch') {
      const venueId = url.searchParams.get('venueId') ?? '';
      const symbol = url.searchParams.get('symbol') ?? '';
      /* THE CEILING IS PER VENUE, because a day does not cost the same everywhere. Every other
         venue publishes a day as one gzip file and a thirty-day window is a couple of minutes.
         Coinbase publishes no archive at all, so a day is 1.9 million trades walked a thousand at
         a time - about eight minutes - and a thirty-day click would have held this stream open
         for four hours while the picker showed "1/30". Two days is what a click is worth; the
         nightly catch-up then adds one more every night, and a deeper window is a CLI run
         somebody chooses to start rather than one they trip over. */
      const maxDays = venueId === 'coinbase' ? 2 : 400;
      const days = Math.max(1, Math.min(maxDays, Number(url.searchParams.get('days') ?? 30)));
      const tickParam = Number(url.searchParams.get('tick') ?? 0);
      const tick = tickParam > 0 ? tickParam : serverTickFor(venueId, symbol);
      const tfMs = Number(url.searchParams.get('tf') ?? 5) * 60_000;
      if (!VENUES[venueId] || !symbol) return json(400, { error: 'venueId and symbol required' });

      const end = new Date();
      end.setUTCDate(end.getUTCDate() - 1);
      const start = new Date(end);
      start.setUTCDate(start.getUTCDate() - (days - 1));

      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      const ac = new AbortController();
      req.on('close', () => ac.abort());

      return void backfillRange({
        venueId,
        symbol,
        from: start.toISOString().slice(0, 10),
        to: end.toISOString().slice(0, 10),
        tickSize: tick,
        tfMs,
        signal: ac.signal,
        onDay: (i) => res.write(`data: ${JSON.stringify({ type: 'day', ...i })}\n\n`),
      })
        .then((r) => {
          cache.at = 0; // force the dataset scan to see the new files
          res.write(`data: ${JSON.stringify({ type: 'done', ...r })}\n\n`);
          res.end();
        })
        .catch((e) => {
          res.write(`data: ${JSON.stringify({ type: 'error', message: (e as Error).message })}\n\n`);
          res.end();
        });
    }

    if (url.pathname === '/api/symbols') {
      const sets = scanDatasets();
      const seen = new Map<string, { venue: string; symbol: string; market: string; days: number; first: string; last: string }>();
      for (const d of sets) {
        const key = `${d.venue}:${d.symbol}`;
        const prev = seen.get(key);
        if (!prev || d.dates.length > prev.days) {
          seen.set(key, {
            venue: d.venue,
            symbol: d.symbol,
            market: marketOf(d.venue, d.symbol),
            days: d.dates.length,
            first: d.dates[0]!,
            last: d.dates[d.dates.length - 1]!,
          });
        }
      }
      return json(200, { symbols: [...seen.values()], oi: listOiSets() });
    }

    if (url.pathname === '/api/meta') {
      return json(200, {
        datasets: scanDatasets().map((d) => ({
          venue: d.venue,
          symbol: d.symbol,
          tick: d.tick,
          tfMinutes: d.tfMs / 60_000,
          days: d.dates.length,
          first: d.dates[0],
          last: d.dates[d.dates.length - 1],
        })),
        oi: listOiSets(),
      });
    }

    if (url.pathname === '/api/oi') {
      const venue = url.searchParams.get('venue') ?? 'binance';
      const market = url.searchParams.get('market') ?? 'cm';
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD_PERP';
      const tfMs = Number(url.searchParams.get('tf') ?? 15) * 60_000;
      const to = url.searchParams.get('to') ?? '';
      const from = url.searchParams.get('from') ?? to;
      if (!to) return json(400, { error: 'from/to required' });
      return json(200, { venue, market, symbol, bars: oiBars(venue, market, symbol, from, to, tfMs) });
    }

    if (url.pathname === '/api/oi/live') {
      /* The recorder's newest reading, straight from memory. The chart polls this every few
         seconds and patches its forming OI bar, so the level moves in realtime like the
         reference's instead of waiting for the twenty-second archive refresh. For Hyperliquid the
         reading is hlCtx's `metaAndAssetCtxs` snapshot - open interest in COINS, the unit the
         reference's own HL axis shows - served from the recorder's in-memory latest point. */
      const venue = url.searchParams.get('venue') ?? 'bybit';
      const raw = url.searchParams.get('symbol') ?? '';
      const symbol = raw.toUpperCase();
      if (venue === 'hyperliquid') {
        /* HL coins are case-sensitive and HIP-3 names carry a dex prefix - `xyz:TSLA` - so the
           raw query symbol IS the coin whenever it names a namespace; uppercasing it broke the
           lookup (the recorder's key is `xyz:TSLA`, never `XYZ:TSLA`). The strip-the-USD
           heuristic only has to serve the plain majors, where case is lost anyway. */
        const coin = raw.includes(':') ? raw : (symbol.match(/^[A-Z0-9]+?(?=USD)/)?.[0] ?? symbol.slice(0, 3));
        const hit = hlOiLatest(coin);
        return json(200, hit
          ? { venue, symbol, oi: hit.openInterest, ts: hit.ts }
          : { venue, symbol, oi: null, ts: null });
      }
      const hit = venue === 'bybit'
        ? bybitOiLiveLatest().find((r) => r.symbol === symbol)
        : undefined;
      return json(200, hit
        ? { venue, symbol: hit.symbol, oi: hit.oi, ts: hit.ts }
        : { venue, symbol, oi: null, ts: null });
    }

    /* Big trades for one day, out of the trade-level archive rather than the bar warehouse.
       The first call for a symbol-day pays for a streaming read of the archive; every later call,
       at any threshold above the cache floor, is served from disk. */
    if (url.pathname === '/api/bigtrades') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      const venue = url.searchParams.get('venue') ?? 'bybit';
      const date = url.searchParams.get('date') ?? '';
      const min = Number(url.searchParams.get('min') ?? CACHE_FLOOR_USD);
      if (!date) return json(400, { error: 'date required as YYYY-MM-DD' });
      if (min < CACHE_FLOOR_USD) {
        return json(400, {
          error: `min must be at least ${CACHE_FLOOR_USD}`,
          reason: 'below the cache floor every request would re-read the whole archive',
        });
      }
      return void (async () => {
        try {
          /* `cachedOnly` answers from disk or says PENDING, and never starts an extraction. It is
             what lets the chart fill every day it can have for free before asking the server to
             read one archive - eight cold days requested at once is forty seconds of one CPU, and
             the live tape shares that CPU. */
          if (url.searchParams.get('cachedOnly') === '1' && !hasBigTradeCache(venue, symbol, date)) {
            return json(200, { symbol, venue, date, pending: true, limit: [], market: [] });
          }
          const day = await bigTradesForDay(venue, symbol, date);
          if (!day) return json(404, { error: 'no archive for that venue, symbol or day' });
          return json(200, {
            ...day,
            limit: day.limit.filter((t) => t.usd >= min),
            market: day.market.filter((t) => t.usd >= min),
          });
        } catch (e) {
          return json(502, { error: String((e as Error).message ?? e) });
        }
      })();
    }

    if (url.pathname === '/api/live/status') {
      /* The tape and the book modules each report a `sockets` list. Spread straight into one
         object, the second silently replaced the first, so this endpoint showed the tape as having
         no socket at all while it was connected and streaming - a health readout that lies in the
         one direction nobody checks. Keyed per feed instead. */
      const tape = liveStatus();
      const book = bybitBookStatus();
      /* EVERY FEED, not the first one. Four venues moved onto the shared tape factory and this
         readout still described only Bybit derivatives - so the one page that answers "is the
         recording running" would have said yes while Binance, Coinbase and Bybit spot were
         silent, and nothing on it could have told you. A status page that reports a subset is
         worse than none, because it is believed. */
      const feeds = tapeFeedStatus();
      return json(200, {
        rooms: [...tape.rooms, ...feeds.flatMap((f) => f.rooms)],
        tapeSockets: [...tape.sockets, ...feeds.flatMap((f) => f.sockets)],
        books: book.books,
        bookSockets: book.sockets,
        /* The second book, reported separately rather than folded in: it has a different shape -
           four aggregation tiers per coin rather than one ladder - and flattening it into the same
           list would hide the one thing worth checking, which is whether every tier is arriving. */
        hlBook: hlBookStatus(),
        /* journal-vs-venue, last completed hour: 1.0 is truth, anything else is a page */
        integrity: integrityStatus(),
        /* WHO IS WRITING THE RECORD. A second process on this machine recording the same feed
           doubles every cluster cell and nothing else in this readout would show it, so the
           answer to "am I the recorder" is published rather than assumed. */
        recorder: {
          writing: recorderLockStatus().held,
          reason: recorderLockStatus().reason,
          holder: recorderLockFile(),
        },
        ...rektStatus(),
        /* The Hyperliquid watcher is DERIVED - it infers liquidations from the public tape rather
           than reading a feed - so "quiet" and "broken" look identical from outside. These counters
           are the difference: trades climbing with zero probes means the threshold is wrong, probes
           climbing with errors means the lookups are failing, and everything climbing with no finds
           is simply a calm market. */
        hlLiq: hlLiqStatus(),
      });
    }

    /* Server-sent events rather than a WebSocket: the stream is one-way, SSE needs no dependency
       and no handshake code, and browsers reconnect it automatically. */
    if (url.pathname === '/api/live') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      const venue = url.searchParams.get('venue') ?? 'bybit';
      /* The venue id for the tick table - the client sends venue; without this the
         no-tick branch crashed with a ReferenceError and the live stream 500d (owner:
         candles gone after an app restart - the boot live connect carried tick=0). */
      const venueId = url.searchParams.get('venueId') ?? venue;
      const tickParam = Number(url.searchParams.get('tick') ?? 0);
      const tick = tickParam > 0 ? tickParam : serverTickFor(venueId, symbol);
      /* Rounded: a seconds timeframe arrives as a fractional minute (1s = 0.01666...), and
         0.01666 * 60000 is 999.99-something. A room keyed on a non-integer tfMs would never be
         shared and would bucket trades on a boundary no clock has. */
      const tfMs = Math.max(1000, Math.round(Number(url.searchParams.get('tf') ?? 15) * 60_000));
      const live = liveFor(venue);
      if (!live) {
        return json(400, { error: `no live feed for ${venue} - wired for ${[...LIVE_VENUES].join(', ')}` });
      }

      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write(`retry: 3000\n\n`);

      const off = live.subscribe({ symbol, tickSize: tick, tfMs }, (bar) => {
        res.write(`data: ${JSON.stringify(bar)}\n\n`);
      });
      const keepAlive = setInterval(() => res.write(': ping\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(keepAlive);
        off();
      });
      return;
    }

    /* Raw time & sales. Same SSE shape as /api/live, but individual prints rather than bars. */
    if (url.pathname === '/api/tape') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      const venue = url.searchParams.get('venue') ?? 'bybit';
      /* The book panel is a ladder AND a tape, so a venue with a book and no tape ships a panel
         with a dead column - which reads as broken rather than as unbuilt. The two routes are
         wired for the same set for that reason. */
      if (venue !== 'hyperliquid' && !LIVE_VENUES.has(venue)) {
        return json(400, { error: `tape is wired for hyperliquid and ${[...LIVE_VENUES].join(', ')}` });
      }
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      const send = (trades: unknown) => res.write(`data: ${JSON.stringify(trades)}` + '\n\n');
      const off = venue === 'hyperliquid'
        ? subscribeHlTape(symbol, send)
        : liveFor(venue)!.subscribeTape(symbol, send);
      const keep = setInterval(() => res.write(': ping' + '\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(keep);
        off();
      });
      return;
    }

    /* THE HEATMAP'S PAST, as a picture rather than as data.
     *
     * The obvious shape for this route is "give me the snapshots" - and it is the wrong one. Eight
     * hundred columns of three hundred bins is half a million numbers, four megabytes of JSON, to
     * draw an image the browser then has to bin all over again. So the server bins it: the client
     * names the window it is showing (time, price, and how many columns and rows it wants) and
     * gets back exactly that grid, one quantised size per cell, gzipped. The same request that
     * would have been four megabytes is a few tens of kilobytes, and the browser's only job is
     * colour.
     *
     * Reads are bounded by what was ASKED for, not by what is on disk: every journal row stands
     * alone, so a wide view parses one row per column and skips the rest at the cost of a
     * timestamp. */
    if (url.pathname === '/api/liquidity/history') {
      const venue = url.searchParams.get('venue') ?? 'bybit';
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      if (!/^[A-Z0-9]{2,20}$/.test(symbol)) return json(400, { error: 'bad symbol' });
      if (!/^[a-z0-9-]{2,20}$/.test(venue)) return json(400, { error: 'bad venue' });
      const num = (k: string, d: number) => {
        const v = Number(url.searchParams.get(k));
        return Number.isFinite(v) ? v : d;
      };
      const now = Date.now();
      return void (async () => {
      if (url.searchParams.get('days') === '1') {
        return json(200, { venue, symbol, days: await depthDays(venue, symbol) });
      }
      const grid = await readDepthGrid({
        venue,
        symbol,
        from: num('from', now - 3_600_000),
        to: num('to', now),
        priceLo: num('lo', 0),
        priceHi: num('hi', 0),
        rows: num('rows', 300),
        cols: num('cols', 600),
      });
      if (!grid) return json(400, { error: 'bad window' });

      const body = JSON.stringify({
        venue, symbol,
        from: grid.from, to: grid.to, colMs: grid.colMs,
        cols: grid.cols, rows: grid.rows,
        priceLo: grid.priceLo, priceHi: grid.priceHi, rowStep: grid.rowStep,
        fileStep: grid.fileStep, cadenceMs: grid.cadenceMs,
        base: grid.base, off: grid.off, max: grid.max, filled: grid.filled,
        ts: grid.ts, mids: grid.mids,
        /* Little-endian Uint16, column-major. Every machine this runs on is little-endian; the
           client reads it back through a DataView anyway so it does not have to be. */
        grid: Buffer.from(grid.grid.buffer, grid.grid.byteOffset, grid.grid.byteLength).toString('base64'),
      });

      /* A field of mostly-empty cells compresses to nothing, and the box has more CPU than it has
         bandwidth. Only when the caller said it could read it. */
      const enc = String(req.headers['accept-encoding'] ?? '');
      if (/(^|[\s,])gzip([\s,;]|$)/.test(enc) && body.length > 4096) {
        const gz = gzipSync(Buffer.from(body, 'utf8'));
        res.writeHead(200, {
          'content-type': 'application/json',
          'content-encoding': 'gzip',
          'cache-control': 'no-store',
          vary: 'accept-encoding',
        });
        res.end(gz);
        return;
      }
      return send(200, body, 'application/json');
      })().catch((e) => json(500, { error: (e as Error).message }));
    }

    /* Hyperliquid liquidity heatmap. One server-side poller per coin fans binned L2 depth to every
       viewer over SSE; the browser paints it as price-aligned bands + a live-edge heat ribbon.
       Live-only for now: history accumulates from the moment the first viewer connects. */
    if (url.pathname === '/api/liquidity') {
      const coin = url.searchParams.get('coin') ?? coinFromSymbol(url.searchParams.get('symbol') ?? 'BTCUSD');
      const step = Number(url.searchParams.get('step') ?? 10);
      const rangePct = Number(url.searchParams.get('range') ?? 0.03);
      /* Zero means AUTO for the Bybit path below, which sizes the bin against the ladder the venue
         really serves so the live tail matches the journal it sits next to. The Hyperliquid path
         still needs a number, because its bucketing is chosen for it. */
      if (!Number.isFinite(step) || (step <= 0 && (url.searchParams.get('venue') ?? 'bybit') !== 'bybit')) {
        return json(400, { error: 'step must be a positive number' });
      }

      /* A DEPTH HEATMAP NEEDS A DEEP BOOK.
       *
       * Hyperliquid's public L2 returns twenty levels per side at a bucketing chosen by nSigFigs,
       * so covering three per cent of price puts each bucket a hundred dollars tall and the map
       * draws six enormous blocks. That is a data ceiling, not a rendering fault. Bybit publishes
       * five hundred levels on the socket and a thousand over REST - the same ladder the DOM
       * already maintains - so a real heatmap comes from there, binned at a FIXED step. */
      const lvenue = url.searchParams.get('venue') ?? 'bybit';
      if (lvenue === 'bybit') {
        const lsymbol = url.searchParams.get('symbol') ?? 'BTCUSD';
        if (!/^[A-Z0-9]{2,20}$/.test(lsymbol)) return json(400, { error: 'bad symbol' });
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        });
        res.write('retry: 3000\n\n');
        const offD = subscribeDepth(lsymbol, step, (snaps, seed) => {
          res.write(`event: ${seed ? 'seed' : 'message'}\ndata: ${JSON.stringify(snaps)}\n\n`);
        });
        const keepD = setInterval(() => res.write(': ping\n\n'), 20_000);
        req.on('close', () => { clearInterval(keepD); offD(); });
        return;
      }

      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write('retry: 3000\n\n');
      const off = subscribeBook(coin, { step, rangePct }, (snaps, seed) => {
        if (seed) res.write(`event: seed\ndata: ${JSON.stringify(snaps)}\n\n`);
        else res.write(`data: ${JSON.stringify(snaps)}\n\n`);
      });
      const keepAlive = setInterval(() => res.write(': ping\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(keepAlive);
        off();
      });
      return;
    }

    /* Live order book. Same SSE shape as the tape: one upstream subscription per symbol, fanned
       out to every viewer, conflated server side so a browser repaints at a readable rate rather
       than at the rate the book churns. */
    if (url.pathname === '/api/dom') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      const venue = url.searchParams.get('venue') ?? 'bybit';
      const levels = Number(url.searchParams.get('levels') ?? 120);
      /* TWO VENUES, TWO COMPLETELY DIFFERENT BOOKS, one wire shape.
       *
       * Bybit publishes a thousand levels at one granularity and stops; Hyperliquid publishes
       * twenty levels at a granularity you choose, so its module subscribes four times and merges
       * outward. Which is deeper depends on what you are asking: Bybit is dollar-precise for three
       * per cent, Hyperliquid reaches twenty-five. Neither client cares - the snapshot shape is
       * the same and the header prints the range it actually got. */
      /* COMBINED, which is a different question to "which venue". A coin trades in many places and
         the depth that matters is the sum; ?venue=combined answers that one, and every level it
         returns says which exchanges are in it. */
      const combined = venue === 'combined';
      const coin = (url.searchParams.get('coin') || symbol.replace(/USDT?$/i, '') || 'BTC').toUpperCase();
      /* COINBASE-FULL is the fourth question: the COMPLETE spot book, polled, for the levels
         parked thirty-five per cent from price that no bounded socket feed can ever show. Slow
         on purpose and said so where it is offered - the far book barely moves. */
      if (!combined && venue !== 'bybit' && venue !== 'hyperliquid' && venue !== 'coinbase-full') {
        return json(400, { error: 'the order book is wired for bybit, hyperliquid, coinbase-full and combined' });
      }
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      const send = (book: unknown) => res.write(`data: ${JSON.stringify(book)}` + '\n\n');
      const off = combined
        ? subscribeAggBook(coin, send, levels)
        : venue === 'coinbase-full'
          ? subscribeCoinbaseFullBook(`${coin}-USD`, send)
          : venue === 'hyperliquid'
            ? subscribeHlBook(symbol, send)
            : subscribeBybitBook(symbol, send, levels);
      const keep = setInterval(() => res.write(': ping' + '\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(keep);
        off();
      });
      return;
    }

    /* THE FLOW: liquidations across MANY symbols at once, for the feed view.
     *
     * Which symbols is a real decision. Everything is 1,089 linear perps and a socket subscription
     * for each; nothing is a feed that only ever mentions BTC. The default is the venue's linear
     * perps that this install has ever recorded a print for, topped up with a fixed core, and a
     * caller can name its own set. Symbols are validated against the catalogue rather than passed
     * through, because an unknown topic makes Bybit refuse the whole batch. */
    if (url.pathname === '/api/flows') {
      const venue = url.searchParams.get('venue') ?? 'hyperliquid';

      /* HYPERLIQUID IS THE DEFAULT, because it is the one with a wallet attached.
       *
       * Bybit publishes a liquidation topic and no identity: a row says a long was closed, never
       * whose. Hyperliquid publishes no liquidation stream at all, but every fill carries the
       * account it belonged to, so a row here names the wallet and can be clicked through to it.
       * That is the feed people actually read. Bybit stays on ?venue=bybit for the chart's own
       * REKT overlay, which is per-symbol and wants the exchange's own prints. */
      if (venue === 'hyperliquid') {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        });
        res.write('retry: 3000\n\n');
        const st = hlLiqStatus();
        res.write(`event: source\ndata: ${JSON.stringify({ venue: 'hyperliquid', coins: st.coins })}\n\n`);
        const seed = hlLiqRecent(150);
        if (seed.length) res.write(`data: ${JSON.stringify(seed)}\n\n`);
        const offHl = subscribeHlLiq((batch) => {
          res.write(`data: ${JSON.stringify(batch)}\n\n`);
        });
        const keepHl = setInterval(() => res.write(': ping\n\n'), 20_000);
        req.on('close', () => { clearInterval(keepHl); offHl(); });
        return;
      }

      if (venue !== 'bybit') return json(400, { error: 'the liquidation flow is wired for hyperliquid and bybit' });
      const asked = (url.searchParams.get('symbols') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      /* Shape-checked, not catalogue-checked. Loading the catalogue here would make this route
         async for no safety it does not already have: rooms are joined ONE AT A TIME, so an
         unknown name costs only its own subscription rather than poisoning a batch the way a
         multi-topic subscribe would. The default set is curated and known-good. */
      const symbols = (asked.length ? asked : FLOW_SYMBOLS)
        .filter((sym) => /^[A-Z0-9]{2,20}$/.test(sym))
        .slice(0, 120);
      if (!symbols.length) return json(400, { error: 'no usable symbols in that set' });

      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write('retry: 3000\n\n');
      res.write(`event: symbols\ndata: ${JSON.stringify(symbols)}\n\n`);
      const seed = flowRecent(symbols);
      if (seed.length) res.write(`data: ${JSON.stringify(seed)}\n\n`);
      const off = subscribeFlow(symbols, (batch) => {
        res.write(`data: ${JSON.stringify(batch)}\n\n`);
      });
      const keep = setInterval(() => res.write(': ping\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(keep);
        off();
      });
      return;
    }

    /* Liquidations, live. Kept separate from the tape because a liquidation is not a trade the
       user could have made: it is a position being closed for them. */
    if (url.pathname === '/api/rekt') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      const venue = url.searchParams.get('venue') ?? 'bybit';
      if (venue !== 'bybit') return json(400, { error: 'liquidations are only wired for bybit' });
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      const seed = rektRecent(symbol);
      if (seed.length) res.write(`data: ${JSON.stringify(seed)}` + '\n\n');
      const off = subscribeRekt(symbol, (batch) => {
        res.write(`data: ${JSON.stringify(batch)}` + '\n\n');
      });
      const keep = setInterval(() => res.write(': ping' + '\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(keep);
        off();
      });
      return;
    }

    /* Recorded liquidation days. Empty for any day the recorder was not running - which is the
       honest answer, since no venue sells this history back to us. */
    if (url.pathname === '/api/rekt/history') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      /* The venue names the data's folder; bybit is the only recorder that writes it, so the
         parameter is optional and bybit is the honest default. */
      const venue = url.searchParams.get('venue') ?? 'bybit';
      const from = url.searchParams.get('from') ?? '';
      const to = url.searchParams.get('to') ?? from;
      if (!from) return json(400, { error: 'from/to required as YYYY-MM-DD' });
      const out = [];
      for (const d of dateRange(from, to)) out.push(...rektHistory(symbol, d));
      /* The earliest day this symbol has on disk: a fixed-range profile whose range ends after
         it prints an honest ZERO for a side that had no liquidation, where a dash would read as
         not-fetched. A range ending before it keeps the dash, because there the dash is true. */
      const eraDir = join('data', 'rekt', venue, symbol);
      const era = existsSync(eraDir)
        ? readdirSync(eraDir).filter((n) => /^\d{4}-\d{2}-\d{2}\.ndjson$/.test(n)).sort()[0] ?? null
        : null;
      return json(200, { symbol, from, to, count: out.length, first: era, rekt: out });
    }

    /* THE FLOW'S SCROLLBACK.
     *
     * The live stream answers "what is happening"; a feed also has to answer "what did I miss",
     * which is the whole reason the channels people watch are scrollable. Everything here was
     * recorded by this install from the moment it started listening - the venue publishes no
     * liquidation archive, so what we kept is the only history that exists - and it is read
     * across every symbol the recorder has ever opened a room for, merged in time order.
     *
     * `before` walks further back one page at a time, so scrolling up costs one request per page
     * rather than shipping a day of cascades to a viewer who only wanted the last hour. */
    if (url.pathname === '/api/flows/history') {
      const days = Math.max(1, Math.min(7, Number(url.searchParams.get('days') ?? 2)));
      const min = Math.max(0, Number(url.searchParams.get('min') ?? 0));
      /* ONE COIN, WHEN ONE COIN IS WHAT WAS ASKED FOR.
       *
       * This route was built for the feed, which reads every symbol the recorder has ever opened a
       * room for and merges them. The heatmap wants the opposite: one market, everything in it,
       * over a window - and getting that out of a five-hundred-row merge across a hundred symbols
       * meant paging backwards for a picture that has to be drawn in one go. Naming a coin reads
       * that one directory and lifts the cap, because a single market's day is a few hundred rows,
       * not a few hundred thousand. */
      const coinFilter = (url.searchParams.get('coin') ?? '').trim().toUpperCase();
      const limit = coinFilter
        ? Math.max(10, Math.min(5000, Number(url.searchParams.get('limit') ?? 2000)))
        : Math.max(10, Math.min(500, Number(url.searchParams.get('limit') ?? 200)));
      const before = Number(url.searchParams.get('before') ?? 0) || Infinity;
      /* Same default as the live route: the feed is Hyperliquid unless asked otherwise, so the
         scrollback has to read the same recording the stream is writing. */
      const hvenue = url.searchParams.get('venue') ?? 'hyperliquid';
      const hl = hvenue !== 'bybit';
      const root = join('data', 'rekt', hl ? 'hyperliquid' : 'bybit');
      let symbols: string[] = [];
      try {
        symbols = readdirSync(root);
      } catch {
        return json(200, { rekt: [], symbols: [], oldest: null });
      }
      /* Matched case-insensitively against what is on disk rather than trusted as a path segment:
         the coin arrives from a query string and a directory name is not a place to take one. */
      if (coinFilter) symbols = symbols.filter((sym) => sym.toUpperCase() === coinFilter);
      /* THE WINDOW HANGS OFF `before`, NOT OFF TODAY.
       *
       * This always read the last `days` days from now, capped at seven - so paging up eventually
       * asked for older rows out of files it was never going to open, returned nothing, and the
       * scrollback stopped dead a week back however much archive was underneath it. That was
       * invisible while the recording was two days old. It is not invisible now: the backfill
       * (tools/hyperdash-backfill.mjs) reaches three weeks.
       *
       * Anchoring on the page's own cursor makes each request read the window ENDING where the
       * last one ran out, which is what paging means. With no cursor the anchor is today, so the
       * first page is unchanged. */
      const anchor = Number.isFinite(before) ? new Date(before) : new Date();
      const dates: string[] = [];
      for (let i = 0; i < days; i++) {
        dates.push(new Date(anchor.getTime() - i * 86_400_000).toISOString().slice(0, 10));
      }
      /* AND A QUIET STRETCH IS NOT THE END OF THE ARCHIVE. A window that lands on days nobody was
       * liquidated - or on the one day the sweep was down - returns an empty page, and an empty
       * page reads to the client as "there is nothing older". So when the window comes up empty,
       * keep stepping back a day at a time until something is found or the lookback is spent. */
      const MAX_LOOKBACK_DAYS = 45;
      const out: Array<Record<string, unknown>> = [];
      const readDay = (d: string) => {
        for (const symbol of symbols) {
          const rows = hl ? hlLiqHistory(symbol, d) : rektHistory(symbol, d);
          for (const r of rows) {
            if (r.usd < min || r.ts >= before) continue;
            /* One shape either way. Hyperliquid rows already name their coin and their wallet;
               Bybit rows carry the exchange symbol and no identity at all. */
            out.push(hl ? { ...r, symbol: (r as unknown as { coin: string }).coin } : { ...r, symbol });
          }
        }
      };
      for (const d of dates) readDay(d);
      /* Only a page that is asking for OLDER rows keeps looking: the first page of a market with
         nothing in it today should say so at once rather than reading a month of empty days. */
      if (!out.length && Number.isFinite(before)) {
        for (let i = days; i < MAX_LOOKBACK_DAYS && !out.length; i++) {
          readDay(new Date(anchor.getTime() - i * 86_400_000).toISOString().slice(0, 10));
        }
      }
      out.sort((x, y) => (x.ts as number) - (y.ts as number));
      const page = out.slice(-limit);
      return json(200, {
        rekt: page,
        symbols,
        /* What the caller needs to ask for the NEXT page up, and how far back anything exists. */
        oldest: page.length ? page[0]!.ts : null,
        more: out.length > page.length,
      });
    }

    /* ---------------------------------------------------------------- news
     *
     * THE STREAM CARRIES EVERYTHING and the client filters it. That is a decision, not an
     * oversight: a reader changes a category chip or types in the search box constantly, and a
     * server-side filter would mean a reconnect and a re-seed on every keystroke. A day of every
     * wire this reads is a few hundred rows, so the whole feed fits in a panel's memory and every
     * filter is instant. The scrollback below IS filtered server-side, because that reads files.
     */
    if (url.pathname === '/api/news') {
      const limit = Math.max(10, Math.min(400, Number(url.searchParams.get('limit') ?? 150)));
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write('retry: 3000\n\n');
      res.write(`event: sources\ndata: ${JSON.stringify(newsSources())}\n\n`);
      const seed = newsRecent({ limit });
      if (seed.length) res.write(`data: ${JSON.stringify(seed)}\n\n`);
      const offNews = subscribeNews((batch) => {
        res.write(`data: ${JSON.stringify(batch)}\n\n`);
      });
      const keepNews = setInterval(() => res.write(': ping\n\n'), 20_000);
      req.on('close', () => { clearInterval(keepNews); offNews(); });
      return;
    }

    /* The scrollback. Filtered here because it reads day files off disk, and paging a filtered
       view through an unfiltered API would make the client ask for ten pages to fill one screen. */
    if (url.pathname === '/api/news/history') {
      const set = (name: string) => {
        const raw = (url.searchParams.get(name) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
        return raw.length ? new Set(raw) : undefined;
      };
      const out = newsHistory({
        ...(set('srcs') ? { srcs: set('srcs')! } : {}),
        ...(set('cats') ? { cats: set('cats')! as Set<NewsCategory> } : {}),
        ...(set('syms') ? { syms: set('syms')! } : {}),
        ...(url.searchParams.get('q') ? { q: url.searchParams.get('q')!.slice(0, 120) } : {}),
        ...(url.searchParams.get('tradeable') === '1' ? { tradeable: true } : {}),
        before: Number(url.searchParams.get('before') ?? 0) || Infinity,
        limit: Math.max(10, Math.min(300, Number(url.searchParams.get('limit') ?? 100))),
      });
      return json(200, {
        news: out.items,
        exhausted: out.exhausted,
        oldest: out.items.length ? out.items[out.items.length - 1]!.ts : null,
      });
    }

    /* The registry and its health, which is what the settings panel prints. A source that is
       failing says so there rather than being quietly absent from the feed. */
    if (url.pathname === '/api/news/sources') {
      return json(200, { sources: newsSources(), health: newsHealth(), status: newsStatus(), logos: logoSyms(), days: archiveDays() });
    }

    /* Prices for the pills under the headlines on screen. The client asks for the symbols it can
       actually see, so an idle tab costs nothing and a scrolled one costs one request. */
    if (url.pathname === '/api/news/quotes') {
      const syms = (url.searchParams.get('syms') ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      if (!syms.length) return json(200, { quotes: {} });
      return void newsQuotes(syms)
        .then((q) => json(200, { quotes: q }))
        .catch((e) => json(502, { error: String(e) }));
    }

    /* An asset's own logo, from the venue that lists it. Same contract as a source's mark: cached
       on disk, served from this origin, and a 404 is a normal answer the client draws around. */
    if (url.pathname.startsWith('/api/news/logo/')) {
      const sym = decodeURIComponent(url.pathname.slice('/api/news/logo/'.length));
      const l = /^[A-Za-z0-9._-]{1,16}$/.test(sym) ? newsLogo(sym) : null;
      if (!l) return json(404, { error: 'no logo for that asset' });
      res.writeHead(200, {
        'content-type': l.type,
        'content-length': l.bytes.length,
        'cache-control': 'public, max-age=86400',
      });
      res.end(l.bytes);
      return;
    }

    /* A source's own mark, cached on disk here rather than hot-linked from sixteen other hosts.
       404 is a normal answer: the client draws a monogram for a source with no mark. */
    if (url.pathname.startsWith('/api/news/mark/')) {
      const id = url.pathname.slice('/api/news/mark/'.length);
      const m = /^[a-z0-9-]{1,32}$/.test(id) ? newsMark(id) : null;
      if (!m) return json(404, { error: 'no mark for that source' });
      res.writeHead(200, {
        'content-type': m.type,
        'content-length': m.bytes.length,
        'cache-control': 'public, max-age=86400',
      });
      res.end(m.bytes);
      return;
    }

    /* ------------------------------------------------------------ squawk
     *
     * The same wire with a voice. The stream carries TEXT to every browser - the ticker is free;
     * the ?armed flag is a browser saying "I will play audio", and the count of armed browsers is
     * what decides whether the server spends CPU synthesizing at all. One connection each, no
     * per-listener state, the same shape as /api/news above.
     */
    if (url.pathname === '/api/news/squawk') {
      const armed = url.searchParams.get('armed') === '1';
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write('retry: 3000\n\n');
      if (armed) setArmed(1);
      res.write(`event: status\ndata: ${JSON.stringify(squawkStatus())}\n\n`);
      const seed = recentSquawk(40);
      if (seed.length) res.write(`data: ${JSON.stringify(seed)}\n\n`);
      const offSq = subscribeSquawk((evt) => {
        res.write(`data: ${JSON.stringify(evt)}\n\n`);
      });
      const keepSq = setInterval(() => res.write(': ping\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(keepSq);
        offSq();
        if (armed) setArmed(-1);
      });
      return;
    }

    /* The WAV for one squawk item, synthesized on demand when the item landed while nobody was
     * armed. Cached on disk by the text hash, so every listener after the first costs one file
     * read. Immutable by hash - a week of cache-control is an honest number here. */
    if (url.pathname.startsWith('/api/news/squawk/audio/')) {
      /* Ids carry colons (firstsquawk:1c03e8...) which arrive percent-encoded; decode BEFORE
         validating or every real id is refused and the box goes silent. Same shape as the logo
         route above, which decodes for the same reason. */
      const id = decodeURIComponent(url.pathname.slice('/api/news/squawk/audio/'.length));
      if (!/^[A-Za-z0-9_.:-]{6,80}$/.test(id)) return json(400, { error: 'bad squawk id' });
      return void audioFor(id)
        .then((a) => {
          if (!a) return json(404, { error: 'no such squawk item' });
          const bytes = piperFile(a.hash);
          if (!bytes) return json(503, { error: 'voice unavailable' });
          res.writeHead(200, {
            'content-type': 'audio/wav',
            'content-length': bytes.length,
            'cache-control': 'public, max-age=604800',
          });
          res.end(bytes);
          return undefined;
        })
        .catch((e) => json(502, { error: String(e) }));
    }

    /* What the lane knows about itself: Piper health, ring depth, synthesis timings. */
    if (url.pathname === '/api/news/squawk/status') {
      return json(200, squawkStatus());
    }

    /* The desk's settings: voice, speed, speak filter. GET reads, POST writes - validated in
       squawk.ts, where an unknown voice or an out-of-range speed is REFUSED rather than clamped
       silently. One desk, one voice: these are the install's settings, not a browser's. */
    if (url.pathname === '/api/news/squawk/settings') {
      if (req.method === 'POST') {
        let body = '';
        let size = 0;
        req.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 4096) {
            req.destroy();
            return;
          }
          body += chunk;
        });
        req.on('end', () => {
          try {
            const result = updateSquawkSettings(body ? JSON.parse(body) : {});
            if (!result.ok) return json(400, { error: result.error });
            json(200, squawkSettings());
          } catch {
            json(400, { error: 'body is not json' });
          }
        });
        return;
      }
      return json(200, squawkSettings());
    }

    /* The settings panel's test button: one canned line in the CURRENT voice and speed, straight
       back as a WAV. A desk checks a voice change here instead of waiting for real news. */
    if (url.pathname === '/api/news/squawk/test' && req.method === 'POST') {
      return void testSpeak()
        .then((bytes) => {
          if (!bytes) return json(503, { error: 'voice unavailable' });
          res.writeHead(200, {
            'content-type': 'audio/wav',
            'content-length': bytes.length,
            'cache-control': 'no-store',
          });
          res.end(bytes);
          return undefined;
        })
        .catch((e) => json(502, { error: String(e) }));
    }

    /* The Hyperliquid liquidation map.
     *
     * Served from the in-process cache the poller fills. It is a CACHE, so a miss is normal on a
     * cold start rather than an error - the status route says how far the sweep has got, and the
     * client can say "still filling" instead of "no data", which are very different claims. */
    /* Candles for the Liquidation Map's own canvas. Proxied rather than fetched from the
     * browser so one snapshot serves every open map, and so the page keeps its single-origin
     * contract. Cached briefly: price context does not need to be fresher than the sweep. */
    if (url.pathname === '/api/hl/candles') {
      const coin = (url.searchParams.get('coin') ?? '').trim();
      const interval = url.searchParams.get('interval') ?? '1h';
      const lookbackMs = Math.min(400 * 86_400_000, Math.max(3_600_000, Number(url.searchParams.get('lookbackMs')) || 0));
      if (!coin || !/^[A-Za-z0-9:_-]{1,24}$/.test(coin)) return json(400, { error: 'coin required' });
      if (!/^(1m|3m|5m|15m|30m|1h|2h|4h|8h|12h|1d|3d|1w|1M)$/.test(interval)) return json(400, { error: 'bad interval' });
      const key = `${coin}|${interval}|${lookbackMs}`;
      const hit = candleCache.get(key);
      if (hit && Date.now() - hit.at < 25_000) return json(200, { candles: hit.rows });
      /* STALE WHILE REVALIDATE, once anything has ever been read.
       *
       * Hyperliquid's refusals here are BURSTY and GLOBAL: one 429 anywhere - the whale sweep,
       * a wallet read, another lane - puts hlFetch into a cooldown during which every read yields
       * null, candles included. Waiting on that turned a cached price path into no price path,
       * and the map answered with a bare field and an OHLC line with nothing in it, which is
       * exactly what a broken chart looks like.
       *
       * So a cached path is served the moment one exists, however old, and a refresh runs behind
       * it. On a surface whose own data is sampled every five minutes, a price path a minute
       * behind is not a lie; an absent one is. The 502 below is now reachable only from a
       * genuinely cold cache. */
      if (hit) {
        json(200, { candles: hit.rows, stale: true, age: Date.now() - hit.at });
        if (!candleInflight.has(key)) {
          candleInflight.add(key);
          void fetchCandles(coin, interval, lookbackMs)
            .then((rows) => { if (rows) candleCache.set(key, { at: Date.now(), rows }); })
            .catch(() => { /* the next request tries again */ })
            .finally(() => candleInflight.delete(key));
        }
        return;
      }
      return void fetchCandles(coin, interval, lookbackMs).then((rows) => {
        /* Reached only from a cold cache - anything already read is served stale above, and the
           client's one deliberate retry is the only thing that can help here. */
        if (!rows) return json(502, { error: 'hyperliquid did not answer' });
        candleCache.set(key, { at: Date.now(), rows });
        if (candleCache.size > 200) candleCache.delete(candleCache.keys().next().value as string);
        json(200, { candles: rows });
      }).catch((e) => json(502, { error: String(e) }));
    }

    /* One market's own numbers - mark, day move, volume, open interest, funding - for the strip
       across the liquidation map's header. Cached for the whole universe; see hlCtx.ts. */
    if (url.pathname === '/api/hl/ctx') {
      const coin = (url.searchParams.get('coin') ?? '').trim();
      if (!coin) return json(400, { error: 'coin required' });
      return void hlCtxFor(coin)
        .then((c) => json(200, c ?? { coin, unavailable: true }))
        .catch((e) => json(502, { error: String(e) }));
    }

    /* What this process is spending of Hyperliquid's per-IP weight budget, and therefore what is
       left for the browser sharing the address. `freeForOthers` is the number that matters. */
    if (url.pathname === '/api/hl/budget') {
      return json(200, hlBudgetStats());
    }

    if (url.pathname === '/api/liqmap/coins') {
      /* The totals ride with the list because the list is ORDERED by them - see liqmapTotals. */
      return json(200, { coins: liqmapCoins(), totals: liqmapTotals(), status: liqmapStatus() });
    }
    if (url.pathname === '/api/liqmap/status') {
      return json(200, liqmapStatus());
    }
    /* The archive. A liquidation map is only interesting as a SERIES - what a level was worth
       before price ran into it, whether the wall held or thinned - and none of that is answerable
       from a live cache. */
    if (url.pathname === '/api/liqmap/history') {
      const coin = (url.searchParams.get('coin') ?? '').trim();
      if (!coin) return json(400, { error: 'coin required' });
      const days = archivedDays(coin);
      const from = url.searchParams.get('from') ?? days[days.length - 1] ?? '';
      const to = url.searchParams.get('to') ?? from;
      if (!from) return json(200, { coin, days, snapshots: [] });
      const snapshots = [];
      for (const d of dateRange(from, to)) snapshots.push(...readDay(coin, d));
      /* max= thins the series EVENLY before it is serialised. A month of five-minute snapshots is
         eight and a half thousand of them carrying a couple of hundred buckets each - tens of
         megabytes of JSON to draw a picture that is at most two thousand pixels wide. Thinning
         here rather than in the browser means the wire carries what the plot can show and nothing
         more; the newest snapshot is always kept, because that is the one the reader is looking
         at the right-hand edge of. */
      const max = Math.max(0, Math.min(20_000, Number(url.searchParams.get('max')) || 0));
      let out = snapshots;
      if (max && snapshots.length > max) {
        const stride = snapshots.length / max;
        out = [];
        for (let i = 0; i < max; i++) {
          const sn = snapshots[Math.floor(i * stride)];
          if (sn) out.push(sn);
        }
        const newest = snapshots[snapshots.length - 1];
        if (newest && out[out.length - 1] !== newest) out[out.length - 1] = newest;
      }
      return json(200, { coin, from, to, days, count: out.length, total: snapshots.length, snapshots: out });
    }
    if (url.pathname === '/api/liqmap/archive') {
      return json(200, { coins: archivedCoins() });
    }

    if (url.pathname === '/api/liqmap') {
      const coin = (url.searchParams.get('coin') ?? '').trim();
      if (!coin) return json(400, { error: 'coin required' });
      const map = liqmapFor(coin);
      if (!map) return json(404, { error: 'no liquidation map for that coin yet', status: liqmapStatus() });
      return json(200, map);
    }

    /* Resting STOP orders - where traders have said they will close, as against the liq map's
     * where the venue will close them. Same cache, same sweep, its own aggregation.
     *
     * The coin list is separate from the liq map's: far fewer coins carry stops than carry
     * positions, so offering the liq map's chips here would mean most of them opening an empty
     * panel. A miss is normal rather than an error, exactly as above. */
    if (url.pathname === '/api/stops/coins') {
      return json(200, { coins: stopCoins(), status: liqmapStatus() });
    }
    if (url.pathname === '/api/stops') {
      const coin = (url.searchParams.get('coin') ?? '').trim();
      if (!coin) return json(400, { error: 'coin required' });
      const map = stopsFor(coin);
      if (!map) return json(404, { error: 'no resting stops for that coin yet', status: liqmapStatus() });
      return json(200, map);
    }

    /* THE REPLAY ARCHIVE, one row per recorded second (store/frames.ts). NDJSON, streamed from
     * the day files as they decompress - a day is a few MB and a window is bounded, so neither
     * side ever holds more than the request asked for. The first line is the meta line the frame
     * file carries (tick, cvd anchor, partial flag); rows after it are `{"t":<sec>,...}` in time
     * order. Days with no file are skipped - an honest gap, the same contract /api/bars gives.
     */
    if (url.pathname === '/api/frames') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      const venue = url.searchParams.get('venue') ?? 'bybit';
      const from = Math.floor(Number(url.searchParams.get('from') ?? 0) / 1000);
      const to = Math.ceil(Number(url.searchParams.get('to') ?? 0) / 1000);
      if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
        return json(400, { error: 'from/to required as epoch ms' });
      }
      /* A day at a time is the natural chunk; a larger window is allowed up to this cap so a
         script cannot ask for the whole archive in one request. */
      if (to - from > 7 * 86_400) return json(400, { error: 'window too wide (max 7 days)' });
      res.writeHead(200, {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-store',
      });
      const days: string[] = [];
      for (let t = from * 1000; t < to * 1000; t += 86_400_000) {
        const d = new Date(t).toISOString().slice(0, 10);
        if (existsSync(framesDayPath(venue, symbol, d))) days.push(d);
      }
      void (async () => {
        try {
          if (days.length) {
            await streamFramesDay(venue, symbol, days[0]!, (line) => {
              if (line.startsWith('{"meta"')) res.write(line + '\n');
            });
          } else {
            res.write(JSON.stringify({ meta: { venue, symbol, days: 0 } }) + '\n');
          }
          for (const d of days) {
            await streamFramesDay(venue, symbol, d, (line) => {
              if (line.startsWith('{"meta"')) return;
              /* `{"t":<sec>,...` - the cheapest possible range test, parsed without JSON.parse
                 because every row passes through here and the stream is the hot path. */
              const comma = line.indexOf(',', 5);
              const sec = Number(line.slice(5, comma > 5 ? comma : 15));
              if (Number.isFinite(sec) && sec >= from && sec < to) res.write(line + '\n');
            });
          }
        } catch (e) {
          console.warn(`[frames] stream failed: ${(e as Error).message}`);
        } finally {
          res.end();
        }
      })();
      return;
    }

    /* WHAT THE RECORDER HOLDS, per stream: last recorded timestamp, gap markers, rows and bytes
     * per store, disk remaining, and the integrity ratios - the audit's status page, live. The
     * heavy per-dataset numbers come from the snapshot the archive service publishes; the live
     * bits (lock, integrity, journal tail) are read here so the answer is never staler than the
     * request. */
    if (url.pathname === '/api/record/status') {
      let snap: unknown = null;
      try {
        snap = JSON.parse(readFileSync(join('data', 'frames', '_status.json'), 'utf8'));
      } catch { /* the archive service has not published yet */ }
      const disk = diskState();
      return json(200, {
        at: Date.now(),
        recorder: {
          writing: recorderLockStatus().held,
          reason: recorderLockStatus().reason,
          holder: recorderLockFile(),
        },
        integrity: integrityStatus(),
        disk: {
          totalBytes: disk.totalBytes, freeBytes: disk.freeBytes,
          freePct: Math.round(disk.freePct * 10) / 10, warn: disk.warn, stop: disk.stop,
        },
        retention: { framesDays: FRAMES_RETENTION_DAYS, tapeDays: TAPE_RETENTION_DAYS },
        archive: snap,
      });
    }

    if (url.pathname === '/api/bars') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      const venue = url.searchParams.get('venue');
      let tick = Number(url.searchParams.get('tick') ?? 10);
      const barType = (url.searchParams.get('type') ?? 'time') as BarType;
      const barParam = Number(url.searchParams.get('param') ?? 0);
      /* Non-time bars are MERGED from a base grid, so they need the FINEST timeframe rather than
         the one the user picked: a range bar merged from 15m bars would be quantised to fifteen
         minutes and useless. 1m is the finest stored, and the overshoot that implies is reported
         back rather than hidden. */
      /* `span` names a bucket that is not a duration: a calendar month, or one bar per trading
         session. Both are TIME bars whose boundaries no `tf` can express. */
      const span = url.searchParams.get('span') ?? '';
      const session = url.searchParams.get('session') ?? 'Default UTC';
      const tfMs = barType === 'time'
        ? Math.max(1, Math.round(Number(url.searchParams.get('tf') ?? 15) * 60_000))
        : 60_000;
      const to = url.searchParams.get('to') ?? '';
      const from = url.searchParams.get('from') ?? to;
      /* A request that includes TODAY folds today's journal first (debounced), so the answer
         never carries the lag between two scheduled imports - the "gap ten minutes back" on a
         1-minute chart. Failure-soft: a fold problem must not take the read path down. */
      if (venue && LIVE_VENUES.has(venue) && to >= new Date().toISOString().slice(0, 10)) {
        try { foldTodaySync(venue, symbol); } catch { /* the scheduled import will catch up */ }
      }
      if (!to) return json(400, { error: 'from/to required as YYYY-MM-DD' });

      /* HYPERLIQUID: CANDLES ARE THE FALLBACK NOW, not the answer.
       *
       * This venue publishes no bulk archive and no historical trades endpoint, so for a long time
       * the only thing that could be served here was `candleSnapshot` - OHLCV, no side split, no
       * cells - and the response said `footprint: false` so the chart could state that rather than
       * draw an invented ladder. That is still exactly what happens for an instrument nobody has
       * recorded: an honest candle chart, available instantly, for all 320 listings.
       *
       * What changed is that the venue's live tape is now recorded (live/feeds.ts, and
       * live/recordScope.ts for which markets), so the biggest perps and the HIP-3 books - the
       * equities, the metals, the indices - have real prints on disk and answer through the
       * ordinary warehouse path below with a real footprint. Which is the whole point: nowhere
       * else publishes orderflow on Tesla or on gold.
       *
       * A dataset with days on disk therefore takes the normal path, and everything else falls
       * through to here. `dates.length` rather than the folder's existence, because the folder is
       * created empty at the moment a market is declared and stays that way until the first fold -
       * about fifteen minutes - and serving nothing at all during that window would turn opening a
       * new instrument into an empty chart. */
      const hlRecorded = venue === 'hyperliquid' && scanDatasets()
        .some((d) => d.venue === 'hyperliquid' && d.symbol === symbol && d.dates.length > 0);
      if (venue === 'hyperliquid' && !hlRecorded) {
        if (barType !== 'time') return json(400, { error: 'hyperliquid serves time bars only' });
        const startMs = Date.parse(`${from}T00:00:00Z`);
        const endMs = Date.parse(`${to}T00:00:00Z`) + 86_400_000;
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
          return json(400, { error: 'from/to must be YYYY-MM-DD' });
        }
        return void (async () => {
          try {
            const rows = await fetchHlCandles(symbol, hlIntervalFor(tfMs), startMs, endMs);
            const bars: FootprintBar[] = rows.map((r) => {
              const open = Number(r.o);
              const close = Number(r.c);
              const volume = Number(r.v);
              return {
                timeStart: Number(r.t),
                timeEnd: Number(r.T),
                open,
                high: Number(r.h),
                low: Number(r.l),
                close,
                cells: [],
                /* No side split exists, so neither is claimed: an even split would put a delta of
                   zero on every bar, which reads as measured rather than absent. */
                totalBid: 0,
                totalAsk: 0,
                delta: 0,
                volume: Number.isFinite(volume) ? volume : 0,
                trades: Number(r.n) || 0,
                poc: close,
                cvdClose: 0,
              };
            }).filter((b) => Number.isFinite(b.timeStart) && Number.isFinite(b.close));
            bars.sort((a, b) => a.timeStart - b.timeStart);
            json(200, {
              cvdAnchor: 'window',
              symbol,
              venue,
              tick,
              tfMinutes: tfMs / 60_000,
              source: { tick, tfMinutes: tfMs / 60_000, finest: tick, barType, barParam: 0, footprint: false },
              window: {
                from, to,
                servedFrom: bars.length ? new Date(bars[0]!.timeStart).toISOString().slice(0, 10) : from,
                servedTo: to,
                clamped: false,
                newestArchived: null,
              },
              bars,
            });
          } catch (e) {
            json(502, { error: `hyperliquid: ${(e as Error).message}` });
          }
        })();
      }

      /* SECONDS timeframes fold straight from the raw-trade journal. The warehouse's finest
         grid is 1m and a second bar cannot be rolled DOWN from it; the journal holds real
         per-trade days for a rolling window (today always, recent days per retention), which is
         also what the reference keeps for its own tick charts. Days outside the journal are
         simply not served - the client already names data boundaries - and the response is
         clamped to the newest MAX_SECONDS_BARS so one request cannot ship a whole day of 1s
         bars. Folds are cached per file mtime: today's journal is parsed once per flush, not
         once per pan. */
      /* THE JOURNAL PATH: sub-minute buckets, and rows finer than any stored grid.
       *
       * The warehouse's finest grid for a symbol is whatever was backfilled - $1 rows on BTCUSD -
       * and no roll-up can go BELOW it, which is why the tick stepper used to clamp at x10. The
       * journal has the raw prints, so for the days it covers any bucket and any row height can
       * be folded exactly. Older days still answer from the grids, at the grid's own floor. */
      const finestStored = (() => {
        let f = Infinity;
        const datasets = step('scanDatasets', () => scanDatasets());
  for (const d of datasets) {
          if (d.symbol === symbol && (!venue || d.venue === venue) && d.tick < f) f = d.tick;
        }
        return Number.isFinite(f) ? f : tick;
      })();
      const wantsFineTick = tick < finestStored - 1e-9;
      /* A FINE TICK IS A PREFERENCE; A SUB-MINUTE BUCKET IS A REQUIREMENT.
       *
       * Both used to take this branch unconditionally, and that was a bug of the same shape as the
       * unservable tick it was meant to enable: ask for 0.1 rows on a day the recording does not
       * reach and the journal folds nothing, so the answer was an EMPTY chart - no error, no
       * explanation, no bars - where the grids could have served the same window perfectly at the
       * nearest producible row height.
       *
       * The two cases are genuinely different. Seconds and milliseconds have no coarser source to
       * fall back to: 1m is the finest grid stored, and a second cannot be rolled DOWN from it, so
       * those stay journal-only and report an honest empty window when the recording does not
       * reach. A fine TICK on a minute-or-coarser bar is only a preference about row height, and
       * the right answer when the journal cannot serve it is the grid at the nearest tick it CAN
       * produce - which is exactly what the request below already does. */
      const journalCovers = (() => {
        const vv = venue ?? 'bybit';
        if (!LIVE_VENUES.has(vv)) return false;
        for (const day of datesBetween(from, to)) {
          try {
            statSync(join(journalDir(vv, symbol), `${day}.csv`));
            return true;
          } catch { /* try the next day */ }
        }
        return false;
      })();
      if (barType === 'time' && !span && (tfMs < 60_000 || (wantsFineTick && journalCovers))) {
        const v = venue ?? 'bybit';
        if (!LIVE_VENUES.has(v)) {
          return json(400, {
            error: `sub-minute bars and sub-grid tick sizes need the trade journal, which covers ${[...LIVE_VENUES].join(', ')}`,
          });
        }
        // whole milliseconds below a second, whole seconds above it
        const secTf = tfMs < 1000 ? Math.max(1, Math.round(tfMs)) : Math.round(tfMs / 1000) * 1000;
        const MAX_SECONDS_BARS = 7200;
        let secBars: FootprintBar[] = [];
        const servedDays: string[] = [];
        for (const day of datesBetween(from, to)) {
          const file = join(journalDir(v, symbol), `${day}.csv`);
          let stat;
          try {
            stat = statSync(file);
          } catch {
            continue;
          }
          const ck = `${v}|${symbol}|${day}|${secTf}|${tick}|${stat.mtimeMs}`;
          let dayBars = secondsFoldCache.get(ck);
          if (!dayBars) {
            const trades = parseTapeCsv(file, v, symbol).get(day) ?? [];
            const acc = new FootprintAccumulator(tick, secTf);
            for (const t of trades) acc.add(t);
            dayBars = acc.finish(0).bars;
            secondsFoldCache.set(ck, dayBars);
            if (secondsFoldCache.size > 12) {
              secondsFoldCache.delete(secondsFoldCache.keys().next().value!);
            }
          }
          if (dayBars.length) {
            // clones: applyCvd writes cvdClose, and the cache must not carry one request's sums
            for (const b of dayBars) secBars.push({ ...b });
            servedDays.push(day);
          }
        }
        secBars.sort((a, b) => a.timeStart - b.timeStart);
        const clippedTail = secBars.length > MAX_SECONDS_BARS;
        if (clippedTail) secBars = secBars.slice(secBars.length - MAX_SECONDS_BARS);
        let cvdSeed = 0;
        let cvdAnchor: 'archive' | 'window' = 'window';
        if (servedDays.length) {
          const seed = cvdSeedBefore(join('data', 'bars', v, symbol), servedDays[0]!);
          if (seed !== null) {
            cvdSeed = seed;
            cvdAnchor = 'archive';
          }
        }
        applyCvd(secBars, cvdSeed);
        /* The journal is TICKLESS - it holds raw prints - so whatever row height was asked for
           is what was served, and that is what the client's tick ladder should offer. Reporting
           the stored grid's floor here is what made the stepper refuse to go below x10 even
           while this path was answering at x1. */
        const finestJ = tick;
        return json(200, {
          cvdAnchor, symbol, venue: v, tick,
          tfMinutes: secTf / 60_000,
          source: { tick, tfMinutes: secTf / 60_000, finest: finestJ, barType, barParam: 0, journal: true },
          window: {
            from, to,
            servedFrom: servedDays[0] ?? from,
            servedTo: servedDays[servedDays.length - 1] ?? to,
            clamped: clippedTail || (servedDays[0] ?? from) !== from,
            newestArchived: servedDays[servedDays.length - 1] ?? null,
          },
          bars: secBars,
        });
      }

      const all = scanDatasets().filter((d) => d.symbol === symbol && (!venue || d.venue === venue));
      let usable = all.filter((d) =>
        canRollup({ baseTfMs: d.tfMs, baseTick: d.tick, targetTfMs: tfMs, targetTick: tick }),
      );

      /* An unservable tick must not 404 a symbol that has data. A saved tick of 1.5 on a
         symbol whose grids store 1.0 divides into nothing, and the old answer was a dead
         chart wearing an error - on the owner's own machine, against defaults that worked
         everywhere else, which read as "works on other devices but not mine". Snap to the
         nearest tick a stored grid can actually produce, serve that, and SAY that: the
         response's tick is the served one, and the client adopts it. */
      if (!usable.length && all.length) {
        let best: number | null = null;
        for (const d of all) {
          if (!canRollup({ baseTfMs: d.tfMs, baseTick: d.tick, targetTfMs: tfMs, targetTick: d.tick })) continue;
          const snapped = +Math.max(d.tick, Math.round(tick / d.tick) * d.tick).toFixed(9);
          if (best === null || Math.abs(snapped - tick) < Math.abs(best - tick)
            || (Math.abs(snapped - tick) === Math.abs(best - tick) && snapped < best)) best = snapped;
        }
        if (best !== null) {
          tick = best;
          usable = all.filter((d) =>
            canRollup({ baseTfMs: d.tfMs, baseTick: d.tick, targetTfMs: tfMs, targetTick: tick }),
          );
        }
      }

      /* Archives lag ~a day behind. A short window ending "today" can lie entirely past the
         newest published day (e.g. a 2-day 1m window at 01:00 UTC), which used to 404 with
         thousands of days sitting on disk. Clamp the window to what exists; the live feed covers
         the gap at the right edge. */
      let newest = '';
      for (const d of usable) {
        const last = d.dates[d.dates.length - 1]!;
        if (last > newest) newest = last;
      }
      const effFrom = from > newest && newest ? newest : from;
      const wanted = datesBetween(effFrom, to).filter((w) => !newest || w <= newest);
      if (!wanted.length && newest) wanted.push(newest);

      /* Say so when the window served is not the window asked for.
       *
       * The clamp above is right - a two-day window ending today lies entirely past the newest
       * published day, and 404ing with thousands of days on disk helps nobody. What was wrong was
       * doing it SILENTLY. Asking for 2026-08-20 returned 2026-08-19's bars with nothing in the
       * response to say so, so the chart showed one date under a control reading another, and the
       * only way to notice was to compare timestamps by hand.
       *
       * The client decides what to do about it. The point is that it can now tell. */
      const servedFrom = wanted.length ? wanted[0]! : from;
      const servedTo = wanted.length ? wanted[wanted.length - 1]! : to;
      const clamped = servedFrom !== from || servedTo !== to;

      /* Pick by COVERAGE of the requested window first, then by coarseness.
         Sorting on coarseness alone chose a grid holding four stray days over one holding the whole
         window, which silently served a nearly empty chart. Coverage decides; coarseness only
         breaks ties, since rolling a daily bar up from a 1m grid reads 1440x more rows for
         identical output. */
      const covered = (d: Dataset) => {
        const have = new Set(d.dates);
        let n = 0;
        for (const w of wanted) if (have.has(w)) n++;
        return n;
      };
      const ranked = usable
        .map((d) => ({ d, n: covered(d) }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n || b.d.tfMs - a.d.tfMs || b.d.tick - a.d.tick);
      const ds = ranked[0]?.d;

      /* The finest grid that could serve this timeframe over this window, whichever grid actually
         did. A grid qualifies if its bars roll up to the requested timeframe at ITS own tick. */
      let finest = ds ? ds.tick : tick;
      for (const d of all) {
        if (!canRollup({ baseTfMs: d.tfMs, baseTick: d.tick, targetTfMs: tfMs, targetTick: d.tick })) continue;
        if (!d.dates.some((w) => wanted.includes(w))) continue;
        if (d.tick < finest) finest = d.tick;
      }
      if (url.searchParams.get('debug')) {
        return json(200, {
          wanted: [wanted[0], wanted[wanted.length - 1], wanted.length],
          candidates: usable.map((d) => ({ tick: d.tick, tfMinutes: d.tfMs / 60_000, days: d.dates.length, covered: covered(d) })),
          picked: ds ? { tick: ds.tick, tfMinutes: ds.tfMs / 60_000 } : null,
        });
      }
      if (!ds) {
        return json(404, {
          error: `no data for ${symbol} covering ${from}..${to} at tick ${tick} / ${tfMs / 60_000}m`,
          available: all.map((d) => ({ tick: d.tick, tfMinutes: d.tfMs / 60_000, first: d.dates[0], last: d.dates.at(-1) })),
        });
      }

      /* STITCH per day across datasets rather than forcing one dataset for the whole window.
         While the deep backfill is still running, recent days may exist only in a fine grid and
         old days only in a coarse one; a single choice leaves a hole either way. Day boundaries
         align with every timeframe up to 1d, so each day can be rolled up independently and
         joined - the result is bar-identical to a single-source load. */
      /* A day being PRESENT in a dataset says nothing about being WHOLE in it: the deep
         backfill can leave a coarse grid holding half of 08-20 while the fine grid holds all
         of it, and first-present-wins served the holes. Each candidate day is scored by its
         manifest's own bar count against what a complete day at that grid would hold; the
         fullest wins, rank order breaks ties. Manifests are read once per dataset, not per
         day, and the cache lives only for this request. */
      const dayIndex = new Map<string, Dataset>();
      {
        const manifests = new Map<Dataset, Record<string, { bars?: number } | undefined>>();
        const daysOf = (d: Dataset) => {
          let m = manifests.get(d);
          if (!m) {
            try {
              m = loadManifest({ venue: d.venue, symbol: d.symbol, tickSize: d.tick, tfMs: d.tfMs }).days ?? {};
            } catch {
              m = {};
            }
            manifests.set(d, m);
          }
          return m;
        };
        const completeness = (d: Dataset, w: string) => {
          const rec = daysOf(d)[w];
          const expected = 86_400_000 / d.tfMs;
          const c = rec && Number.isFinite(rec.bars) ? Math.min(1, (rec.bars as number) / expected) : 0;
          /* an unrecorded manifest entry for a listed day still counts a whisker above zero,
             so a dataset with no manifest at all keeps its old rank-order place */
          return c || 0.001;
        };
        for (const w of wanted) {
          let bestD: Dataset | null = null;
          let bestC = -1;
          for (const { d } of ranked) {
            if (!d.dates.includes(w)) continue;
            const c = completeness(d, w);
            if (c > bestC + 1e-9) {
              bestC = c;
              bestD = d;
            }
          }
          if (bestD) dayIndex.set(w, bestD);
        }
      }
      /* The per-day pass rolls no coarser than a day: a week does not fit inside a day file, and
         rolling each day straight to a weekly bucket produced seven "weekly" bars sharing one
         timeStart - eighteen bars for eighteen days that all claimed to be weeks. Days first,
         then one merge across the assembled series. */
      const DAY_MS = 86_400_000;
      const dayTfMs = Math.min(tfMs, DAY_MS);
      let bars: FootprintBar[] = [];
      const sourcesUsed = new Set<Dataset>();
      for (const w of wanted) {
        const src = dayIndex.get(w);
        if (!src) continue;
        sourcesUsed.add(src);
        const dayBars = loadDay(src, w);
        dayBars.sort((a, b) => a.timeStart - b.timeStart);
        bars.push(...rollup(dayBars, { baseTfMs: src.tfMs, baseTick: src.tick, targetTfMs: dayTfMs, targetTick: tick }));
      }
      bars.sort((a, b) => a.timeStart - b.timeStart);
      if (span === 'month') {
        /* CALENDAR months, not 30-day buckets: a fixed bucket drifts a day further from the
           first of the month every quarter, so by the end of a year its bars open mid-month. */
        bars = rollup(bars, {
          baseTfMs: dayTfMs, baseTick: tick, targetTfMs: DAY_MS, targetTick: tick,
          keyOf: (ts) => Date.UTC(new Date(ts).getUTCFullYear(), new Date(ts).getUTCMonth(), 1),
        });
      } else if (span === 'session') {
        /* One bar per trading session. The session's own boundary decides where a day starts -
           the same rule the CVD, the TPO splits and the session markers use - so a CME-session
           chart does not open its bars at UTC midnight.
           
           The client sends the session's NAME and the boundary is computed per bar, from the same
           module the browser uses. It used to send one offset in hours, which is wrong for half
           the year and, over a window that crosses a clock change, wrong for part of its own
           range whichever half you pick. */
        bars = rollup(bars, {
          baseTfMs: dayTfMs, baseTick: tick, targetTfMs: DAY_MS, targetTick: tick,
          keyOf: (ts) => sessionStartOf(session, ts),
        });
      } else if (tfMs > DAY_MS) {
        /* Monday 00:00 UTC for whole weeks - epoch zero was a Thursday - and epoch-aligned for
           anything else coarse. */
        const alignOffsetMs = tfMs % (7 * DAY_MS) === 0 ? 4 * DAY_MS : 0;
        bars = rollup(bars, { baseTfMs: dayTfMs, baseTick: tick, targetTfMs: tfMs, targetTick: tick, alignOffsetMs });
      }

      /* Seed the running CVD from the manifest instead of zero. Seeded at zero, every number on
         screen was relative to whatever window happened to be loaded - panning back far enough to
         pull more history REWROTE the whole CVD series, which is the kind of instability a trader
         reads as the data being untrustworthy. The manifest carries each day's closing cumulative
         since the start of the archive (2019 for BTCUSD), so the series is now the same number for
         the same bar no matter how much of it is on screen. The absolute level of any CVD is an
         arbitrary anchor - only differences mean anything - but an anchor must at least hold still. */
      /* Seed the running CVD from the per-day index, not the manifests. The manifests turned out
         to be a patchwork - three grids of the same tape claimed -36.06B, -17.0M and -633M through
         the same day - so the index recomputes each day's delta from the day files themselves,
         where every grid provably sums to the same number. While the index is still warming, the
         seed is 0 and the response says so: an anchor that drifts as it fills in would be worse
         than an honest window-relative one. */
      let cvdSeed = 0;
      let cvdAnchor: 'archive' | 'window' = 'window';
      const firstDay = wanted.find((w) => dayIndex.has(w));
      if (firstDay) {
        const seed = cvdSeedBefore(join('data', 'bars', 'bybit', symbol), firstDay);
        if (seed !== null) {
          cvdSeed = seed;
          cvdAnchor = 'archive';
        }
      }
      applyCvd(bars, cvdSeed);

      /* Non-time bars, TAPE FIRST. When every wanted day sits in the recorder's journal, the
         bars are built print by print - the exact definition every tape-driven bar type uses, and
         the one the merge builder below cannot reach: measured on BTCUSD 2026-10-01, a merged
         Range 40 came back with a 13.03 overshoot, the tallest bar 1,300% past its threshold,
         because single minutes routinely travel further than a small threshold on their own.
         Days the recorder does not hold keep the merge builder (the finest grid it can see is one
         minute), and the response says which path answered. */
      const vTick = instrumentTick(ds.venue, symbol) ?? 0;
      const journalOk = barType !== 'time' && tapeCapable(barType) && vTick > 0 && wanted.length > 0
        && wanted.every((w) => existsSync(join(journalDir(ds.venue, symbol), w + '.csv')));
      let builtParam = barParam > 0 ? barParam : suggestParam(bars, barType);
      let built: ReturnType<typeof buildBars>;
      let tapeThreshold: number | null = null;
      if (journalOk) {
        /* Price-distance thresholds count TICKS, exactly as the period picker's note says - the
           merge path compared the raw number against dollars, so his Range 40 drew $400 bars.
           Auto (no param) is suggested in PRICE and converted, so 'auto' keeps meaning a readable
           bar rather than one tick. */
        const priceDist = barType === 'range' || barType === 'rangey' || barType === 'renko';
        const param = priceDist && !barParam ? Math.max(1, Math.round(builtParam / vTick)) : builtParam;
        builtParam = param;
        tapeThreshold = priceDist ? param * vTick : param;
        const iter = (function* () {
          for (const w of wanted) {
            const lines = readFileSync(join(journalDir(ds.venue, symbol), w + '.csv'), 'utf8').split('\n');
            for (const line of lines) {
              if (!line) continue;
              const c = line.split(',');
              if (c.length < 4) continue;
              const ts = Number(c[0]);
              const size = Number(c[2]);
              const price = Number(c[3]);
              if (!Number.isFinite(ts) || !Number.isFinite(size) || !Number.isFinite(price)) continue;
              yield { ts, side: c[1] === 'b' ? 'buy' : 'sell', size, price } as Trade;
            }
          }
        })();
        built = buildFromPrints(iter, { type: barType, threshold: tapeThreshold, tick });
      } else {
        built = buildBars(bars, { type: barType, param: builtParam });
      }

      return json(200, {
        cvdAnchor,
        symbol,
        /* The instrument's OWN price step, so the client's Tick control means twenty ticks when it
           says x20 rather than twenty tenths of a dollar on an instrument that steps by a cent.
           Null while the venue table is still warming; the client keeps its configured value. */
        /* HYPERLIQUID HAS NO FIXED STEP to publish - its price carries five significant figures,
           so the increment changes with the price - which is why the venue table has no entry for
           it and the client used to fall back to its configured 0.10. On an instrument stored on a
           $1 grid that made "x1" claim a dime and put the whole tick ladder an order of magnitude
           out. The grid a symbol is stored on IS the venue's step at the price it was declared at
           (live/recordScope.ts computes it from the venue's own rule), so that is the honest
           answer here. */
        exchangeTick: instrumentTick(ds.venue, symbol)
          ?? (ds.venue === 'hyperliquid' && finest > 0 ? finest : null),
        venue: ds.venue,
        tick,
        tfMinutes: tfMs / 60_000,
        /* `finest` is the smallest tick any grid for this symbol could serve at this timeframe -
           NOT the grid that answered this request. The client builds its tick ladder from it, and
           using the answering grid instead pinned the ladder to whatever was last asked for: at
           15m the coarse $10 grid answers, so the ladder started at x100 and finer multipliers
           looked unavailable when they were merely not currently loaded. */
        source: { tick: ds.tick, tfMinutes: ds.tfMs / 60_000, finest,
          barType, barParam: builtParam, overshoot: built.worstOvershoot,
          tape: journalOk || undefined, threshold: tapeThreshold ?? undefined,
          stitched: sourcesUsed.size > 1 ? [...sourcesUsed].map((d) => `$${d.tick}/${d.tfMs / 60_000}m`) : undefined },
        /* What was actually served, against what was asked for. `clamped` is the flag worth
           reading: it means the archive does not reach the requested window and these bars are
           from somewhere else. */
        window: { from, to, servedFrom, servedTo, clamped, newestArchived: newest || null },
        bars: built.bars,
      });
    }

    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    p = normalize(p).replace(/^(\.\.[/\\])+/, '');
    const file = join(WEB, p);
    if (existsSync(file) && statSync(file).isFile()) {
      /* Static assets CACHE. Everything shipped `no-store`, so a refresh re-downloaded the whole
       * fifty-module graph, the variable font and every stylesheet from a cold start - which is
       * the two-plus seconds of black screen a reload showed before anything painted.
       *
       * The policy, by what the file is:
       *  - HTML revalidates every time (no-cache + Last-Modified), so a deploy is visible on the
       *    next refresh - but an unchanged page is one 304, not a download.
       *  - JS and CSS revalidate every time, same as the HTML.
       *
       *    They used to be `max-age=180, stale-while-revalidate=3600`, which is a fine policy for
       *    a finished product and the wrong one here. stale-while-revalidate means a refresh is
       *    served the CACHED copy immediately and the new one is fetched in the background for
       *    NEXT time - so for up to an hour after a deploy, refreshing did not pick up the fix,
       *    however many times it was pressed. That turned "I fixed it, reload" into a lie, and
       *    cost a full evening of chasing a bug that was already fixed on the server.
       *
       *    Revalidating is not the download it sounds like: an unchanged file is a 304 with no
       *    body, and these are gzipped anyway. Correctness over a saved round trip, until the
       *    assets carry content hashes in their names and the question stops existing.
       *  - Fonts and images cache for a week. They change by being renamed, if ever. */
      const st = statSync(file);
      const lastMod = st.mtime.toUTCString();
      const ext = extname(file);
      const cache =
        ext === '.html' ? 'no-cache'
        : ext === '.js' || ext === '.css' ? 'no-cache'
        : 'public, max-age=604800';
      if (req.headers['if-modified-since'] === lastMod) {
        res.writeHead(304, { 'cache-control': cache, 'last-modified': lastMod });
        res.end();
        return;
      }
      /* THE HTML STAMPS THE BUILD ONTO EVERY ASSET IT ASKS FOR.
       *
       * Changing a cache header only governs responses fetched AFTER the change: a copy already
       * in a browser keeps the rules it was stored with. So the evening's earlier policy - three
       * minutes fresh, then an hour of serve-stale-while-revalidating - could keep handing a
       * returning visitor yesterday's JavaScript no matter how many times they pressed refresh,
       * and no server-side header change can reach back and evict it. That is not a theory: it
       * cost an evening of fixes that could not reach the page reporting the bug.
       *
       * A URL, though, is not cached - a DIFFERENT url is simply a different resource. The HTML
       * itself always revalidates, so stamping the build onto each script and stylesheet it
       * references means one ordinary refresh moves the whole page onto the new code, for
       * everyone, without anyone being told to clear anything. It also gives assets back their
       * long cache life later, since a changed build changes the name.
       *
       * Only LOCAL js and css are stamped; anything absolute belongs to someone else. */
      const stampHash = ext === '.html' ? build().hash : '';
      if (stampHash) {
        const stamped = readFileSync(file, 'utf8').replace(
          /(\s(?:src|href)=")(\/[^"?#]+\.(?:js|css))(")/g,
          (_m, pre, url, post) => `${pre}${url}?v=${stampHash}${post}`,
        );
        res.writeHead(200, {
          'content-type': MIME[ext] ?? 'text/html',
          'cache-control': cache,
          'last-modified': lastMod,
        });
        res.end(stamped);
        return;
      }
      res.writeHead(200, {
        'content-type': MIME[ext] ?? 'application/octet-stream',
        'cache-control': cache,
        'last-modified': lastMod,
      });
      res.end(readFileSync(file));
      return;
    }
    return send(404, 'not found', 'text/plain');
  } catch (e) {
    return json(500, { error: (e as Error).message });
  }
});

// venues publish a day's file about a day after it closes, so an idle install silently develops
// a hole. Keep every grid on disk current without anyone remembering to run a command.
/* Started from inside listen(), below, with every other upstream worker - see UPSTREAM. */

/* And for TODAY, which no archive covers yet: the minutes the recorder was not listening for get
   their open, high, low and close from the venue's own candles. Extremes only - a candle carries
   no distribution, so a filled minute contributes nothing to a profile. See gapFill.ts. */
/* Started from inside listen(), below. */

/* Start recording liquidations the moment the server does, not the moment a browser opens one.
   This is the only copy of this data that will ever exist - Bybit sells no archive of it - so
   every minute the process is up and not listening is a minute permanently missing. */
/* The whole flow set, not just BTC. The feed reads history back, and history only exists for
   symbols something was listening to - so recording two of them meant scrolling back through a
   feed that claimed to cover the market and showed Bitcoin. Liquidations are sparse enough that
   thirty-four topics cost almost nothing to hold open, and the cost of NOT holding them is a
   hole nobody can backfill. */
/* Started from inside listen(), below. */

/* The Hyperliquid watcher, running whether or not a browser is open - same reason as above. This
   is a derived feed: nobody publishes it, so what we do not record now cannot be recovered. */
/* Started from inside listen(), below. */

/* The wires start from inside listen(), below - see there for why. */

/* Close today's hole with our OWN recorder. This replaced the APEP-box sync: that box is being
   retired, and a recording pipeline that depends on someone else's machine staying reachable is a
   pipeline that fails at 10:20 on a Thursday and leaves a hole in the public chart. Every stored
   symbol's socket opens at boot and stays open, every print lands in a local journal, and the
   journal folds into the warehouse on the same fifteen-minute cadence the old sync ran at. The
   official archive still overwrites all of it when it publishes. */
/* Started from inside listen(), below. */

/* Chew through the per-day CVD index in the background so absolute anchoring is ready soon after
   boot instead of on someone's first request. */
warmCvdIndex(join('data', 'bars', 'bybit', 'BTCUSD'));

/* EVERY BYBIT PERP WE HOLD BARS FOR, not only the ones that already have an open-interest file.
   The list used to be seeded from the OI sets themselves, which cannot start: a symbol with no OI
   history never recorded any, so it never got one, so it never recorded any. A chart of a pair
   this install stores should have its OI pane fill in from the day the pair arrives.
   `bybit-spot` is a different venue id and is correctly absent - spot has no open interest. */
const BYBIT_OI_SYMBOLS = [...new Set([
  ...listOiSets().filter((s) => s.venue === 'bybit').map((s) => s.symbol),
  ...storedSymbols('bybit'),
  ...(process.env.REKT_SYMBOLS ?? 'BTCUSD').split(',').map((s) => s.trim()).filter(Boolean),
])];

const OI_CATCHUP_SETS = listOiSets()
  .filter((s) => s.venue === 'binance' && (s.market === 'cm' || s.market === 'um'))
  .map((s) => ({ market: s.market as 'cm' | 'um', symbol: s.symbol }));

/* A port already in use is a second server, and the honest answer is to say which and stop - not
   to print a stack trace and leave half a process running against someone else's data. */
server.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} is already in use - another server is running.`);
    console.error('  Stop it, or start this one with PORT=<other> npm run serve\n');
    process.exit(1);
  }
  throw e;
});

server.listen(PORT, () => {
  console.log(`\n  Orderflow preview:  http://localhost:${PORT}\n`);
  /* The recorder starts only once the port is WON. A process that cannot have it must not take
     the recorder lock on its way to dying, or the machine's real recorder waits out a ninety
     second staleness window for a claim that lasted an instant. */
  /* From here down is the boot burst, and every line of it runs synchronously in one process -
     see bootLag.ts for what a deploy's settle check saw and could not explain from outside. */
  watchBootLag();

  /* THE VENUE'S BUDGET IS SHARED WITH WHOEVER IS AT THE KEYBOARD, so it is accounted for before
     anything in this process is allowed to spend it. See hlBudget.ts for the measurement that
     made this necessary: this machine had 74 of Hyperliquid's 1200 weight per minute left, and
     the owner could not trade on the exchange's own site in any browser. */
  installHlBudget();

  /* --------------------------------------------------------------- UPSTREAM
   *
   * ONE SERVER PER MACHINE TALKS TO THE VENUES. Everything below that opens a socket or a poll to
   * Bybit, Binance or Hyperliquid WITHOUT BEING ASKED runs only in the process that is alone.
   *
   * The always-on workers were the whole problem. They exist because a feed that only runs while a
   * browser is open is a feed with a hole in it every night - correct, and the reason they start at
   * boot. But they started at boot in EVERY process, and dev servers accumulate: six of them on the
   * development machine on 2026-08-25, holding 99 of the 113 connections that address had open to
   * Hyperliquid. The exchange rate limits per IP and caps websockets near a hundred, so the owner's
   * own browser was starved - the exchange's own site, hyperdash and hypurrscan all hung while
   * every other site was fine. The machine had eaten its own budget and it read exactly like a ban.
   *
   * A second server still SERVES: the archive, the charts, the rooms a browser actually opens. It
   * just does not hold thirty upstream sockets nobody is looking at. LC_UPSTREAM=1 overrides.
   *
   * DECIDED HERE, AFTER THE PORT IS WON, and that ordering is load-bearing. A restart on the box
   * is the dangerous case for a guard like this: if the old process were still alive and beating
   * while the new one booted, the new one would read it as a rival and come up with no live data
   * at all, silently. It cannot happen from here - a still-live predecessor still holds the port,
   * so this process would have exited on EADDRINUSE long before reaching this line.
   *
   * It also fails towards ON: an absent, stale, corrupt or unreadable lock is NOT a rival. The
   * cost of being wrong that way is a stale dev server; the cost of being wrong the other way is
   * production serving yesterday's chart. */
  const RIVAL = rivalRecorder();
  const UPSTREAM = !RIVAL || process.env.LC_UPSTREAM === '1';
  if (!UPSTREAM) {
    const where = RIVAL?.port ? ` on port ${RIVAL.port}` : '';
    console.log('');
    console.log(`  UPSTREAM FEEDS OFF: pid ${RIVAL?.pid}${where} is already recording on this machine.`);
    console.log('  This server serves the archive and whatever a browser opens, and holds no venue');
    console.log('  sockets of its own. LC_UPSTREAM=1 to override.');
    console.log('');
  }

  if (UPSTREAM) step('startRecorder', () => startRecorder(PORT));

  /* The archive's own housekeeping: yesterday's published day file, and today's hole filled from
     the venue's candles. Both are venue traffic, so both are the recorder's alone. */
  if (UPSTREAM) step('scheduleCatchUp', () => scheduleCatchUp());
  if (UPSTREAM) step('scheduleGapFill', () => scheduleGapFill());
  if (UPSTREAM) step('scheduleOiCatchUp', () => scheduleOiCatchUp(OI_CATCHUP_SETS, BYBIT_OI_SYMBOLS));

  /* Liquidations, Bybit's and Hyperliquid's. This is the only copy of this data that will ever
     exist - neither venue sells an archive of it - so every minute the recorder is up and not
     listening is a minute permanently missing. */
  if (UPSTREAM) {
    step('recordRekt', () => recordRekt(
      (process.env.REKT_SYMBOLS ?? FLOW_SYMBOLS.join(',')).split(',').map((x) => x.trim()).filter(Boolean),
    ));
    step('startHlLiq', () => void startHlLiq());
  }

  /* Live open interest, for the same reason the tape is recorded rather than fetched: the venue's
     history endpoint publishes on a five-minute grid, so a 5m OI candle built from it has one
     sample and therefore no range at all. The socket carries the number as it moves, which is
     what gives the candle a high and a low - and what makes the forming bar move while you watch
     it. It starts after the port is won, with the recorder, and writes only under its lock. */
  if (UPSTREAM) step('startBybitOiLive', () => startBybitOiLive(BYBIT_OI_SYMBOLS));

  /* Hyperliquid's own open interest, recorded forward. HL publishes no OI history, so without this
     the pane under an HL chart fell back to another venue's book - a different exchange's open
     interest, which never agrees with the reference. Same OiPoint file shape as the rest. */
  step('startHlOiRecorder', () => startHlOiRecorder());

  /* AND THE WIRES, for the same reason, learned the same way.
   *
   * A feed that only polls while a browser is open is a feed with a hole in it every night, so this
   * runs whether or not anyone is looking - but it must run in ONE process. The news archive is
   * append-only and has no lock, so a second server appends the same stories with the same ids: 157
   * of 575 rows in a day file on this machine, the pair a median of forty seconds apart. Starting
   * after the port is won means the process that lost the race exits without ever having polled.
   *
   * It does not cover a second server deliberately started on ANOTHER port, which is how the tape
   * journal was doubled in the first place. The reader refuses a repeated id (see history() in
   * news/store.ts), so nothing reaches a browser twice either way. */
  if (UPSTREAM) step('startNews', () => startNews());
  /* The squawk subscribes to the same poller, started beside it so the lane is never a headline
     behind the feed - and it costs nothing while no browser is armed. */
  if (UPSTREAM) step('startSquawk', () => startSquawk());
  /* Pull the venue's instrument table once at boot, so the first chart of the session already
     knows what one tick is on its symbol rather than assuming a tenth of a dollar. */
  if (UPSTREAM) step('warmInstrumentTicks', () => warmInstrumentTicks());
  /* THE WALLETS THIS BOX WAS WATCHING WHEN IT LAST STOPPED are warm again before anyone clicks:
     the most recent addresses in the restored cache are re-read here on the background lane, one
     every few seconds, so the first person back after a deploy lands on numbers, not a skeleton. */
  if (UPSTREAM) step('warmHlWallets', () => {
    const dexes = String(process.env.LIQMAP_DEXES ?? 'xyz').split(',').filter(Boolean);
    const recent = [...hlAccountCache.entries()].sort((a, b) => b[1].at - a[1].at).slice(0, 12);
    recent.forEach(([address, hit], i) => {
      if (Date.now() - hit.at > 48 * 3600_000) return;
      setTimeout(() => {
        void fetchAccount(address, dexes, [], true)
          .then((view) => { if (view) { hlAccountCache.set(address, { at: Date.now(), view }); saveSoon(); } })
          .catch(() => {});
      }, 20_000 + i * 8_000);
    });
  });
  /* And the art for the assets that actually trade, so the first instrument picker of the install
     is a list of marks rather than a list of initials filling in. Written to disk once; a restart
     downloads nothing. */
  if (UPSTREAM) step('warmAssetLogos', () => void warmAssetLogos());
  for (const d of scanDatasets()) {
    console.log(
      `  ${d.venue}:${d.symbol}  tick $${d.tick}  ${d.tfMs / 60_000}m  ` +
        `${d.dates.length} days  ${d.dates[0]} -> ${d.dates[d.dates.length - 1]}`,
    );
  }
  const oiSets = step('listOiSets', () => listOiSets());
  for (const o of oiSets) {
    console.log(`  OI binance ${o.market}:${o.symbol}  ${o.days} days  ${o.first} -> ${o.last}`);
  }

  /* The liquidation-map sweep starts with the server IN PRODUCTION, and stays down on a
     development machine unless it is asked for.

     "A few requests a second against a public endpoint" is what this comment used to say, and it
     was the wrong unit. The venue meters /info by WEIGHT per IP address - 1200 a minute - and
     this sweep is the heaviest thing in the process: forty accounts every ten seconds, plus a
     `frontendOpenOrders` read at weight twenty for each of them that holds a position. On the box
     that is the product. On the owner's own machine it was the reason app.hyperliquid.xyz had
     been unusable in every browser for weeks - measured on 2026-08-25, this address had about 74
     of its 1200 weight left, and his own exchange account was what could not have it. The map is
     served from production anyway; a dev server that sweeps as well buys nothing and costs the
     desk its exchange. LIQMAP=on forces it here, LIQMAP=off silences it there. */
  const SWEEP = process.env.LIQMAP ? process.env.LIQMAP !== 'off' : PROD;
  if (UPSTREAM && SWEEP) {
    step('startLiqmap', () => startLiqmap());
    console.log('  liqmap: sweeping Hyperliquid accounts (LIQMAP=off to disable)');
  } else if (UPSTREAM && !SWEEP) {
    console.log('  liqmap: OFF on this machine - it is the heaviest spender of Hyperliquid\'s');
    console.log('          per-IP weight budget, and the budget belongs to your browser here.');
    console.log('          LIQMAP=on to sweep anyway.');
  }
  console.log('');
});
