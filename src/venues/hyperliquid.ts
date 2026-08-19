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
    const snap = await fetchBook(p.coin);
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

async function fetchBook(coin: string): Promise<RawSnap | null> {
  const res = await fetch(INFO_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'l2Book', coin }),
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
  const m = new Map<number, [number, number]>();
  for (const [px, sz] of s.bids) {
    const b = Math.floor(px / step) * step;
    if (b < lo || b > hi) continue;
    let e = m.get(b);
    if (!e) {
      e = [0, 0];
      m.set(b, e);
    }
    e[0] += sz;
  }
  for (const [px, sz] of s.asks) {
    const b = Math.floor(px / step) * step;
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
  return { ts: s.ts, mid: s.mid, bins };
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
