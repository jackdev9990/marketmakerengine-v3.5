/**
 * Every live tape except Bybit derivatives, as four lines of venue difference each.
 *
 * What a venue actually differs by is the URL, how you ask for a symbol, how a message becomes a
 * trade, and where its REST tape lives. Everything else - rooms, conflation, the journal, the
 * seed, the watchdogs - is in live/tapeFeed.ts and is the same for all of them.
 *
 * THE MAKER FLAG IS THE ONE THING TO GET RIGHT. Every venue here reports the PASSIVE side and
 * every consumer downstream wants the AGGRESSOR, and getting it backwards inverts delta, CVD and
 * every imbalance on the chart while leaving volume exactly right - the hardest kind of wrong to
 * notice. Binance says "was the buyer the maker" (`m`), Coinbase names the maker's side outright
 * (`side`), Bybit names the taker's (`S`). Each is checked against a witness that is not the same
 * tape - the venue's own kline taker-buy volume, tools/_binsides.mjs - rather than reasoned about.
 */
import { politeFetch } from '../util/http.js';
import { normalizeSide } from '../venues/coinbase.js';
import { createTapeFeed, type FeedSpec, type RawPrint, type TapeFeed } from './tapeFeed.js';

async function getJson(url: string): Promise<unknown> {
  const res = await politeFetch(url);
  if (!res) return null;
  return res.json();
}

/* ------------------------------------------------------------------- Binance */

/** Binance's combined-stream envelope, spot and futures alike. */
function binanceParse(data: string): RawPrint[] {
  let msg: { data?: Record<string, unknown> };
  try {
    msg = JSON.parse(data) as typeof msg;
  } catch {
    return [];
  }
  const d = msg.data;
  if (!d || d.e !== 'trade') return [];
  const price = parseFloat(String(d.p));
  const size = parseFloat(String(d.q));
  const ts = Number(d.T);
  /* NOT-A-TRADE PRINTS. About one message in two hundred on the futures stream is `X:"NA"` with
     price "0" and size "0" - a placeholder that still consumes a real trade id. Both are finite
     numbers, so a "is this a number" test lets them through, and each one takes its minute's LOW
     to zero and the price axis with it. A trade has a positive price and a positive size. */
  if (!(price > 0) || !(size > 0) || !Number.isFinite(ts)) return [];
  return [{
    ts,
    price,
    size,
    side: d.m === true ? 'sell' : 'buy',
    symbol: String(d.s ?? '').toUpperCase(),
    ...(d.t != null ? { id: String(d.t) } : {}),
  }];
}

function binanceSeeder(rest: string) {
  return async (symbol: string): Promise<RawPrint[]> => {
    const list = await getJson(`${rest}?symbol=${symbol}&limit=1000`) as Array<Record<string, unknown>> | null;
    if (!Array.isArray(list)) return [];
    const out: RawPrint[] = [];
    /* Binance answers oldest first, which is the order the accumulator wants. */
    for (const d of list) {
      const price = parseFloat(String(d.price));
      const size = parseFloat(String(d.qty));
      const ts = Number(d.time);
      if (!(price > 0) || !(size > 0) || !Number.isFinite(ts)) continue;
      out.push({
        ts,
        price,
        size,
        side: d.isBuyerMaker === true ? 'sell' : 'buy',
        symbol,
        ...(d.id != null ? { id: String(d.id) } : {}),
      });
    }
    return out;
  };
}

const binanceFrame = (symbols: string[], id: number): string | null =>
  (symbols.length
    ? JSON.stringify({ method: 'SUBSCRIBE', params: symbols.map((s) => `${s.toLowerCase()}@trade`), id })
    : null);

/* `@trade`, NOT `@aggTrade`. The aggregated stream would be a third of the messages for the same
   sums, and on USD-M futures on 2026-08-23 it delivered NOTHING: the subscription is acknowledged
   and the socket then sits silent, on the combined endpoint and the raw one alike, while
   btcusdt@trade on the same connection carries eighty prints in ten seconds. The per-fill stream
   also matches the archive Binance publishes as `trades` print for print, which is what the
   nightly rewrite compares against. */
const binanceUmSpec: FeedSpec = {
  venue: 'binance-um',
  wsUrl: 'wss://fstream.binance.com/stream',
  subscribeFrame: binanceFrame,
  parse: binanceParse,
  seed: binanceSeeder('https://fapi.binance.com/fapi/v1/trades'),
};

const binanceSpotSpec: FeedSpec = {
  venue: 'binance-spot',
  wsUrl: 'wss://stream.binance.com:9443/stream',
  subscribeFrame: binanceFrame,
  parse: binanceParse,
  seed: binanceSeeder('https://api.binance.com/api/v3/trades'),
};

/* ------------------------------------------------------------------- Bybit spot */

/** Bybit v5 publicTrade: `S` is the TAKER's side, `v` size, `p` price, `T` ms, `i` exec id. */
function bybitParse(data: string): RawPrint[] {
  let msg: { topic?: string; data?: Array<Record<string, unknown>> };
  try {
    msg = JSON.parse(data) as typeof msg;
  } catch {
    return [];
  }
  if (!msg.topic?.startsWith('publicTrade.') || !Array.isArray(msg.data)) return [];
  const out: RawPrint[] = [];
  for (const d of msg.data) {
    const price = parseFloat(String(d.p));
    const size = parseFloat(String(d.v));
    const ts = Number(d.T);
    if (!(price > 0) || !(size > 0) || !Number.isFinite(ts)) continue;
    out.push({
      ts,
      price,
      size,
      side: d.S === 'Buy' ? 'buy' : 'sell',
      symbol: String(d.s ?? msg.topic.slice('publicTrade.'.length)).toUpperCase(),
      ...(typeof d.i === 'string' ? { id: d.i } : {}),
    });
  }
  return out;
}

const bybitSpotSpec: FeedSpec = {
  venue: 'bybit-spot',
  wsUrl: 'wss://stream.bybit.com/v5/public/spot',
  subscribeFrame: (symbols, _id) =>
    (symbols.length ? JSON.stringify({ op: 'subscribe', args: symbols.map((s) => `publicTrade.${s}`) }) : null),
  parse: bybitParse,
  /* Bybit caps the SPOT recent-trade endpoint at 60, an order of magnitude below its derivatives
     one, so this repairs seconds rather than minutes. Stated rather than hidden: the recorder
     running continuously is what covers the day, and the archive rewrites it tomorrow. */
  async seed(symbol) {
    const body = await getJson(
      `https://api.bybit.com/v5/market/recent-trade?category=spot&symbol=${symbol}&limit=60`,
    ) as { result?: { list?: Array<Record<string, unknown>> } } | null;
    const list = body?.result?.list;
    if (!Array.isArray(list)) return [];
    const out: RawPrint[] = [];
    /* Newest first from Bybit; feed oldest first so the accumulator sees time moving forward. */
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i]!;
      const price = parseFloat(String(d.price));
      const size = parseFloat(String(d.size));
      const ts = Number(d.time);
      if (!(price > 0) || !(size > 0) || !Number.isFinite(ts)) continue;
      out.push({
        ts,
        price,
        size,
        side: d.side === 'Buy' ? 'buy' : 'sell',
        symbol,
        ...(typeof d.execId === 'string' ? { id: d.execId } : {}),
      });
    }
    return out;
  },
  /* Bybit closes a connection that has been idle for twenty seconds. */
  heartbeat: { everyMs: 15_000, frame: JSON.stringify({ op: 'ping' }) },
};

/* ------------------------------------------------------------------- Coinbase */

/**
 * Coinbase Exchange, `matches`.
 *
 * `side` here is the MAKER's side, which is the opposite convention to everything else in this
 * file: a match whose `side` is "sell" was a resting sell order lifted by a buyer, so the
 * AGGRESSOR bought. The inversion is NOT repeated here - venues/coinbase.ts owns it, proven
 * empirically two ways, and its comment asks for exactly one line to audit. This calls it.
 */
function coinbaseParse(data: string): RawPrint[] {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(data) as Record<string, unknown>;
  } catch {
    return [];
  }
  if (m.type !== 'match' && m.type !== 'last_match') return [];
  const price = parseFloat(String(m.price));
  const size = parseFloat(String(m.size));
  const ts = Date.parse(String(m.time));
  if (!(price > 0) || !(size > 0) || !Number.isFinite(ts)) return [];
  return [{
    ts,
    price,
    size,
    side: normalizeSide(String(m.side).toLowerCase()),
    symbol: String(m.product_id ?? ''),
    ...(m.trade_id != null ? { id: String(m.trade_id) } : {}),
  }];
}

const coinbaseSpec: FeedSpec = {
  venue: 'coinbase',
  wsUrl: 'wss://ws-feed.exchange.coinbase.com',
  subscribeFrame: (symbols) =>
    (symbols.length
      ? JSON.stringify({ type: 'subscribe', product_ids: symbols, channels: ['matches'] })
      : null),
  parse: coinbaseParse,
  async seed(symbol) {
    const list = await getJson(
      `https://api.exchange.coinbase.com/products/${symbol}/trades?limit=1000`,
    ) as Array<Record<string, unknown>> | null;
    if (!Array.isArray(list)) return [];
    const out: RawPrint[] = [];
    /* Newest first; reversed so the accumulator sees time moving forward. */
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i]!;
      const price = parseFloat(String(d.price));
      const size = parseFloat(String(d.size));
      const ts = Date.parse(String(d.time));
      if (!(price > 0) || !(size > 0) || !Number.isFinite(ts)) continue;
      out.push({
        ts,
        price,
        size,
        side: normalizeSide(String(d.side).toLowerCase()),
        symbol,
        ...(d.trade_id != null ? { id: String(d.trade_id) } : {}),
      });
    }
    return out;
  },
};

/* --------------------------------------------------------------- Hyperliquid */

/* THE ONLY VENUE HERE WHOSE ORDERFLOW NOBODY ELSE SELLS.
 *
 * Hyperliquid publishes no bulk trade archive and no historical trades endpoint, so this file's
 * usual arrangement - live tape in front, official day files healing it behind - has no behind.
 * The chart used to say so honestly: /api/bars served Hyperliquid as OHLCV candles with
 * `footprint: false`, because the venue's `candleSnapshot` is all there is to serve from, and a
 * candle has no side split to build a cluster out of.
 *
 * What it DOES publish is every fill, live, on a public websocket - including the HIP-3 builder
 * dexes, which is where the equities, the metals and the indices trade. Recorded from now on, that
 * is a footprint of Tesla and gold that exists nowhere else, because the venues that list those
 * instruments the ordinary way do not hand out their tape.
 *
 * The cost of it was measured before it was written, over ninety seconds on the live socket:
 * sixteen markets - the six biggest perps and ten HIP-3 names - came to 47 prints a second and
 * 185 MB of journal a day, BTC included. One Binance BTCUSDT tape costs more than all of them.
 *
 * THREE THINGS THIS VENUE DOES DIFFERENTLY, all of them load-bearing:
 *
 *   1. ONE SUBSCRIPTION PER MARKET. `subscribe` takes a single `subscription` object, so a socket
 *      watching twenty coins sends twenty frames. Hence the array return.
 *   2. THE AGGRESSOR IS NAMED, not inferred from a maker flag. `side` is "B" when the buyer
 *      crossed and "A" when the seller did - established in live/hlLiq.ts against the venue's own
 *      `crossed` flag over nine samples on both sides, not read off a docs page. Every other feed
 *      in this file reports the PASSIVE side and has to be inverted; this one must NOT be, and
 *      inverting it would leave volume exactly right while turning delta, CVD and every imbalance
 *      upside down.
 *   3. THE SEED IS TEN PRINTS. `recentTrades` answers with ten trades, newest first - not the
 *      thousand every other venue here gives - so a restart leaves a real seam in the tape rather
 *      than a healed one, and no archive will ever come along to fill it. Ten is still worth
 *      asking for: it gives a fresh room a price to draw before the first live fill lands.
 */
function hyperliquidParse(data: string): RawPrint[] {
  let msg: { channel?: string; data?: unknown };
  try {
    msg = JSON.parse(data) as typeof msg;
  } catch {
    return [];
  }
  if (msg.channel !== 'trades' || !Array.isArray(msg.data)) return [];
  const out: RawPrint[] = [];
  for (const t of msg.data as Array<Record<string, unknown>>) {
    const p = hyperliquidPrint(t);
    if (p) out.push(p);
  }
  return out;
}

/** One `trades` row - the same shape on the websocket and on `recentTrades`. */
function hyperliquidPrint(t: Record<string, unknown>): RawPrint | null {
  const price = parseFloat(String(t.px));
  const size = parseFloat(String(t.sz));
  const ts = Number(t.time);
  const symbol = String(t.coin ?? '');
  if (!(price > 0) || !(size > 0) || !Number.isFinite(ts) || !symbol) return null;
  return {
    ts,
    price,
    size,
    side: t.side === 'B' ? 'buy' : 'sell',
    symbol,
    /* `tid` is the venue's fill id and is a NUMBER large enough to lose precision as one - it is
       past 9e14 already. Stringified from whatever JSON.parse made of it, which is what the
       journal dedupes on and what a day file carries. */
    ...(t.tid != null ? { id: String(t.tid) } : {}),
  };
}

const hyperliquidSpec: FeedSpec = {
  venue: 'hyperliquid',
  wsUrl: 'wss://api.hyperliquid.xyz/ws',
  /* THE VENUE'S OWN SPELLING, not the CEX shape. Hyperliquid's names include HIP-3 namespaces
   * (`xyz:AAPL`, `para:2Y`), single letters (`S`), digit-led tickers (`0G`) and dotted predeposits
   * (`kPEPE`) - and the strict default guard refused every one of them at every boot, so ~344
   * declared datasets were recorded in name only (2026-10-03 audit: 163 refusals per boot, the
   * tapes holding nothing but their ten-print REST seeds). The first character still has to be
   * alphanumeric, which keeps a leaked flag like `--help` out of a subscribe frame. */
  symbolRe: /^[A-Za-z0-9][A-Za-z0-9:~._-]{0,31}$/,
  subscribeFrame: (symbols) => symbols.map((coin) =>
    JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin } })),
  parse: hyperliquidParse,
  async seed(symbol) {
    const res = await politeFetch('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      /* Background: the recorder seeds every tape it opens, and ten prints nobody has asked for
         must never queue in front of the browser sharing this address. See live/hlBudget.ts. */
      headers: { 'content-type': 'application/json', 'x-lc-hl': 'background' },
      body: JSON.stringify({ type: 'recentTrades', coin: symbol }),
    });
    if (!res) return [];
    const list = await res.json() as Array<Record<string, unknown>> | null;
    if (!Array.isArray(list)) return [];
    const out: RawPrint[] = [];
    /* Newest first; reversed so the accumulator sees time moving forward. */
    for (let i = list.length - 1; i >= 0; i--) {
      const p = hyperliquidPrint(list[i]!);
      if (p) out.push(p);
    }
    return out;
  },
  /* The venue closes a socket that has said nothing for sixty seconds, and a HIP-3 book can be
     quiet for longer than that in the middle of the night. */
  heartbeat: { everyMs: 30_000, frame: JSON.stringify({ method: 'ping' }) },
};

/* ------------------------------------------------------------------- registry */

const SPECS: FeedSpec[] = [binanceUmSpec, binanceSpotSpec, bybitSpotSpec, coinbaseSpec, hyperliquidSpec];

const built = new Map<string, TapeFeed>();
for (const spec of SPECS) built.set(spec.venue, createTapeFeed(spec));

/** The feed for a venue, or null when nothing here records it (Bybit derivatives has its own). */
export function tapeFeedFor(venue: string): TapeFeed | null {
  return built.get(venue) ?? null;
}

/** Every venue this module records, for the recorder and the status endpoint. */
export const TAPE_FEED_VENUES: readonly string[] = SPECS.map((s) => s.venue);

export function tapeFeedStatus() {
  return [...built.values()].map((f) => f.status());
}
