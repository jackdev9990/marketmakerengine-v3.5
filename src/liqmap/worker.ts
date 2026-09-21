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

import { fetchLeaderboardAddresses, fetchMarks, fetchPositions, fetchTriggerOrders, hlRateLimited, type RawStop } from './hl.js';
import { aggregateCoin, type LiqMap, type WhalePosition } from './aggregate.js';
import { aggregateStops, capToPosition, type StopMap, type StopOrder } from './stops.js';
import { archive } from './archive.js';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** A cached position keeps its COIN: the aggregator is fed one coin at a time, but the cache
 *  holds every coin an account is in and has to group them again each tick. */
type CachedPosition = WhalePosition & { coin: string };
/** Same shape of cache for the account's resting stops, which are read on the same visit. */
type CachedStop = RawStop & { address: string };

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
   * Three thousand at twenty-four per tick is a full sweep every twenty minutes at under three
   * requests a second - cheap for a dataset that changes when positions change rather than
   * continuously, and leaving room on the box's weight budget for the liquidation feed, which
   * spends a far heavier call and is the surface somebody is actually reading. See `chunk`.
   */
  /* SIX THOUSAND, cut to 2,500 in a panic at 05:40 and restored once the panic was diagnosed.
   *
   * The service was crash-looping on a V8 heap limit and this cache was the thing I had doubled
   * that night, so I halved it and then halved it again. It was not the cause: the fold of a single
   * day journal - binance-um ETHUSDT, 56MB and 1.4 million lines - was peaking at 392MB of heap on
   * its own, fifteen of them in a row at boot. That parse is streamed now and the ceiling is 680MB;
   * steady state is fifty. Attributing an outage to the last thing you touched is the cheapest
   * available theory and it was wrong.
   *
   * WHY SIX THOUSAND.
   *
   * The leaderboard carries 43,617 accounts. Three thousand reaches everyone worth $839K or more,
   * which on BTC is a hundred and eighty positions - against a reference that draws thousands. The
   * levels that were missing are not small: six thousand reaches $317K, and an account of that size
   * at ten times leverage is a three-million-dollar position sitting at a price this map was
   * drawing as empty.
   *
   * What it costs is the cycle: at forty accounts a tick, twenty-five minutes to walk them all
   * instead of twelve. That is inside the ninety-minute position TTL, and it is why the pass below
   * exists - the accounts standing near their liquidation price are re-read on their own clock, so
   * the levels price can actually reach stay fresh while the tail comes round slowly. */
  whales: Number(process.env.LIQMAP_WHALES ?? 6000),
  /**
   * Accounts read per tick. whales/chunk ticks makes one full sweep.
   *
   * CUT FROM FORTY, to give the budget to the liquidation feed, and the arithmetic is the whole
   * argument. Hyperliquid meters /info by weight per IP. This sweep spends a light call
   * (clearinghouseState) many times: forty every ten seconds is 240 a minute. The feed spends a
   * heavy one (userFillsByTime) rarely: its adaptive ceiling had settled at its FLOOR of thirty a
   * minute on production, with eleven hundred candidate lookups a minute turned away and the venue
   * still refusing - which is the two of them adding up to more than the box is allowed.
   *
   * Between the two, the feed is what somebody is reading. A liquidation it misses is gone; a
   * position this sweep reads twenty minutes late is a level that barely moved in the meantime -
   * the sweep's own header has always said it is background that can catch up on the next pass.
   *
   * Twenty-four is a full sweep every twenty minutes rather than twelve, still comfortably inside
   * the ninety-minute position TTL, and it hands back roughly a fifth of the box's weight. The
   * feed's ceiling is a control loop, so nothing here has to guess what to do with it - it will
   * find the new level by itself.
   */
  /* BACK TO FORTY, because the thing it was cut for stopped needing the budget.
   *
   * The memo above is the argument for twenty-four and every line of it was true at the time: the
   * feed spent a heavy call (userFillsByTime) and the two of us together were over what the box is
   * allowed. The feed now asks its question over a websocket subscription instead - free, and
   * eight times as often - see src/live/hlFillsWs.ts, so what it leaves on the /info budget is a
   * handful of confirmations a minute rather than thirty lookups.
   *
   * Forty every ten seconds is 240 light calls a minute, roughly 480 of the box's ~1200 weight,
   * and it halves the sweep to twelve minutes. That is the map's own freshness AND the feed's:
   * the wallets it reports as standing at their liquidation price are the ones the feed holds a
   * live subscription on. */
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
  /**
   * Read each swept account's resting stop orders as well as its positions.
   *
   * A second request per account would double the sweep's request rate, which is why it is not one:
   * the read is made only for an account that HOLDS a position. Measured across the board, that is
   * about a third of them, so the sweep goes from four requests a second to roughly five rather
   * than to eight.
   *
   * The gate is also the honest boundary of the dataset. A stop is placed to close something, so
   * the account holding one nearly always has the position it protects - but an account that is
   * FLAT and resting a stop-entry to get in is not covered here, and cannot be without reading
   * orders for every address on the board.
   */
  stops: String(process.env.LIQMAP_STOPS ?? 'on') !== 'off',
  /**
   * Skip the stop read for accounts whose whole book is smaller than this.
   *
   * Rate first: the sweep already runs at roughly eight requests a second against a per-IP budget
   * that is not far above it, and stops are a SECOND request per qualifying account. The floor is
   * what keeps the addition modest rather than proportional.
   *
   * But it costs nothing visible, which is the part worth stating. Reduce-only stops are capped at
   * the position they close, so an account holding twenty-five thousand dollars can contribute at
   * most twenty-five thousand dollars of resting stops - against panels whose top rows run to tens
   * of millions. Every row this drops would have sorted below the fold on every coin.
   */
  stopsMinUsd: Number(process.env.LIQMAP_STOPS_MIN_USD ?? 25_000),
  /**
   * THE LEVELS PEOPLE ACTUALLY LOOK AT, RE-READ ON THEIR OWN CLOCK.
   *
   * A stop is read when the rolling sweep reaches the account that holds it, which is once every
   * twelve minutes - so the biggest wall on the chart can be a wall that was cancelled eleven
   * minutes ago, and nothing in the picture says so. "It can still be old... doesn't really show
   * all data or wrong data."
   *
   * A full sweep cannot go faster; the budget is the budget. But the drawn levels are a handful of
   * accounts, and re-reading only those is cheap: six accounts every ninety seconds is four
   * requests a minute against a sweep that makes two hundred and forty. The stalest thing on the
   * chart becomes the smallest thing on it, which is the right way round.
   */
  hotStops: Number(process.env.LIQMAP_HOT_STOPS ?? 6),
  hotStopsMs: Number(process.env.LIQMAP_HOT_STOPS_MS ?? 90_000),
  /**
   * THE ACCOUNTS PRICE CAN ACTUALLY REACH, RE-READ ON THEIR OWN CLOCK.
   *
   * Widening the sweep to six thousand accounts doubled what the map can see and doubled how long
   * it takes to come round - and those two costs land on different rows. A level twenty per cent
   * away being twenty-five minutes old changes nothing; a level half a per cent away being
   * twenty-five minutes old is the map saying a wall is there when the position may already be
   * gone, at exactly the price a reader is watching.
   *
   * So the at-risk set - which every tick already computes for free - gets a pass of its own.
   * Forty accounts a minute at a light call is eighty of the box's weight, against a sweep that
   * spends four hundred and eighty.
   */
  hotAccounts: Number(process.env.LIQMAP_HOT_ACCOUNTS ?? 40),
  hotAccountsMs: Number(process.env.LIQMAP_HOT_ACCOUNTS_MS ?? 60_000),
};

const maps = new Map<string, LiqMap>();
const stopMaps = new Map<string, StopMap>();
const posByAddr = new Map<string, { positions: CachedPosition[]; stops?: CachedStop[]; at: number }>();

/* ACCOUNTS STANDING NEXT TO THE CLIFF.
 *
 * The sweep reads three thousand accounts' positions and every one of them carries the price the
 * venue will close it at. That is a list of who is about to be liquidated, and the liquidation
 * FEED - which cannot see a liquidation directly and has to spend a metered lookup guessing whom
 * to ask about - was not being told any of it.
 *
 * Rebuilt at the end of each tick, from marks and positions this tick already paid for, so it
 * costs no requests at all. Deliberately a plain set of addresses rather than the positions: the
 * feed's question is only "is this wallet worth a lookup", and handing it the book invites it to
 * start reasoning about a snapshot that is up to twelve minutes old.
 */
const NEAR_PCT = Number(process.env.LIQMAP_NEAR_PCT ?? 0.03);
let atRisk = new Set<string>();
/* The marks the last tick read. Kept because both readings above measure a position against the
   price NOW, and a tick's marks would otherwise be discarded the moment its maps were built. */
let lastMarks = new Map<string, number>();

/* Which accounts hold the stops that are actually drawn - the top few by resting notional,
   recomputed each tick from what the cache already holds, so it costs nothing to know. */
let hotStopAddrs: string[] = [];

/** Addresses holding a position within NEAR_PCT of its liquidation price. */
export const liqmapAtRisk = (): ReadonlySet<string> => atRisk;

/* WHO THIS INSTALL CONSIDERS A LARGE TRADER: the leaderboard's top accounts by value, which the
   sweep already refreshes and already pays for. It is exported because the deposit watcher needs
   exactly this question answered - see hlChain.ts. Lower-cased once here rather than at every
   comparison. */
let trackedLower = new Set<string>();
let trackedFrom: string[] = [];
export const liqmapTracked = (): ReadonlySet<string> => {
  if (addresses !== trackedFrom) {
    trackedFrom = addresses;
    trackedLower = new Set(addresses.map((a) => a.toLowerCase()));
  }
  return trackedLower;
};

/* THE WARNING BEFORE THE EVENT.
 *
 * The reference channel publishes these beside the liquidations themselves - "#BTC Imminent Short
 * Liquidation: $10.94M @ 0.9% away (liq: $77,887.36)" - and it is the more useful of the two,
 * because a liquidation is news and a position about to be liquidated is a thing you can trade
 * against. It costs nothing here: the sweep has already read the position and the mark.
 *
 * Tighter than the probe list. NEAR_PCT is three per cent, which is the right net for "spend a
 * lookup on this wallet"; announcing at three per cent would be a stream of warnings that mostly
 * never happen. One per cent and a million dollars is roughly where their own sample sits.
 */
export interface Imminent {
  address: string;
  coin: string;
  /** the side of the POSITION - a short liquidating is forced buying */
  side: 'long' | 'short';
  notional: number;
  /** the position size in COIN, from the venue. `notional` is this at the mark, so the size
   *  must never be divided back out of it at the liquidation price. */
  sz: number;
  liqPx: number;
  mark: number;
  /** fraction of the mark still to travel, 0.009 for their "0.9% away" */
  away: number;
}

/* Both measured off the reference channel over twenty days (255 warnings): nothing further than
   1.0% away was ever published, and the smallest was $2.14M. See tools/hyperdash-flows-thresholds.mjs. */
const IMMINENT_PCT = Number(process.env.LIQMAP_IMMINENT_PCT ?? 0.01);
const IMMINENT_USD = Number(process.env.LIQMAP_IMMINENT_USD ?? 2_000_000);

/** Positions close enough, and big enough, to be worth saying out loud. Biggest first. */
export function imminentLiquidations(): Imminent[] {
  const now = Date.now();
  const out: Imminent[] = [];
  for (const [addr, entry] of posByAddr) {
    if (now - entry.at > CFG.positionTtlMs) continue;
    for (const p of entry.positions) {
      if (!(p.notional >= IMMINENT_USD) || !(p.liqPx > 0)) continue;
      const mark = lastMarks.get(p.coin);
      if (!Number.isFinite(mark) || !mark) continue;
      const away = p.szi > 0 ? (mark - p.liqPx) / mark : (p.liqPx - mark) / mark;
      if (!(away >= 0) || away > IMMINENT_PCT) continue;
      out.push({
        address: addr, coin: p.coin, side: p.szi > 0 ? 'long' : 'short',
        notional: p.notional, sz: Math.abs(p.szi), liqPx: p.liqPx, mark, away,
      });
    }
  }
  return out.sort((a, b) => b.notional - a.notional);
}
let addresses: string[] = [];
let addressesAt = 0;
let cursor = 0;
let started = false;
let lastTickAt = 0;
let lastError = '';
let lastArchived = 0;

/* ------------------------------------------------------------- warm boot
 *
 * The sweep needs twelve minutes to read three thousand accounts, and this process restarts on
 * every deploy - which on a busy evening meant the map spent most of its life at 13% and the
 * status line read "14 accounts tracked" on a product whose point is the other 2,986. So the
 * position cache goes to disk: ONE rolling snapshot, overwritten in place (tmp + rename, never
 * half a file), reloaded on boot with the same TTL the live cache enforces. A snapshot cache is
 * not the per-wallet history the archive deliberately refuses to be - it holds only what the
 * next tick would rebuild anyway, just without the twelve-minute hole.
 */
const CACHE_PATH = 'data/liqmap/positions-cache.json';
let lastCacheSave = 0;

function saveCache(now: number, force = false): void {
  if (!force && now - lastCacheSave < 60_000) return;
  lastCacheSave = now;
  try {
    mkdirSync(dirname(CACHE_PATH), { recursive: true });
    /* A FOURTH element, appended. The reader destructures the first three positionally, so a
       snapshot written before stops existed still loads - it simply carries none, and the next
       sweep of that account fills them in. */
    /* ONLY THE ACCOUNTS THAT CARRY SOMETHING. Most of the leaderboard holds no position at the
       moment it is read, and an empty entry is pure weight - in the cache, in the JSON string this
       builds every minute, and in the heap that string is allocated from. The sweep re-reads an
       account it has no record of exactly as it would one it had recorded as empty. */
    const entries = [...posByAddr.entries()]
      .filter(([, e]) => (e.positions?.length ?? 0) > 0 || (e.stops?.length ?? 0) > 0)
      .map(([addr, e]) => [addr, e.at, e.positions, e.stops ?? []]);
    /* THE CURSOR TRAVELS WITH THE CACHE, and without it a restart is not a pause - it is a rewind.
     *
     * The sweep walks the leaderboard in slices and the cursor is where it has got to. Restarting
     * put it back to zero, which cost nothing while a full pass took twelve minutes and the box was
     * restarted rarely. At six thousand accounts a pass is twenty-five minutes, and on an evening
     * of deploys every few minutes the cursor never reached the second half of the list at all: the
     * map re-read the same wealthy accounts over and over and the tail was never visited once.
     * Observed as accountsCached sitting at 2,565 of 6,000 for an hour. */
    writeFileSync(CACHE_PATH + '.tmp', JSON.stringify({ addresses, addressesAt, entries, cursor }));
    renameSync(CACHE_PATH + '.tmp', CACHE_PATH);
  } catch {
    /* a cache that fails to save is the pre-cache world, not an error worth a tick */
  }
}

function loadCache(): void {
  try {
    if (!existsSync(CACHE_PATH)) return;
    const raw = JSON.parse(readFileSync(CACHE_PATH, 'utf8')) as {
      addresses?: string[]; addressesAt?: number; cursor?: number;
      entries?: Array<[string, number, CachedPosition[], CachedStop[]?]>;
    };
    const now = Date.now();
    if (Array.isArray(raw.addresses) && raw.addresses.length) {
      addresses = raw.addresses;
      addressesAt = Number(raw.addressesAt) || 0;
      /* Resume where the last run stopped. Bounded by the list it is indexing, because the list can
         be shorter than it was - a leaderboard refresh, or a smaller LIQMAP_WHALES. */
      const at = Number(raw.cursor);
      if (Number.isFinite(at) && at >= 0) cursor = Math.floor(at) % Math.max(1, addresses.length);
    }
    for (const [addr, at, positions, stops] of raw.entries ?? []) {
      if (now - at > CFG.positionTtlMs) continue;
      if (!Array.isArray(positions)) continue;
      posByAddr.set(addr, { at, positions, stops: Array.isArray(stops) ? stops : undefined });
    }
  } catch {
    /* a corrupt cache is one sweep of patience, same as no cache */
  }
}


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
  /* STAND DOWN WHILE THE VENUE IS REFUSING.
   *
   * This sweep is background: a tick skipped costs a slightly older map, and the cursor simply
   * resumes where it was. The liquidation feed is not background - somebody is reading it - and it
   * shares one per-IP budget with this. Yielding the tick is how the reading surface gets its
   * requests through. */
  if (hlRateLimited()) { lastError = 'rate limited, tick skipped'; return; }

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

  /* THE MARKS THE LAST GOOD TICK READ. fetchMarks is wrapped in a catch that answers an EMPTY
     map, and one refused read (rate limit, timeout) used to flow through the whole tick as
     mark:null for every coin - which not only mis-measured every distance, it switched the
     aggregate's own sanity filter OFF (a px is only checked against a mark that exists), so
     garbage liquidation prices - 0, $55 billion - rode straight into the buckets. A tick whose
     mark read came back empty therefore borrows the last good marks instead, and lastMarks is
     only replaced by a read that actually saw something. */
  const [marksRead] = await Promise.all([
    fetchMarks(CFG.dexes, true).catch(() => new Map<string, number>()),
    pool(chunk, CFG.concurrency, async (addr) => {
      const raw = await fetchPositions(addr, CFG.dexes, true);
      /* Only an account that holds something is asked for its stops - see CFG.stops. A failure
         here must not cost the positions already read, which are the map's whole point, so the
         stop read is isolated and an account simply carries no stops this round. */
      let stops: CachedStop[] | undefined;
      const bookUsd = raw.reduce((n, p) => n + (Number.isFinite(p.notional) ? p.notional : 0), 0);
      if (CFG.stops && raw.length && bookUsd >= CFG.stopsMinUsd) {
        try {
          stops = (await fetchTriggerOrders(addr, true)).map((s) => ({ ...s, address: addr }));
        } catch {
          /* one account's orders failing is not a tick failing, nor a position lost */
        }
      }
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
        stops,
      });
    }),
  ]);
  /* A mark read that saw nothing is not a market with no marks - it is a read that failed. The
     last good read answers for this tick (see the note above); `marks` stays the name every
     consumer below already reads. */
  const marks = marksRead.size ? marksRead : lastMarks;

  // Evict what has gone stale or dropped off the board, or a closed position is drawn for ever.
  const live = new Set(addresses);
  for (const [addr, e] of posByAddr) {
    if (now - e.at > CFG.positionTtlMs || !live.has(addr)) posByAddr.delete(addr);
  }

  const byCoin = new Map<string, CachedPosition[]>();
  const stopsByCoin = new Map<string, StopOrder[]>();
  for (const e of posByAddr.values()) {
    for (const p of e.positions) {
      const arr = byCoin.get(p.coin);
      if (arr) arr.push(p);
      else byCoin.set(p.coin, [p]);
    }
    /* CAPPED PER WALLET PER COIN, against the position read on the same visit.
     *
     * A reduce-only stop cannot put more through the book than the position it closes, and traders
     * ladder far more than they hold - one account was long 370 BTC behind 2,189 BTC of stops. The
     * position and the stops come from the same account entry and the same sweep, so they are
     * consistent with each other, which is the only reason this can be done accurately here. */
    if (e.stops?.length) {
      const szByCoin = new Map<string, number>();
      for (const p of e.positions) szByCoin.set(p.coin, (szByCoin.get(p.coin) ?? 0) + p.szi);
      const byCoinForWallet = new Map<string, StopOrder[]>();
      for (const s of e.stops) {
        /* Notional is computed HERE, from the trigger price, rather than being carried: it is the
           size that would hit the book if the level arms, which is the only number the panel shows. */
        const row: StopOrder = { ...s, notional: s.sz * s.triggerPx };
        const arr = byCoinForWallet.get(s.coin);
        if (arr) arr.push(row);
        else byCoinForWallet.set(s.coin, [row]);
      }
      for (const [coin, rows] of byCoinForWallet) {
        for (const row of capToPosition(rows, szByCoin.get(coin) ?? 0)) {
          const arr = stopsByCoin.get(coin);
          if (arr) arr.push(row);
          else stopsByCoin.set(coin, [row]);
        }
      }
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

  /* Stops are their own map per coin, rebuilt from the same cache on the same tick. A coin whose
     stops have all been cancelled must lose its map rather than keep the last one it had, so the
     stale entries go - the liq map above is spared this only because a coin with no positions
     stops appearing in byCoin at all, whereas a coin can very well have positions and no stops. */
  for (const [coin, orders] of stopsByCoin) {
    const map = aggregateStops(coin, marks.get(coin) ?? null, orders, now);
    if (map.buckets.length) stopMaps.set(coin, map);
    else stopMaps.delete(coin);
  }
  for (const coin of [...stopMaps.keys()]) if (!stopsByCoin.has(coin)) stopMaps.delete(coin);
  /* WHOSE STOPS ARE ON THE CHART. Ranked by resting notional across every coin, because the
     refresher below is about the levels a reader is looking at rather than about any one market. */
  const stopWeight = new Map<string, number>();
  for (const [addr, entry] of posByAddr) {
    for (const st of entry.stops ?? []) {
      const usd = Math.abs(Number(st.sz) || 0) * (Number(st.triggerPx) || 0);
      if (usd > 0) stopWeight.set(addr, (stopWeight.get(addr) ?? 0) + usd);
    }
  }
  hotStopAddrs = [...stopWeight.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(0, CFG.hotStops))
    .map(([addr]) => addr);
  /* Who is close, recomputed from what this tick already read. A position counts when the mark
     has come within NEAR_PCT of its liquidation price on the side that would trigger it: a long
     is in danger from BELOW, a short from above, and treating the distance as an absolute would
     put every short on the list every time price fell. */
  const near = new Set<string>();
  for (const [addr, entry] of posByAddr) {
    if (now - entry.at > CFG.positionTtlMs) continue;
    for (const p of entry.positions) {
      const mark = marks.get(p.coin);
      if (!Number.isFinite(mark) || !mark || !(p.liqPx > 0)) continue;
      const away = p.szi > 0 ? (mark - p.liqPx) / mark : (p.liqPx - mark) / mark;
      if (away >= 0 && away <= NEAR_PCT) { near.add(addr); break; }
    }
  }
  atRisk = near;
  /* Only a read that actually saw something replaces the fallback - an empty answer must not
     wipe the marks the next failed tick will need. */
  if (marksRead.size) lastMarks = marksRead;

  lastArchived = archived;
  lastTickAt = now;
  lastError = '';
  saveCache(now);
}

/** Start the poller. Idempotent, and it never lets one bad tick stop the loop. */
export function startLiqmap(): void {
  if (started) return;
  started = true;
  loadCache();
  /* systemd sends TERM on every deploy; the tail of the sweep since the last rolling save is
     still only in memory, and this is the one moment it can be kept. */
  process.once('SIGTERM', () => saveCache(Date.now(), true));
  process.once('SIGINT', () => saveCache(Date.now(), true));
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

  /* THE BIGGEST WALLS, RE-READ ON THEIR OWN CLOCK - see CFG.hotStops. The rolling sweep cannot go
     faster than the budget allows, but the levels anybody is actually looking at are a handful of
     accounts, and asking those again is four requests a minute. A cancelled wall disappears in
     ninety seconds instead of in twelve minutes. */
  /* The near-the-money accounts, re-read while the rolling sweep is elsewhere. Positions only -
     their stops ride on the hot-stop pass above. */
  let freshening = false;
  const hotPos = setInterval(() => {
    if (!CFG.hotAccounts || freshening) return;
    const near = [...atRisk].slice(0, CFG.hotAccounts);
    if (!near.length) return;
    freshening = true;
    void (async () => {
      try {
        await pool(near, CFG.concurrency, async (addr) => {
          const entry = posByAddr.get(addr);
          if (!entry) return;
          try {
            const raw = await fetchPositions(addr, CFG.dexes, true);
            entry.at = Date.now();
            entry.positions = raw.map((p) => ({
              address: addr,
              coin: p.coin,
              szi: p.szi,
              liqPx: p.liqPx,
              notional: p.notional,
              leverage: p.leverage,
            }));
          } catch {
            /* one account refusing leaves its last reading in place, which is the honest fallback */
          }
        });
      } finally {
        freshening = false;
      }
    })();
  }, CFG.hotAccountsMs);
  if (typeof hotPos.unref === 'function') hotPos.unref();

  const hot = setInterval(() => {
    if (!CFG.stops || !hotStopAddrs.length || refreshing) return;
    refreshing = true;
    void (async () => {
      try {
        for (const addr of hotStopAddrs) {
          const entry = posByAddr.get(addr);
          if (!entry) continue;
          try {
            entry.stops = (await fetchTriggerOrders(addr, true)).map((x) => ({ ...x, address: addr }));
          } catch {
            /* one account refusing is not a reason to drop what the sweep already read */
          }
        }
      } finally {
        refreshing = false;
      }
    })();
  }, CFG.hotStopsMs);
  if (typeof hot.unref === 'function') hot.unref();
}

/** One hot-stop pass at a time: the interval is shorter than a slow pass can take. */
let refreshing = false;

/* Ordered by what is actually at stake, not by name.
 *
 * Alphabetical put 0G, 2Z, AAVE and ACE in front of BTC, ETH and SOL, so the first twelve chips
 * on the map were mostly tickers nobody came looking for and the coins people open this page FOR
 * were behind a search. Total liquidation notional is the honest measure of which map is worth
 * showing first, and it is already in memory. Ties fall back to the name so the order is stable. */
const coinWeight = (coin: string): number => {
  const m = maps.get(coin);
  if (!m || !Array.isArray(m.buckets)) return 0;
  let n = 0;
  for (const b of m.buckets) n += (b.longNotional || 0) + (b.shortNotional || 0);
  return n;
};

export const liqmapCoins = (): string[] =>
  [...maps.keys()].sort((a, b) => (coinWeight(b) - coinWeight(a)) || a.localeCompare(b));

/* WHAT EACH MARKET IS WORTH, for the picker.
 *
 * The list was already ordered by this and the number itself was thrown away, so a reader choosing
 * between forty markets got a ranking with no scale on it - ZEC above SUI tells you nothing about
 * whether either has anything on it. It is the sum the ordering is computed from, so publishing it
 * costs one pass over maps that are already in memory. */
export const liqmapTotals = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const coin of maps.keys()) out[coin] = Math.round(coinWeight(coin));
  return out;
};
export const liqmapFor = (coin: string): LiqMap | null => maps.get(coin) ?? null;

/* The stop maps, ordered the same way and for the same reason - by what is at stake rather than by
   name. Far fewer coins carry stops than carry positions, so this list is its own. */
export const stopCoins = (): string[] => {
  const weight = (coin: string): number => {
    const m = stopMaps.get(coin);
    return m ? m.buy.notional + m.sell.notional : 0;
  };
  return [...stopMaps.keys()].sort((a, b) => (weight(b) - weight(a)) || a.localeCompare(b));
};
export const stopsFor = (coin: string): StopMap | null => stopMaps.get(coin) ?? null;

/** What the sweep is doing, so a client can say "still filling" rather than "no data". */
export const liqmapAtRiskCount = (): number => atRisk.size;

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
    /* How many swept accounts are within NEAR_PCT of being closed out. It is the liquidation
       feed's targeting list, so a zero here explains a quiet feed - and would otherwise look
       like a quiet market. */
    atRisk: atRisk.size,
    /* Stops are a DERIVED, thin dataset - a few hundred orders across the whole board - so quiet
       and broken look identical from outside. These counters are how the difference is told. */
    rateLimited: hlRateLimited(),
    stops: {
      on: CFG.stops,
      coins: stopMaps.size,
      orders: [...stopMaps.values()].reduce((n, m) => n + m.buy.orders + m.sell.orders, 0),
      accountsWithStops: [...posByAddr.values()].filter((e) => e.stops && e.stops.length).length,
      minUsd: CFG.stopsMinUsd,
    },
  };
}
