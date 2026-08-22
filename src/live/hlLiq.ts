/* Hyperliquid liquidations, with the wallet that took them.
 *
 * I told Gustav once that Hyperliquid publishes no liquidation feed. That was wrong, and the way it
 * is wrong is worth writing down so nobody re-derives it.
 *
 * There is no global liquidation subscription. What there IS:
 *
 *   - Every fill in `userFills` carries a `liquidation` object when it was forced:
 *     { liquidatedUser, markPx, method }. `method` is almost always "market" - the position is
 *     closed against the open book - and only rarely "backstop".
 *   - The PUBLIC `trades` stream carries `users: [addr, addr]` - both counterparties of every
 *     single trade.
 *
 * And three things that look like answers and are not:
 *
 *   - The HLP vault address has no fills at all. The liquidator address has fills, but only two
 *     liquidations in two thousand over three months, because backstop is the rare path. Neither
 *     is a global feed.
 *   - `userFills` over the WebSocket is capped at FIFTEEN users per connection ("Cannot track
 *     more than 15 total users"), so per-address streaming cannot cover a real universe.
 *
 * So the shape is: watch the public tape for trades big enough to matter, take the two addresses
 * it hands us, and ask each one - once, cached - whether that fill was forced. Measured over a
 * minute across twenty coins: 2254 trades, 19 of them at or above $50K, 18 distinct addresses.
 * Eighteen lookups a minute is nothing against the rate budget, and it gets the victim's address,
 * which is the part that makes a row worth clicking.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const WS_URL = 'wss://api.hyperliquid.xyz/ws';
const INFO_URL = 'https://api.hyperliquid.xyz/info';

/* A trade has to be worth a lookup. Liquidations arrive as one or more fills, and a big one is
   often split, so this sits well below the feed's own display floor - the cost of looking is one
   cached request, the cost of not looking is a missed cascade. */
const PROBE_USD = Number(process.env.HL_LIQ_PROBE_USD ?? 15_000);
/* A voluntary close has to be BIG to be interesting - a liquidation at fifty thousand is news
   because it was forced, while a fifty-thousand-dollar exit is a Tuesday. The reference publishes
   these in the millions, so that is where this sits. */
const CLOSE_USD = Number(process.env.HL_CLOSE_USD ?? 1_000_000);

/* SIZE IS NOT THE ONLY TELL, AND ON ITS OWN IT MISSES THE BIG ONES.
 *
 * A forced close is worked through the book in pieces, and the pieces can all be small: the HYPE
 * liquidation measured at $182,475 arrived as 136 fills whose LARGEST was nine thousand dollars.
 * Nothing in it would ever have tripped a fifteen-thousand-dollar probe threshold, so the whole
 * event was invisible - a detector that only looks at large trades is blind to precisely the
 * cascades worth reporting.
 *
 * The other tell is FREQUENCY. Measured over ninety seconds across twenty coins: 3,687 trades,
 * 811 distinct addresses, 93 of them printing something over $15K - but 47 addresses traded
 * twenty-plus times without ever printing one. A wallet hitting the tape twenty-five times in
 * half a minute is either a market maker, which the cache answers once and forgets, or someone
 * being taken apart. */
const BUSY_TRADES = Number(process.env.HL_BUSY_TRADES ?? 25);
const BUSY_WINDOW_MS = 30_000;
const busy = new Map<string, number>();
let busyResetAt = 0;
/* An address is asked about at most this often. A cascade hits the same wallet repeatedly and
   there is no sense asking twice for fills we already hold. */
const ADDR_TTL_MS = 20_000;
/* A hard ceiling on outbound lookups, so a violent minute cannot spend the whole rate budget.
   Measured need is ~18/min; this leaves headroom without ever running away. */
const MAX_LOOKUPS_PER_MIN = 90;
const EMIT_MS = 500;
const KEEP = 600;
const SEEN_MAX = 20_000;

export interface HlLiquidation {
  ts: number;
  coin: string;
  price: number;
  size: number;
  usd: number;
  /** the side that was liquidated: a long being force-closed prints as an aggressive sell */
  side: 'long' | 'short';
  /** the wallet that took it - the whole point of sourcing this from Hyperliquid */
  address: string;
  method: string;
  /* A forced exit and a chosen one are different events and the feed says which. The reference
     channel prints both - "Liquidated Long" and "trader closed $9.32M long, realizing +$2.03M" -
     and they come off the same fills, so reading only one of them left half the story inside a
     response we had already paid for. */
  kind?: 'liq' | 'close';
  /** realised PnL, on a close */
  pnl?: number;
}

type Listener = (batch: HlLiquidation[]) => void;

const listeners = new Set<Listener>();
const recent: HlLiquidation[] = [];
let pending: HlLiquidation[] = [];
let emitTimer: NodeJS.Timeout | null = null;

/** tid of every liquidation fill already emitted - the same fill reaches us from both sides. */
const seenFills = new Set<string>();
const askedAt = new Map<string, number>();
let lookupsThisMinute = 0;
let minuteStartedAt = 0;
let started = false;
let ws: WebSocket | null = null;
let retry = 0;
const status = { coins: 0, trades: 0, probes: 0, lookups: 0, found: 0, errors: 0, connected: false };

const filePath = (coin: string, date: string) => `data/rekt/hyperliquid/${coin}/${date}.ndjson`;

function record(liq: HlLiquidation): void {
  const date = new Date(liq.ts).toISOString().slice(0, 10);
  const path = filePath(liq.coin, date);
  try {
    if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, JSON.stringify(liq) + '\n');
  } catch {
    /* a full disk must not take the feed down */
  }
}

/** Read a recorded day back. [] for a day nobody was listening on, which is honest. */
export function hlLiqHistory(coin: string, date: string): HlLiquidation[] {
  const path = filePath(coin, date);
  if (!existsSync(path)) return [];
  try {
    return readFileSync(path, 'utf8').split('\n').filter(Boolean)
      .map((l) => JSON.parse(l) as HlLiquidation);
  } catch {
    return [];
  }
}

export const hlLiqStatus = () => ({ ...status, recent: recent.length });

function flush(): void {
  if (!pending.length) return;
  const batch = pending;
  pending = [];
  for (const fn of listeners) {
    try { fn(batch); } catch { /* one bad listener must not stop the others */ }
  }
}

/* ONE LIQUIDATION IS MANY FILLS.
 *
 * A forced close is worked through the book, so it arrives as a burst of fills against the same
 * wallet and coin - one HYPE liquidation measured here was 136 of them, from $30 to $9,000,
 * totalling $903,850 within the same second. Emitting those raw would print a hundred and
 * thirty-six rows of noise and hide the one event that actually happened; only two of them even
 * cleared the feed's floor on their own.
 *
 * So fills are gathered per wallet-coin-side and released once the burst stops. The price is
 * volume-weighted, because that is the price the position actually closed at, and the timestamp
 * is the last fill's - the moment it finished. This is what the channels publish: one line, one
 * notional, one price.
 */
const BURST_MS = 2500;
interface Burst { liq: HlLiquidation; notional: number; timer: NodeJS.Timeout }
const bursts = new Map<string, Burst>();

function collect(f: HlLiquidation): void {
  const key = `${f.address}|${f.coin}|${f.side}`;
  const held = bursts.get(key);
  if (held) {
    clearTimeout(held.timer);
    held.liq.size += f.size;
    held.notional += f.usd;
    held.liq.usd = held.notional;
    if (f.kind === 'close') held.liq.pnl = (held.liq.pnl ?? 0) + (f.pnl ?? 0);
    /* volume-weighted: the price the whole position came off at, not the last shred of it */
    held.liq.price = held.liq.size > 0 ? held.notional / held.liq.size : f.price;
    held.liq.ts = Math.max(held.liq.ts, f.ts);
    held.timer = setTimeout(() => { bursts.delete(key); release(held.liq); }, BURST_MS);
    held.timer.unref?.();
    return;
  }
  const liq: HlLiquidation = { ...f };
  const timer = setTimeout(() => { bursts.delete(key); release(liq); }, BURST_MS);
  timer.unref?.();
  bursts.set(key, { liq, notional: f.usd, timer });
}

/* The floor applies to the WHOLE event, not to its pieces. A close is worked through the book the
   same way a liquidation is, so judging each fill would drop a five-million-dollar exit for having
   arrived in forty parts. */
function release(liq: HlLiquidation): void {
  if (liq.kind === 'close' && liq.usd < CLOSE_USD) return;
  push(liq);
}

function push(liq: HlLiquidation): void {
  recent.push(liq);
  if (recent.length > KEEP) recent.splice(0, recent.length - KEEP);
  pending.push(liq);
  record(liq);
  status.found++;
  if (!emitTimer) {
    emitTimer = setInterval(() => {
      if (!pending.length) return;
      flush();
    }, EMIT_MS);
    emitTimer.unref?.();
  }
}

/* `dir` on a forced fill reads "Close Long" / "Close Short" for the market path and
   "Liquidated Isolated Short" for the backstop one. Both name the side that was HELD, which is the
   side that got liquidated - the direction of the resulting print is the opposite of it. */
function sideOf(dir: string, side: string): 'long' | 'short' {
  const d = String(dir).toLowerCase();
  if (d.includes('long')) return 'long';
  if (d.includes('short')) return 'short';
  return side === 'A' ? 'long' : 'short';
}

/* ASK ABOUT A WINDOW, NOT A LIFETIME.
 *
 * `userFills` returns the last two thousand fills - 662 KB per address, half a second to a
 * second each. At the measured rate that is ninety megabytes an hour of mostly ancient history,
 * and firing them concurrently is what produced a quarter of the probes erroring. `userFillsByTime`
 * with a three-minute floor answers the same question in about 1.3 KB: five hundred times smaller,
 * and it cannot contain anything we have already seen. */
const FILL_WINDOW_MS = 180_000;

/* Lookups run through a short queue rather than all at once. Twenty large trades can land in the
 * same second and each carries two addresses; forty simultaneous requests is what the endpoint
 * refused, not the volume itself. */
const queue: string[] = [];
const queued = new Set<string>();
let running = 0;
const CONCURRENCY = 3;

/* Spaced, not just capped. Adding the frequency trigger doubled the probe rate and errors came
   back - not because the total is too high (fifty-five lookups a minute against a budget of
   ninety) but because they arrive in bursts: a cascade names the same dozen wallets in the same
   second. A minimum gap between requests smooths the burst without dropping any of it. */
const MIN_GAP_MS = 120;
let lastSentAt = 0;

function pump(): void {
  while (running < CONCURRENCY && queue.length) {
    const wait = Math.max(0, lastSentAt + MIN_GAP_MS - Date.now());
    if (wait > 0) {
      setTimeout(pump, wait).unref?.();
      return;
    }
    const addr = queue.shift()!;
    queued.delete(addr);
    lastSentAt = Date.now();
    running++;
    void lookup(addr).finally(() => { running--; pump(); });
  }
}

/** Ask about this address soon, at most once per TTL, without blocking the socket. */
function enqueue(address: string): void {
  const now = Date.now();
  if (now - minuteStartedAt > 60_000) { minuteStartedAt = now; lookupsThisMinute = 0; }
  if (lookupsThisMinute >= MAX_LOOKUPS_PER_MIN) return;
  const last = askedAt.get(address) ?? 0;
  if (now - last < ADDR_TTL_MS) return;
  if (queued.has(address)) return;
  askedAt.set(address, now);
  if (askedAt.size > 5000) {
    for (const [k, t] of askedAt) { if (now - t > ADDR_TTL_MS * 4) askedAt.delete(k); }
  }
  lookupsThisMinute++;
  queued.add(address);
  queue.push(address);
  pump();
}

async function lookup(address: string): Promise<void> {
  status.lookups++;
  try {
    const res = await fetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'userFillsByTime', user: address, startTime: Date.now() - FILL_WINDOW_MS }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) { status.errors++; return; }
    const fills = await res.json() as Array<Record<string, any>>;
    if (!Array.isArray(fills)) return;
    for (const f of fills) {
      if (!f?.liquidation) {
        /* A voluntary close, out of the same response. `dir` names it, `closedPnl` prices it. */
        const dir = String(f?.dir ?? '');
        if (!/^Close /i.test(dir)) continue;
        const ts2 = Number(f.time);
        if (!Number.isFinite(ts2) || ts2 < startedAt) continue;
        const tid2 = String(f.tid ?? `${f.hash}:${f.oid}`);
        if (seenFills.has(tid2)) continue;
        seenFills.add(tid2);
        const px2 = Number(f.px);
        const sz2 = Math.abs(Number(f.sz));
        if (!Number.isFinite(px2) || !Number.isFinite(sz2) || sz2 <= 0) continue;
        collect({
          ts: ts2,
          coin: String(f.coin),
          price: px2,
          size: sz2,
          usd: px2 * sz2,
          side: sideOf(dir, String(f.side ?? '')),
          address: address.toLowerCase(),
          method: 'close',
          kind: 'close',
          pnl: Number(f.closedPnl) || 0,
        });
        continue;
      }
      const tid = String(f.tid ?? `${f.hash}:${f.oid}`);
      if (seenFills.has(tid)) continue;
      /* Only the fill's OWN victim. The same tid reaches us from the counterparty too, and
         attributing it to whoever we happened to ask first would name the wrong wallet. */
      const victim = String(f.liquidation.liquidatedUser ?? '').toLowerCase();
      if (victim !== address.toLowerCase()) continue;
      const ts = Number(f.time);
      /* Only what happened since we started watching. userFills reaches back two thousand fills;
         replaying a wallet's whole history into a live feed the first time we see it would print
         a month of old liquidations as if they had just happened. */
      if (!Number.isFinite(ts) || ts < startedAt) continue;
      seenFills.add(tid);
      if (seenFills.size > SEEN_MAX) {
        let n = 0;
        for (const k of seenFills) { seenFills.delete(k); if (++n >= SEEN_MAX / 2) break; }
      }
      const price = Number(f.px);
      const size = Math.abs(Number(f.sz));
      if (!Number.isFinite(price) || !Number.isFinite(size) || size <= 0) continue;
      collect({
        ts,
        coin: String(f.coin),
        price,
        size,
        usd: price * size,
        side: sideOf(String(f.dir ?? ''), String(f.side ?? '')),
        address: victim,
        method: String(f.liquidation.method ?? 'market'),
        kind: 'liq',
      });
    }
  } catch {
    status.errors++;
  }
}

let startedAt = 0;

/** The coins worth watching: the busiest, since a trade has to be large to be worth a lookup. */
async function topCoins(limit: number): Promise<string[]> {
  try {
    const res = await fetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
      signal: AbortSignal.timeout(20_000),
    });
    const [meta, ctxs] = await res.json() as [{ universe: Array<{ name: string }> }, Array<Record<string, any>>];
    const rows = (meta?.universe ?? []).map((u, i) => ({
      name: u.name,
      vol: Number(ctxs?.[i]?.dayNtlVlm ?? 0),
    }));
    return rows.filter((r) => r.name && Number.isFinite(r.vol))
      .sort((a, b) => b.vol - a.vol).slice(0, limit).map((r) => r.name);
  } catch {
    return ['BTC', 'ETH', 'SOL', 'HYPE', 'XRP', 'DOGE', 'PUMP', 'TRUMP', 'ZEC', 'SUI'];
  }
}

function connect(coins: string[]): void {
  ws = new WebSocket(WS_URL);
  ws.addEventListener('open', () => {
    retry = 0;
    status.connected = true;
    for (const c of coins) {
      ws?.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: c } }));
    }
  });
  ws.addEventListener('message', (ev: MessageEvent) => {
    let msg: any;
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (msg?.channel !== 'trades' || !Array.isArray(msg.data)) return;
    const now = Date.now();
    if (now - busyResetAt > BUSY_WINDOW_MS) { busy.clear(); busyResetAt = now; }
    for (const t of msg.data) {
      status.trades++;
      const usd = Number(t.px) * Number(t.sz);
      const big = Number.isFinite(usd) && usd >= PROBE_USD;
      /* BOTH sides. Either one of them may be the wallet that was forced out. */
      for (const u of (t.users ?? [])) {
        if (typeof u !== 'string' || !/^0x[0-9a-f]{40}$/i.test(u)) continue;
        const addr = u.toLowerCase();
        const n = (busy.get(addr) ?? 0) + 1;
        busy.set(addr, n);
        if (big || n === BUSY_TRADES) {
          status.probes++;
          enqueue(addr);
        }
      }
    }
  });
  const bounce = () => {
    status.connected = false;
    try { ws?.close(); } catch { /* already gone */ }
    ws = null;
    const wait = Math.min(30_000, 1000 * 2 ** Math.min(retry++, 5));
    setTimeout(() => connect(coins), wait).unref?.();
  };
  ws.addEventListener('close', bounce);
  ws.addEventListener('error', bounce);
}

/** Start watching. Safe to call more than once. */
export async function startHlLiq(coinLimit = Number(process.env.HL_LIQ_COINS ?? 40)): Promise<void> {
  if (started) return;
  started = true;
  startedAt = Date.now();
  const coins = await topCoins(coinLimit);
  status.coins = coins.length;
  connect(coins);
}

/** Live prints, newest last. Returns an unsubscribe. */
export function subscribeHlLiq(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** What we already hold, for a joiner's seed. */
export function hlLiqRecent(limit = 120): HlLiquidation[] {
  return recent.slice(-limit);
}
