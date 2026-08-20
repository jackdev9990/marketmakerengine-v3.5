/**
 * The liquidation-map poller.
 *
 * Every tick it walks a slice of the leaderboard, reads those accounts' open positions, and folds
 * the union of everything it has seen recently into a per-coin map. It runs IN this server's
 * process with a plain Map as the cache: the HyperDiscipline original used Redis because it was
 * one service among several, and here there is exactly one process that both polls and serves.
 *
 * A ROLLING sweep rather than a full pass per tick. Reading every account every interval would be
 * thousands of requests a minute; reading a slice and keeping what was read means the map is
 * always complete-ish and the request rate is a constant you choose. An account not re-seen inside
 * the TTL falls out, so a closed position stops being drawn.
 *
 * Read-only throughout. Nothing here signs, and no key is needed.
 */

import { fetchLeaderboardAddresses, fetchMarks, fetchPositions } from './hl.js';
import { aggregateCoin, type LiqMap, type WhalePosition } from './aggregate.js';
import { archive } from './archive.js';

/** A cached position keeps its COIN: the aggregator is fed one coin at a time, but the cache
 *  holds every coin an account is in and has to group them again each tick. */
type CachedPosition = WhalePosition & { coin: string };

const CFG = {
  /**
   * How many accounts to hold in the sweep.
   *
   * Four hundred was far too few, and the reason is a selection effect rather than a sample size:
   * the top of the leaderboard is the accounts with the most equity, and those run the LEAST
   * leverage. Their liquidation prices sit thirty to seventy per cent away, which is off the
   * screen at any zoom anyone charts at. The levels that matter - the ones price can actually
   * reach this week - belong to smaller, more leveraged accounts further down the board.
   *
   * Three thousand at forty per tick is a full sweep every twelve minutes at four requests a
   * second, which is inside Hyperliquid's per-IP budget and cheap for a dataset that changes when
   * positions change rather than continuously.
   */
  whales: Number(process.env.LIQMAP_WHALES ?? 3000),
  /** Accounts read per tick. whales/chunk ticks makes one full sweep. */
  chunk: Number(process.env.LIQMAP_CHUNK ?? 40),
  intervalMs: Number(process.env.LIQMAP_INTERVAL_MS ?? 10_000),
  concurrency: Number(process.env.LIQMAP_CONCURRENCY ?? 8),
  /**
   * Drop an account's positions if it has not been re-read within this.
   *
   * It MUST exceed one full sweep or the map eats its own tail: accounts read at the start of a
   * cycle would expire before the cursor came back to them, and the map would only ever hold the
   * slice read most recently. Ninety minutes against a twelve-minute sweep leaves room for the
   * sweep to slow down without the map thinning out.
   */
  positionTtlMs: Number(process.env.LIQMAP_POSITION_TTL_MS ?? 90 * 60_000),
  leaderboardRefreshMs: Number(process.env.LIQMAP_LEADERBOARD_MS ?? 30 * 60_000),
  /** HIP-3 builder DEXs to include. `xyz` is the stocks and commodities dex. */
  dexes: String(process.env.LIQMAP_DEXES ?? 'xyz').split(',').map((s) => s.trim()).filter(Boolean),
};

const maps = new Map<string, LiqMap>();
const posByAddr = new Map<string, { positions: CachedPosition[]; at: number }>();
let addresses: string[] = [];
let addressesAt = 0;
let cursor = 0;
let started = false;
let lastTickAt = 0;
let lastError = '';
let lastArchived = 0;

/** Run `jobs` with a bounded number in flight, because HL rate-limits per IP. */
async function pool<T>(items: T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      if (item === undefined) return;
      try {
        await run(item);
      } catch {
        /* one account failing is not a tick failing */
      }
    }
  });
  await Promise.all(workers);
}

async function tick(): Promise<void> {
  const now = Date.now();

  if (!addresses.length || now - addressesAt > CFG.leaderboardRefreshMs) {
    try {
      addresses = await fetchLeaderboardAddresses(CFG.whales);
      addressesAt = now;
    } catch (e) {
      lastError = `leaderboard: ${(e as Error).message}`;
      if (!addresses.length) return;
    }
  }
  if (!addresses.length) return;

  const chunk: string[] = [];
  for (let i = 0; i < CFG.chunk && i < addresses.length; i++) {
    const a = addresses[cursor % addresses.length];
    if (a) chunk.push(a);
    cursor++;
  }

  const [marks] = await Promise.all([
    fetchMarks(CFG.dexes).catch(() => new Map<string, number>()),
    pool(chunk, CFG.concurrency, async (addr) => {
      const raw = await fetchPositions(addr, CFG.dexes);
      posByAddr.set(addr, {
        at: Date.now(),
        positions: raw.map((p) => ({
          address: addr,
          coin: p.coin,
          szi: p.szi,
          liqPx: p.liqPx,
          notional: p.notional,
          leverage: p.leverage,
        })),
      });
    }),
  ]);

  // Evict what has gone stale or dropped off the board, or a closed position is drawn for ever.
  const live = new Set(addresses);
  for (const [addr, e] of posByAddr) {
    if (now - e.at > CFG.positionTtlMs || !live.has(addr)) posByAddr.delete(addr);
  }

  const byCoin = new Map<string, CachedPosition[]>();
  for (const e of posByAddr.values()) {
    for (const p of e.positions) {
      const arr = byCoin.get(p.coin);
      if (arr) arr.push(p);
      else byCoin.set(p.coin, [p]);
    }
  }

  let archived = 0;
  for (const [coin, positions] of byCoin) {
    const map = aggregateCoin(coin, marks.get(coin) ?? null, positions, now);
    if (!map.buckets.length) continue;
    maps.set(coin, map);
    /* Appended on its own cadence, not this one. The archive decides whether a snapshot is due
       and whether the coin is big enough to be worth keeping; the poller just offers it. */
    if (archive(map, now)) archived++;
  }
  lastArchived = archived;
  lastTickAt = now;
  lastError = '';
}

/** Start the poller. Idempotent, and it never lets one bad tick stop the loop. */
export function startLiqmap(): void {
  if (started) return;
  started = true;
  let inFlight = false;
  const run = async () => {
    if (inFlight) return;      // a slow tick must not stack on the next one
    inFlight = true;
    try {
      await tick();
    } catch (e) {
      lastError = (e as Error).message;
    } finally {
      inFlight = false;
    }
  };
  void run();
  const t = setInterval(run, CFG.intervalMs);
  // Never hold the process open for this: it is a cache, not the product.
  if (typeof t.unref === 'function') t.unref();
}

export const liqmapCoins = (): string[] => [...maps.keys()].sort();
export const liqmapFor = (coin: string): LiqMap | null => maps.get(coin) ?? null;

/** What the sweep is doing, so a client can say "still filling" rather than "no data". */
export function liqmapStatus() {
  return {
    running: started,
    coins: maps.size,
    accountsCached: posByAddr.size,
    accountsKnown: addresses.length,
    sweepPct: addresses.length ? Math.round(((cursor % addresses.length) / addresses.length) * 100) : 0,
    lastTickAt,
    lastError,
    archivedLastTick: lastArchived,
    dexes: CFG.dexes,
  };
}
