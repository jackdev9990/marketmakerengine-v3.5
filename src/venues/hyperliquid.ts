/**
 * Hyperliquid — the one venue whose positions are on-chain and public, which is the entire reason
 * a liquidity heatmap is possible here and not on Bybit/Binance (see PLAN.md §9.2).
 *
 * This module is forward-only, like coinbase: Hyperliquid publishes no bulk trade/orderbook
 * archive. So it implements no `streamDay`. What it does implement is a live L2 depth poller:
 *
 *   - ONE REST poll per coin, regardless of how many browsers are watching (the bybitLive shape).
 *   - The REST `l2Book` info request returns the FULL book (the WS l2Book subscription is capped at
 *     20 levels per side, which is too shallow for a depth heatmap). Polled at 2s cadence, binned
 *     to each viewer's tick, fanned out over SSE.
 *   - A ~10-minute ring of raw snapshots is kept per coin so a fresh viewer gets immediate history
 *     rather than staring at nothing until the next poll — the same "seed on connect" contract the
 *     Bybit live room honours.
 *
 * History backfill is deferred by design (owner: "start live on the pairs, backfill later"). The
 * ring is the start; a persistent recorder can be bolted on without changing this contract.
 */
import type { Venue } from './types.js';
import { politeFetch } from '../util/http.js';

const INFO_URL = 'https://api.hyperliquid.xyz/info';
const POLL_MS = 2000;
const HISTORY = 300; // 300 * 2s = 10 min of depth history per coin

export const hyperliquid: Venue = {
  id: 'hyperliquid',
  markets: ['linear', 'spot'],
  // no archiveStart, no streamDay: forward-only, like coinbase
};

/** Strip the quote suffix to get Hyperliquid's coin name. BTCUSD/BTCUSDT/BTC-USD -> BTC. */
export function coinFromSymbol(symbol: string): string {
  return symbol.replace(/USDT$/, '').replace(/-USD$/, '').replace(/USD$/, '');
}

/** One raw book snapshot as fetched from the REST endpoint. Levels are [px, sz] pairs. */
interface RawSnap {
  ts: number;
  mid: number;
  bids: Array<[number, number]>;
  asks: Array<[number, number]>;
}

/** A binned snapshot: each entry is [binPrice, bidSize, askSize], sorted ascending by price. */
export type LiqBin = readonly [number, number, number];
export interface LiqSnap {
  ts: number;
  mid: number;
  bins: LiqBin[];
  /* The width these bins were ACTUALLY binned at, which is not always the width that was asked
   * for. The client draws each cell this tall; assuming the requested width is what drew the map
   * as a row of thin slivers with empty gaps between them. */
  step: number;
}

export interface BookOpts {
  step: number; // price bin size (USD)
  rangePct: number; // keep bins within mid * (1 ± rangePct)
}

type Listener = (snaps: LiqSnap[], seed: boolean) => void;

interface ListenerEntry {
  opts: BookOpts;
  fn: Listener;
}

interface Poller {
  coin: string;
  raw: RawSnap[];
  listeners: Set<ListenerEntry>;
  timer: NodeJS.Timeout | null;
  polling: boolean;
}

const pollers = new Map<string, Poller>();

/**
 * Subscribe to binned L2 depth for a coin. Calls `fn` once immediately with the current ring as a
 * seed (rebinned to `opts`), then once per poll with a single-element array. Returns an unsubscribe.
 */
export function subscribeBook(coin: string, opts: BookOpts, fn: Listener): () => void {
  let p = pollers.get(coin);
  if (!p) {
    p = { coin, raw: [], listeners: new Set(), timer: null, polling: false };
    pollers.set(coin, p);
    void pollOnce(p); // don't wait for the first interval tick
    p.timer = setInterval(() => void pollOnce(p!), POLL_MS);
  }
  const entry: ListenerEntry = { opts, fn };
  p.listeners.add(entry);
  // seed: rebin whatever history the poller already holds
  fn(p.raw.map((s) => binRaw(s, opts.step, opts.rangePct)), true);
  return () => {
    p!.listeners.delete(entry);
    if (!p!.listeners.size) {
      if (p!.timer) clearInterval(p!.timer);
      pollers.delete(p!.coin);
    }
  };
}


async function pollOnce(p: Poller): Promise<void> {
  if (p.polling) return; // overlap guard; a single in-flight poll per coin
  p.polling = true;
  try {
    /* Fetch at the WIDEST range any listener wants. One poller serves several subscribers and
       each rebins the same raw snapshot for itself, so fetching at a narrow range would starve a
       wide one - it cannot rebin depth that was never returned. Widest costs nothing extra: the
       response is twenty levels per side either way. */
    /* Clamped at ten percent. Twenty levels spread over more than that are so coarse the map
       stops meaning anything, and because ONE poll serves every listener, a single subscriber
       asking for an absurd range would coarsen the book for all of them. */
    const widest = Math.min(0.10,
      Math.max(0.002, ...[...p.listeners].map((e) => e.opts.rangePct || 0.02)));
    const snap = await fetchBook(p.coin, widest);
    if (!snap) return;
    p.raw.push(snap);
    if (p.raw.length > HISTORY) p.raw.splice(0, p.raw.length - HISTORY);
    for (const e of p.listeners) {
      e.fn([binRaw(snap, e.opts.step, e.opts.rangePct)], false);
    }
  } catch (e) {
    // REST hiccup; the next interval retries. Never tear down listeners on a transient error.
    console.warn(`[hl] l2Book poll failed for ${p.coin}: ${(e as Error).message}`);
  } finally {
    p.polling = false;
  }
}

/* How many significant figures to ask the book for.
 *
 * Hyperliquid returns TWENTY levels per side no matter what - the REST endpoint is no deeper than
 * the socket, which the comment at the top of this file had wrong. What nSigFigs changes is the
 * price BUCKETING, and therefore how much of the book those twenty levels span:
 *
 *   omitted   68270-68309     39 dollars   0.06%
 *   4         68090-68480    390 dollars   0.57%
 *   3         66300-70200   3900 dollars   5.71%
 *
 * Requesting full precision for a depth heatmap therefore returns the top of book and nothing
 * else, which draws as a single line across the chart - the reported symptom exactly. The setting
 * has to follow the range being asked for, so the twenty levels land where they are wanted. */
function sigFigsFor(rangePct: number): number | undefined {
  if (rangePct <= 0.0015) return undefined; // tighter than the raw book: ask for full precision
  if (rangePct <= 0.012) return 4;
  return 3;
}

async function fetchBook(coin: string, rangePct = 0.02): Promise<RawSnap | null> {
  const nSigFigs = sigFigsFor(rangePct);
  const res = await fetch(INFO_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(nSigFigs ? { type: 'l2Book', coin, nSigFigs } : { type: 'l2Book', coin }),
  });
  if (!res.ok) throw new Error(`HL l2Book ${res.status} for ${coin}`);
  const j = (await res.json()) as {
    coin?: string;
    time?: number;
    levels?: Array<Array<{ px: string; sz: string; n?: number }>>;
  };
  const levels = j.levels ?? [];
  // levels[0] = bids (desc), levels[1] = asks (asc); each level {px, sz} as strings
  const bidLevels = levels[0] ?? [];
  const askLevels = levels[1] ?? [];
  const bids: Array<[number, number]> = [];
  for (const l of bidLevels) {
    const px = parseFloat(l.px);
    const sz = parseFloat(l.sz);
    if (Number.isFinite(px) && Number.isFinite(sz)) bids.push([px, sz]);
  }
  const asks: Array<[number, number]> = [];
  for (const l of askLevels) {
    const px = parseFloat(l.px);
    const sz = parseFloat(l.sz);
    if (Number.isFinite(px) && Number.isFinite(sz)) asks.push([px, sz]);
  }
  const bestBid = bids.length ? bids[0]![0] : NaN;
  const bestAsk = asks.length ? asks[0]![0] : NaN;
  const mid = (bestBid + bestAsk) / 2;
  if (!Number.isFinite(mid)) return null;
  return { ts: j.time ?? Date.now(), mid, bids, asks };
}

/**
 * Collapse a raw book into price bins of `step` within mid ± rangePct.
 * A bin can carry both bid and ask size when the mid sits inside it — that is informative, not a bug.
 */
function binRaw(s: RawSnap, step: number, rangePct: number): LiqSnap {
  const lo = s.mid * (1 - rangePct);
  const hi = s.mid * (1 + rangePct);

  /* Never bin FINER than the book actually is.
   *
   * Hyperliquid returns twenty levels per side at a bucketing chosen by nSigFigs, and the poller
   * fetches at the widest range any listener wants - so a listener asking for ten-dollar bins can
   * be handed a book whose levels are a hundred dollars apart. Binning that at ten dollars puts
   * each level alone in one bin and leaves nine empty ones between, and since the client draws
   * every cell one bin tall, the heatmap came out as isolated thin lines with gaps - unreadable,
   * and reported as "just a red line".
   *
   * The floor is the book's own level spacing. Ten-dollar bins over a hundred-dollar book is not
   * more resolution, it is the same information drawn with nine tenths of it missing. */
  const spacing = levelSpacing(s);
  const effective = Math.max(step, spacing);

  const m = new Map<number, [number, number]>();
  for (const [px, sz] of s.bids) {
    const b = Math.floor(px / effective) * effective;
    if (b < lo || b > hi) continue;
    let e = m.get(b);
    if (!e) {
      e = [0, 0];
      m.set(b, e);
    }
    e[0] += sz;
  }
  for (const [px, sz] of s.asks) {
    const b = Math.floor(px / effective) * effective;
    if (b < lo || b > hi) continue;
    let e = m.get(b);
    if (!e) {
      e = [0, 0];
      m.set(b, e);
    }
    e[1] += sz;
  }
  const bins: LiqBin[] = [...m.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([px, e]) => [px, e[0], e[1]]);
  return { ts: s.ts, mid: s.mid, bins, step: effective };
}

/* The median gap between adjacent levels on one side. Median rather than minimum, because a book
 * routinely has two levels inside one bucket and the minimum would report that accident as the
 * resolution of the whole book. */
function levelSpacing(s: RawSnap): number {
  const gaps: number[] = [];
  for (const side of [s.bids, s.asks]) {
    for (let i = 1; i < side.length; i++) {
      const g = Math.abs(side[i]![0] - side[i - 1]![0]);
      if (g > 0) gaps.push(g);
    }
  }
  if (!gaps.length) return 0;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)]!;
}

export function liqStatus() {
  return [...pollers.values()].map((p) => ({
    coin: p.coin,
    listeners: p.listeners.size,
    snapshots: p.raw.length,
    lastMid: p.raw.length ? p.raw[p.raw.length - 1]!.mid : 0,
    pollMs: POLL_MS,
  }));
}


/* --------------------------------------------------------------- candles
 *
 * OHLCV for any Hyperliquid asset, core or HIP-3, from the public snapshot endpoint.
 *
 * THE HONEST LIMITATION, stated where it is introduced: these are CANDLES, not footprints. The
 * venue publishes no per-price bid/ask breakdown and no bulk trade archive, so a Hyperliquid bar
 * arrives with no cells - which means clusters, imbalances, value areas and the POC have nothing
 * to compute from and the chart says so rather than drawing an invented ladder. Volume, delta-free
 * candles, VWAP-by-close and every drawing tool work normally. Live footprint could be built
 * forward from the trades socket the same way the Bybit journal is; the history cannot.
 */
export interface HlCandle {
  t: number; T: number; s: string; i: string;
  o: string; h: string; l: string; c: string; v: string; n: number;
}

/** Hyperliquid's own interval spellings. Anything finer than a minute is not published. */
const HL_INTERVALS = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '8h', '12h', '1d', '3d', '1w', '1M'] as const;

export function hlIntervalFor(tfMs: number): string {
  const mins = tfMs / 60_000;
  const table: Array<[number, string]> = [
    [1, '1m'], [3, '3m'], [5, '5m'], [15, '15m'], [30, '30m'], [60, '1h'], [120, '2h'],
    [240, '4h'], [480, '8h'], [720, '12h'], [1440, '1d'], [4320, '3d'], [10080, '1w'],
  ];
  let best = '1m';
  for (const [m, id] of table) if (mins >= m) best = id;
  return HL_INTERVALS.includes(best as any) ? best : '1m';
}

/* THE ACCOUNT'S OWN CURVE, which the venue keeps so nobody has to rebuild it from fills.
 *
 * `portfolio` answers with one bucket per window - day / week / month / allTime, and the same four
 * again scoped to perps - and each bucket carries `accountValueHistory` and `pnlHistory` as
 * [ms, value] pairs. Both are already aggregated: pnlHistory is cumulative from the START of its
 * window, so the last point IS the window's net PnL and no further arithmetic is wanted.
 *
 * It is mark-to-market, which is the reason to prefer it over summing closed fills: an open
 * position's move is in the line, so a wallet holding a position that has run is shown running
 * rather than flat until it closes.
 *
 * Numbers arrive as strings and the pairs are not guaranteed sorted, so both are done here rather
 * than in whatever draws it.
 */
export interface HlPortfolioBucket {
  accountValueHistory: Array<[number, number]>;
  pnlHistory: Array<[number, number]>;
  vlm: number;
}

export async function fetchHlPortfolio(
  address: string,
): Promise<Record<string, HlPortfolioBucket> | null> {
  const res = await fetch(INFO_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'portfolio', user: address }),
  });
  if (!res.ok) return null;
  const raw = (await res.json()) as unknown;
  if (!Array.isArray(raw)) return null;
  const pairs = (v: unknown): Array<[number, number]> => (Array.isArray(v) ? v : [])
    .map((row) => {
      const r = row as [unknown, unknown];
      return [Number(r?.[0]), Number(r?.[1])] as [number, number];
    })
    .filter(([t, x]) => Number.isFinite(t) && Number.isFinite(x))
    .sort((x, y) => x[0] - y[0]);
  const out: Record<string, HlPortfolioBucket> = {};
  for (const entry of raw) {
    const [period, bucket] = entry as [string, Record<string, unknown>];
    if (!period || !bucket) continue;
    const vlm = Number(bucket.vlm);
    out[period] = {
      accountValueHistory: pairs(bucket.accountValueHistory),
      pnlHistory: pairs(bucket.pnlHistory),
      vlm: Number.isFinite(vlm) ? vlm : 0,
    };
  }
  return out;
}

/* THROUGH THE RATE LIMITER, because this box asks Hyperliquid a great deal now.
 *
 * A bare fetch that threw on the first non-200 was fine when this served one chart at a time. It
 * is not fine beside three hundred and twenty recorded tapes, a liquidation feed and a catalogue
 * rebuild on the same IP: the venue answers 429 and the caller sees "no history for this
 * instrument", which is the same thing an empty chart looks like. politeFetch queues per host and
 * backs off; it learned POST because Hyperliquid's whole read API is one POST endpoint. */
export async function fetchHlCandles(
  coin: string, interval: string, startMs: number, endMs: number,
): Promise<HlCandle[]> {
  const res = await politeFetch(INFO_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'candleSnapshot', req: { coin, interval, startTime: startMs, endTime: endMs } }),
    absentOn: [],            // nothing here is a 404; every failure is worth retrying
  });
  if (!res) throw new Error('hyperliquid candleSnapshot: no response');
  const rows = (await res.json()) as HlCandle[];
  return Array.isArray(rows) ? rows : [];
}
