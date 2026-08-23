/**
 * Hyperliquid reads for the liquidation map. All public, read-only /info calls plus the public
 * stats leaderboard. Nothing here signs anything or touches /exchange.
 *
 * Ported from the HyperDiscipline liqmap service. Its shared retry helper and logger are replaced
 * with local ones so this has no dependency outside the standard library.
 */

const INFO_URL = 'https://api.hyperliquid.xyz/info';
const LEADERBOARD_URL = 'https://stats-data.hyperliquid.xyz/Mainnet/leaderboard';

export interface RawPosition {
  coin: string;
  szi: number;
  liqPx: number;
  notional: number;
  leverage: number;
}

/* ------------------------------------------------------- the rate governor
 *
 * A 429 USED TO COST THREE REQUESTS INSTEAD OF ONE.
 *
 * Retrying a rate-limit rejection is retrying the one failure that retrying makes worse: under
 * sustained limiting every request here became three, so the sweep pushed hardest at the exact
 * moment the budget was already gone. Measured on the box, a quarter of the liquidation feed's
 * lookups were coming back 429 - and the feed is the surface someone is actually reading, while
 * this sweep is background that can always catch up on the next pass.
 *
 * So a 429 is no longer retried; it sets a shared cooldown that every caller here observes. 5xx
 * still retries, because that is a real blip rather than a signal to stop asking.
 */
const RATE_COOLDOWN_MS = 3_000;
let rateLimitedUntil = 0;

/** True while Hyperliquid has recently refused us, so background work can stand down. */
export const hlRateLimited = (): boolean => Date.now() < rateLimitedUntil;

/* THE GOVERNOR IS THE PROCESS'S, NOT THIS FILE'S.
 *
 * The sweep observed this cooldown and the liquidation feed did not - it has its own fetch, so a
 * refusal earned by one of them taught the other nothing and both kept pushing into the same shut
 * door. Measured locally: 62 refusals in two minutes with the feed's own ceiling already cut to
 * its floor, because the wall it kept walking into had been found by the sweep beside it.
 *
 * Hyperliquid meters by IP, so the budget is a property of the BOX. Whoever hears "no" first says
 * so here, and everything on it stands down together.
 */
export function noteRateLimited(ms = RATE_COOLDOWN_MS): void {
  rateLimitedUntil = Math.max(rateLimitedUntil, Date.now() + ms);
}

/**
 * One request with bounded retries.
 *
 * 5xx is transient and must not drop a tick; a 4xx that is not 429 is a bad request and retrying it
 * just spends the rate limit twice. Backoff is linear rather than exponential because the poll
 * interval is the real ceiling here - a request that has not succeeded in three tries inside one
 * tick should yield to the next tick rather than stack.
 */
async function hlFetch(url: string, init: RequestInit, tries = 3): Promise<Response | null> {
  /* Already refused: yield the whole request rather than joining the queue that caused it. */
  if (hlRateLimited()) return null;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, init);
      if (res.ok) return res;
      if (res.status === 429) {
        rateLimitedUntil = Date.now() + RATE_COOLDOWN_MS;
        return null;
      }
      if (res.status < 500) return null;
    } catch {
      /* network blip: fall through to the backoff */
    }
    await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
  return null;
}

interface LeaderboardRow { ethAddress?: string; accountValue?: string }

/**
 * Addresses from the public leaderboard, ranked by account value desc.
 *
 * The board lists tens of thousands of accounts down to under a thousand dollars, so this is
 * effectively "every account with real size". It is ~32MB and slow, which is why it is refreshed
 * on its own long interval rather than per tick.
 */
export async function fetchLeaderboardAddresses(maxCount: number, minUsd = 0): Promise<string[]> {
  const res = await hlFetch(LEADERBOARD_URL, { method: 'GET', signal: AbortSignal.timeout(45_000) });
  if (!res) throw new Error('leaderboard unavailable');
  const json = (await res.json()) as { leaderboardRows?: LeaderboardRow[] };
  const rows = json?.leaderboardRows ?? [];
  return rows
    .map((r) => ({ a: (r.ethAddress ?? '').toLowerCase(), v: Number(r.accountValue) }))
    .filter((r) => /^0x[0-9a-f]{40}$/.test(r.a) && Number.isFinite(r.v) && r.v >= minUsd)
    .sort((x, y) => y.v - x.v)
    .slice(0, maxCount)
    .map((r) => r.a);
}

interface RawAssetPosition {
  position?: {
    coin?: string;
    szi?: string;
    liquidationPx?: string | null;
    positionValue?: string;
    leverage?: { value?: number } | number;
    entryPx?: string;
    unrealizedPnl?: string;
    returnOnEquity?: string;
    marginUsed?: string;
    /* What this position has paid or been paid to stay open. The venue reports three windows;
       sinceOpen is the one that belongs beside an unrealized PnL, because it covers the same
       position the PnL does. */
    cumFunding?: { allTime?: string; sinceOpen?: string; sinceChange?: string };
  };
}

/** One clearinghouseState read, optionally scoped to a builder DEX. */
async function positionsForDex(address: string, dex: string | null): Promise<RawPosition[]> {
  const body: Record<string, unknown> = { type: 'clearinghouseState', user: address };
  if (dex) body.dex = dex;
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res) return [];
  const cs = (await res.json()) as { assetPositions?: RawAssetPosition[] };
  const out: RawPosition[] = [];
  for (const ap of cs?.assetPositions ?? []) {
    const p = ap?.position;
    if (!p?.coin) continue;
    const szi = Number(p.szi);
    if (!Number.isFinite(szi) || szi === 0) continue;
    // null liquidationPx -> NaN -> dropped by the aggregator, which is correct: a position with
    // no liquidation price (fully margined) has no level to draw.
    const liqPx = Number(p.liquidationPx);
    const notional = Math.abs(Number(p.positionValue));
    const lev = typeof p.leverage === 'object' ? Number(p.leverage?.value) : Number(p.leverage);
    out.push({ coin: p.coin, szi, liqPx, notional, leverage: Number.isFinite(lev) ? lev : 0 });
  }
  return out;
}

/**
 * One account's open positions across the main perps AND every builder DEX given.
 *
 * HIP-3 builder DEXs - the xyz stocks and commodities - are separate clearinghouses, so a position
 * in one is invisible to an unscoped read. Their coins come back namespaced (xyz:GOLD) and
 * aggregate under that key, which is what keeps them from colliding with a main-perp coin of the
 * same name. Each DEX read is isolated so one bad DEX can never drop the main-perp positions.
 */
export async function fetchPositions(address: string, dexes: string[] = []): Promise<RawPosition[]> {
  const all = await positionsForDex(address, null);
  for (const dex of dexes) {
    try {
      for (const p of await positionsForDex(address, dex)) all.push(p);
    } catch {
      /* a builder DEX hiccup must not cost the maps that already work */
    }
  }
  return all;
}

/**
 * One account's resting TRIGGER orders - the stop map's raw material.
 *
 * `frontendOpenOrders` is the endpoint that carries the trigger fields at all; the plain
 * `openOrders` reply omits them, so a stop read from there is indistinguishable from a limit.
 *
 * Take-profits are dropped HERE rather than downstream. They arrive through the same door and look
 * identical apart from `orderType`, and they sit on the opposite side of the mark - see stops.ts -
 * so letting them travel any further just means every consumer has to remember to exclude them.
 *
 * The trigger price, not the limit price. On a stop-market the two agree; on a stop-limit the limit
 * is the worst fill the trader will accept AFTER it arms, which is not the level anyone is watching.
 */
export interface RawStop {
  coin: string;
  side: 'buy' | 'sell';
  triggerPx: number;
  sz: number;
  kind: string;
  /** Carried because it BOUNDS the order: see capToPosition in stops.ts. */
  reduceOnly: boolean;
}

export async function fetchTriggerOrders(address: string): Promise<RawStop[]> {
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'frontendOpenOrders', user: address }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res) return [];
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(rows)) return [];
  const out: RawStop[] = [];
  for (const r of rows) {
    if (r.isTrigger !== true) continue;
    const kind = String(r.orderType ?? '');
    if (!kind.startsWith('Stop')) continue;      // Take Profit Market / Limit - see the header
    const triggerPx = Number(r.triggerPx);
    const sz = Math.abs(Number(r.sz));
    if (!Number.isFinite(triggerPx) || triggerPx <= 0 || !Number.isFinite(sz) || sz <= 0) continue;
    out.push({ coin: String(r.coin ?? ''), side: r.side === 'B' ? 'buy' : 'sell', triggerPx, sz, kind,
      reduceOnly: r.reduceOnly === true });
  }
  return out;
}

/**
 * The RESTING EXITS on an account, per coin: where it takes profit and where it stops out.
 *
 * The same endpoint the stop map reads, kept whole rather than filtered down to stops - a wallet
 * page shows both sides of the exit and a column that can only ever show half of one is a column
 * that reads as broken. Reduce-only trigger orders are the exits; a trigger order that ADDS to a
 * position is an entry and belongs to nobody's TP/SL column.
 *
 * Where several orders ladder out of one position, the nearest to the mark is the one that
 * matters, and it is the one kept: that is the level the position actually meets first. Nearest
 * needs the mark, so the marks map is passed in - picking by min or max instead would be right for
 * a long and backwards for a short, which is worse than showing nothing.
 */
export interface TpSl { coin: string; tp: number | null; sl: number | null }

export async function fetchTpSl(address: string, marks?: Map<string, number>): Promise<TpSl[] | null> {
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'frontendOpenOrders', user: address }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res) return null;
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(rows)) return null;
  const byCoin = new Map<string, { tp: number[]; sl: number[] }>();
  for (const r of rows) {
    if (r.isTrigger !== true || r.reduceOnly !== true) continue;
    const coin = String(r.coin ?? '');
    const px = Number(r.triggerPx);
    if (!coin || !Number.isFinite(px) || px <= 0) continue;
    const kind = String(r.orderType ?? '');
    const rec = byCoin.get(coin) ?? { tp: [], sl: [] };
    if (kind.startsWith('Take Profit')) rec.tp.push(px);
    else if (kind.startsWith('Stop')) rec.sl.push(px);
    byCoin.set(coin, rec);
  }
  const nearest = (list: number[], coin: string): number | null => {
    if (!list.length) return null;
    const mark = marks?.get(coin);
    if (!Number.isFinite(mark)) return list[0] ?? null;
    return list.reduce((best, px) => (Math.abs(px - mark!) < Math.abs(best - mark!) ? px : best), list[0]!);
  };
  return [...byCoin].map(([coin, rec]) => ({
    coin,
    tp: nearest(rec.tp, coin),
    sl: nearest(rec.sl, coin),
  }));
}

/* ---------------------------------------------------------------- wallet inspector */

/* Spot assets travel as "@109" - a universe index, not a name. The wallet windows print coins
 * for humans, so the index resolves through spotMeta to the pair it means (WOW/USDC), cached
 * for an hour because listings change on listing days, not on ticks. Misses pass through:
 * a raw "@109" is still truthful when the meta has not answered yet. */
let spotNames: Map<string, string> | null = null;
let spotNamesAt = 0;
async function spotName(coin: string): Promise<string> {
  if (!coin.startsWith('@')) return coin;
  const now = Date.now();
  if (!spotNames || now - spotNamesAt > 3_600_000) {
    spotNamesAt = now; // set BEFORE the fetch so a failing meta is retried hourly, not per row
    try {
      const res = await hlFetch(INFO_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'spotMeta' }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res) {
        const meta = (await res.json()) as {
          tokens?: Array<{ index: number; name: string }>;
          universe?: Array<{ index: number; name: string; tokens: [number, number] }>;
        };
        const tok = new Map((meta.tokens ?? []).map((t) => [t.index, t.name]));
        const m = new Map<string, string>();
        for (const u of meta.universe ?? []) {
          const base = tok.get(u.tokens?.[0]);
          const quote = tok.get(u.tokens?.[1]);
          if (base && quote) m.set(`@${u.index}`, `${base}/${quote}`);
        }
        spotNames = m;
      }
    } catch { /* keep whatever map we had */ }
  }
  return spotNames?.get(coin) ?? coin;
}

export interface AccountFill {
  coin: string;
  px: number;
  sz: number;
  side: 'buy' | 'sell';
  time: number;
  closedPnl: number;
  dir: string; // "Open Long", "Close Short", ...
}

/**
 * The most recent fills for one account. userFills returns the latest ~2000 newest-first;
 * the caller takes the slice it can show. (userFillsByTime walks to genesis and is a 30-second
 * job - that is an export, not a window.)
 */
export async function fetchFills(address: string, limit = 60): Promise<AccountFill[] | null> {
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'userFills', user: address }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res) return null;
  const raw = (await res.json()) as Array<{
    coin?: string; px?: string; sz?: string; side?: string; time?: number;
    closedPnl?: string; dir?: string;
  }>;
  if (!Array.isArray(raw)) return [];
  const out = raw.slice(0, limit).map((f) => ({
    coin: String(f.coin ?? ''),
    px: Number(f.px),
    sz: Number(f.sz),
    side: (f.side === 'B' ? 'buy' : 'sell') as 'buy' | 'sell',
    time: Number(f.time),
    closedPnl: Number(f.closedPnl ?? 0),
    dir: String(f.dir ?? ''),
  })).filter((f) => f.coin && Number.isFinite(f.px));
  for (const f of out) f.coin = await spotName(f.coin);
  return out;
}

export interface AccountPosition {
  coin: string;
  szi: number;
  entryPx: number;
  positionValue: number;
  unrealizedPnl: number;
  returnOnEquity: number;
  liquidationPx: number;   // NaN when fully margined - no level exists
  leverage: number;
  marginUsed: number;
  /** Funding paid (positive) or received (negative) since the position was opened. */
  funding: number;
}

export interface AccountView {
  address: string;
  accountValue: number;
  totalMarginUsed: number;
  totalNtlPos: number;
  withdrawable: number;
  positions: AccountPosition[];
}

/**
 * One account, in full - the wallet-inspector read. Same clearinghouseState the map's sweep
 * uses, but keeping the fields the sweep throws away: entry, unrealized PnL, margin, account
 * value. Spans the main perps and every builder DEX given, like fetchPositions, and for the
 * same reason: a HIP-3 stock position is invisible to an unscoped read.
 */
export async function fetchAccount(address: string, dexes: string[] = []): Promise<AccountView | null> {
  interface RawCS {
    marginSummary?: { accountValue?: string; totalMarginUsed?: string; totalNtlPos?: string };
    withdrawable?: string;
    assetPositions?: RawAssetPosition[];
  }
  const read = async (dex: string | null): Promise<RawCS | null> => {
    const body: Record<string, unknown> = { type: 'clearinghouseState', user: address };
    if (dex) body.dex = dex;
    const res = await hlFetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    return res ? ((await res.json()) as RawCS) : null;
  };

  const main = await read(null);
  if (!main) return null;

  const positions: AccountPosition[] = [];
  let accountValue = Number(main.marginSummary?.accountValue ?? NaN);
  let totalMarginUsed = Number(main.marginSummary?.totalMarginUsed ?? NaN);
  let totalNtlPos = Number(main.marginSummary?.totalNtlPos ?? NaN);
  const collect = (cs: RawCS | null) => {
    for (const ap of cs?.assetPositions ?? []) {
      const p = ap?.position;
      if (!p?.coin) continue;
      const szi = Number(p.szi);
      if (!Number.isFinite(szi) || szi === 0) continue;
      const lev = typeof p.leverage === 'object' ? Number(p.leverage?.value) : Number(p.leverage);
      positions.push({
        coin: p.coin,
        szi,
        entryPx: Number(p.entryPx),
        positionValue: Math.abs(Number(p.positionValue)),
        unrealizedPnl: Number(p.unrealizedPnl),
        returnOnEquity: Number(p.returnOnEquity),
        /* null means fully margined - no level exists. Number(null) is 0, which would read as
           "liquidates at zero"; NaN is the honest value and the client prints a dash. */
        liquidationPx: p.liquidationPx == null ? NaN : Number(p.liquidationPx),
        leverage: Number.isFinite(lev) ? lev : 0,
        marginUsed: Number(p.marginUsed),
        /* The venue's sign is "what the position earned", so a payer reads negative there and
           positive in a Funding column. Flipped once, here, rather than in each reader. */
        funding: -Number(p.cumFunding?.sinceOpen ?? NaN),
      });
    }
  };
  collect(main);
  for (const dex of dexes) {
    try {
      const cs = await read(dex);
      collect(cs);
      /* Builder DEXs are separate clearinghouses with their own margin summaries: an account
         whose whole book is HIP-3 stocks reads as $0 from the main summary alone. */
      accountValue += Number(cs?.marginSummary?.accountValue ?? 0) || 0;
      totalMarginUsed += Number(cs?.marginSummary?.totalMarginUsed ?? 0) || 0;
      totalNtlPos += Number(cs?.marginSummary?.totalNtlPos ?? 0) || 0;
    } catch {
      /* a builder DEX hiccup must not cost the main view */
    }
  }
  positions.sort((a, b) => b.positionValue - a.positionValue);

  return {
    address,
    accountValue,
    totalMarginUsed,
    totalNtlPos,
    withdrawable: Number(main.withdrawable ?? NaN),
    positions,
  };
}

/** Merge one DEX's { coin -> markPx } into `marks`. */
async function marksForDex(marks: Map<string, number>, dex: string | null): Promise<void> {
  const body: Record<string, unknown> = { type: 'metaAndAssetCtxs' };
  if (dex) body.dex = dex;
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res) return;
  const data = (await res.json()) as [{ universe?: Array<{ name?: string }> }, Array<{ markPx?: string }>];
  const universe = data?.[0]?.universe ?? [];
  const ctxs = data?.[1] ?? [];
  for (let i = 0; i < universe.length; i++) {
    const name = universe[i]?.name;
    const mark = Number(ctxs[i]?.markPx);
    if (name && Number.isFinite(mark)) marks.set(name, mark);
  }
}

/** { coin -> markPx } for the main perps plus every builder DEX given. */
export async function fetchMarks(dexes: string[] = []): Promise<Map<string, number>> {
  const marks = new Map<string, number>();
  await marksForDex(marks, null);
  for (const dex of dexes) {
    try {
      await marksForDex(marks, dex);
    } catch {
      /* as above: one DEX must not cost the rest */
    }
  }
  return marks;
}

export interface HlCandle { t: number; o: number; h: number; l: number; c: number }

/**
 * Price candles for the heatmap's own canvas. The map draws its own chart because no charting
 * library will scale its price axis to a liquidation band sitting 30-90% away from price - the
 * HyperDiscipline build learned that against TradingView and hand-rolled the canvas, and this
 * port keeps the shape: candles are CONTEXT here, so a bounded snapshot is all it ever needs.
 */
export async function fetchCandles(coin: string, interval: string, lookbackMs: number): Promise<HlCandle[] | null> {
  const now = Date.now();
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'candleSnapshot',
      req: { coin, interval, startTime: now - lookbackMs, endTime: now },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res) return null;
  const rows = (await res.json()) as Array<{ t: number; o: string; h: string; l: string; c: string }>;
  if (!Array.isArray(rows)) return null;
  return rows
    .map((r) => ({ t: Number(r.t), o: Number(r.o), h: Number(r.h), l: Number(r.l), c: Number(r.c) }))
    .filter((r) => Number.isFinite(r.t) && Number.isFinite(r.c));
}

export interface OpenOrder {
  coin: string;
  side: 'buy' | 'sell';
  px: number;
  sz: number;
  origSz: number;
  kind: string;        // the venue's own order-type label
  reduceOnly: boolean;
  trigger: string;     // trigger condition text, when the order has one
  time: number;
}

/** The wallet inspector's third room: what the account is TRYING to do next. */
export async function fetchOpenOrders(address: string): Promise<OpenOrder[] | null> {
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'frontendOpenOrders', user: address }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res) return null;
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(rows)) return null;
  const out = rows.map((r) => ({
    coin: String(r.coin ?? ''),
    side: r.side === 'B' ? 'buy' as const : 'sell' as const,
    px: Number(r.limitPx),
    sz: Number(r.sz),
    origSz: Number(r.origSz),
    kind: String(r.orderType ?? ''),
    reduceOnly: r.reduceOnly === true,
    trigger: r.triggerCondition && r.triggerCondition !== 'N/A' ? String(r.triggerCondition) : '',
    time: Number(r.timestamp) || 0,
  })).sort((a, b) => b.time - a.time);
  for (const o of out) o.coin = await spotName(o.coin);
  return out;
}

export interface TwapRow {
  coin: string;
  side: 'buy' | 'sell';
  sz: number;
  executedSz: number;
  executedNtl: number;
  minutes: number;
  reduceOnly: boolean;
  status: string;      // activated | finished | terminated - the venue's own words
  time: number;        // epoch ms the record was stamped
}

/** TWAPs - how the big accounts actually build positions. Running ones are the live signal. */
export async function fetchTwaps(address: string): Promise<TwapRow[] | null> {
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'twapHistory', user: address }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res) return null;
  const rows = (await res.json()) as Array<{
    time?: number;
    state?: Record<string, unknown>;
    status?: { status?: string };
  }>;
  if (!Array.isArray(rows)) return null;
  const out = rows.map((r) => {
    const st = r.state ?? {};
    return {
      coin: String(st.coin ?? ''),
      side: st.side === 'B' ? 'buy' as const : 'sell' as const,
      sz: Number(st.sz),
      executedSz: Number(st.executedSz),
      executedNtl: Number(st.executedNtl),
      minutes: Number(st.minutes) || 0,
      reduceOnly: st.reduceOnly === true,
      status: String(r.status?.status ?? ''),
      time: (Number(r.time) || 0) * 1000,
    };
  }).filter((t) => t.coin && Number.isFinite(t.sz))
    .sort((a, b) => b.time - a.time);
  for (const t of out) t.coin = await spotName(t.coin);
  return out;
}

/* ---------------------------------------------------------------- balances
 *
 * PERP MARGIN AND SPOT ARE TWO DIFFERENT ACCOUNTS on Hyperliquid, and a balances panel that only
 * reads one of them is wrong in the direction that matters: someone who moved their stack to spot
 * looks broke. The perp side is already in AccountView; this is the other half, plus the vault
 * deposits, which are neither and which a wallet showing "everything" has to name rather than
 * quietly leave out.
 */
export interface BalanceRow {
  /** perp | spot | vault - what KIND of balance this is, not just where it sits. */
  kind: 'perp' | 'spot' | 'vault';
  coin: string;
  total: number;
  /** What can be moved right now. Perp margin behind a position cannot. */
  available: number;
  /** In USD, when the venue prices it; null for a coin with no quoted market. */
  usd: number | null;
}

export async function fetchBalances(address: string): Promise<BalanceRow[] | null> {
  const post = async (body: unknown) => {
    const res = await hlFetch(INFO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    return res ? await res.json() : null;
  };

  const [perp, spot, vaults] = await Promise.all([
    post({ type: 'clearinghouseState', user: address }).catch(() => null),
    post({ type: 'spotClearinghouseState', user: address }).catch(() => null),
    post({ type: 'userVaultEquities', user: address }).catch(() => null),
  ]);
  if (!perp && !spot && !vaults) return null;

  const out: BalanceRow[] = [];
  const accountValue = Number((perp as any)?.marginSummary?.accountValue);
  const withdrawable = Number((perp as any)?.withdrawable);
  if (Number.isFinite(accountValue) && accountValue !== 0) {
    out.push({
      kind: 'perp',
      coin: 'USDC',
      total: accountValue,
      available: Number.isFinite(withdrawable) ? withdrawable : 0,
      usd: accountValue,
    });
  }

  /* USDC IS ONE BALANCE ON THIS VENUE, reported twice.
   *
   * The spot read returns a USDC row whose total equals the perp account value to the cent -
   * measured, not assumed: 398,270.745664 on both sides of the same account at the same second.
   * It is the same money seen through the other account's lens, and listing both rows tells
   * somebody they have twice what they have, which is the worst kind of wrong a balances panel
   * can be. The perp row wins because it is the one that also knows what is withdrawable; the
   * spot row is only kept for an account that has never touched perps and so has no perp row. */
  const havePerpUsd = out.some((r) => r.kind === 'perp');
  for (const b of ((spot as any)?.balances ?? []) as Array<Record<string, unknown>>) {
    const total = Number(b.total);
    if (!Number.isFinite(total) || total === 0) continue;
    if (havePerpUsd && String(b.coin ?? '') === 'USDC') continue;
    const hold = Number(b.hold);
    out.push({
      kind: 'spot',
      coin: await spotName(String(b.coin ?? '')),
      total,
      available: Number.isFinite(hold) ? total - hold : total,
      /* The venue reports entryNtl - what the holding COST - and not what it is worth now. A
         balances panel quoting an entry price as a valuation is the kind of wrong that looks
         right, so anything that is not a dollar already prints no dollar figure at all. */
      usd: /^(USDC|USDT|USDE|USDH)$/.test(String(b.coin ?? '')) ? total : null,
    });
  }

  for (const v of (Array.isArray(vaults) ? vaults : []) as Array<Record<string, unknown>>) {
    const eq = Number(v.equity);
    if (!Number.isFinite(eq) || eq === 0) continue;
    out.push({ kind: 'vault', coin: String(v.name ?? v.vaultAddress ?? 'vault'), total: eq, available: 0, usd: eq });
  }

  return out;
}

/* --------------------------------------------------------------- transfers
 *
 * Everything that moved money WITHOUT being a trade: deposits, withdrawals, transfers between the
 * perp and spot accounts, vault moves, referral payouts. Funding is deliberately not here - it is
 * continuous, it would be most of the rows, and it is a different question ("what did carrying
 * this cost") to the one a transfers panel is asked ("where did the money go").
 */
export interface TransferRow {
  time: number;
  /** The venue's own word for the movement: deposit, withdraw, accountClassTransfer, ... */
  kind: string;
  coin: string;
  amount: number;
  /** +1 money arriving, -1 money leaving, 0 when the record does not say. */
  dir: number;
  /** Counterparty or destination, where the record names one. */
  who: string;
  hash: string;
}

export async function fetchTransfers(address: string): Promise<TransferRow[] | null> {
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'userNonFundingLedgerUpdates', user: address }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res) return null;
  const rows = (await res.json()) as Array<Record<string, any>>;
  if (!Array.isArray(rows)) return null;

  /* The delta is a tagged union and the amount field is named differently per tag, which is why
     this reads them by name rather than reaching for one key. A row whose amount cannot be found
     is dropped: a transfer of an unknown size is not information. */
  const amountOf = (d: Record<string, any>): number => {
    for (const k of ['usdc', 'amount', 'usdcValue', 'usdcAmount']) {
      const n = Number(d?.[k]);
      if (Number.isFinite(n)) return n;
    }
    return NaN;
  };
  /* WHICH WAY THE MONEY WENT, which the record states only indirectly. A deposit is in and a
     withdraw is out by name. A transfer names both ends, so the direction is whichever end this
     address is at - and getting that backwards would print an outgoing million as income. An
     internal perp/spot move is neither, and says so with a zero rather than picking a side. */
  const me = address.toLowerCase();
  const dirOf = (d: Record<string, any>): number => {
    const t = String(d.type ?? '');
    if (/^(deposit|spotGenesis)$/.test(t)) return 1;
    if (t === 'withdraw') return -1;
    if (d.destination && String(d.destination).toLowerCase() === me) return 1;
    if (d.user && String(d.user).toLowerCase() === me && d.destination) return -1;
    if (t === 'cStakingTransfer') return d.isDeposit === true ? -1 : 1;
    return 0;
  };
  const out = rows.map((r) => {
    const d = r.delta ?? {};
    const amount = amountOf(d);
    return {
      time: Number(r.time) || 0,
      kind: String(d.type ?? ''),
      coin: String(d.token ?? d.coin ?? 'USDC'),
      amount,
      dir: dirOf(d),
      who: String(d.destination ?? d.user ?? d.vault ?? ''),
      hash: String(r.hash ?? ''),
    };
  }).filter((t) => t.kind && Number.isFinite(t.amount))
    .sort((a, b) => b.time - a.time);
  return out.slice(0, 300);
}

/* ----------------------------------------------------------- order history
 *
 * Open orders say what the account is trying to do; this says what it TRIED. Filled, cancelled,
 * rejected and triggered orders, with the venue's own status word kept rather than mapped, because
 * "marginCanceled" and "canceled" are different facts and flattening them would hide the
 * interesting one.
 */
export interface HistoricalOrder extends OpenOrder {
  status: string;
  statusTime: number;
  oid: number;
}

export async function fetchOrderHistory(address: string): Promise<HistoricalOrder[] | null> {
  const res = await hlFetch(INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'historicalOrders', user: address }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res) return null;
  const rows = (await res.json()) as Array<Record<string, any>>;
  if (!Array.isArray(rows)) return null;
  const out = rows.map((r) => {
    const o = r.order ?? {};
    return {
      coin: String(o.coin ?? ''),
      side: o.side === 'B' ? 'buy' as const : 'sell' as const,
      px: Number(o.limitPx),
      sz: Number(o.sz),
      origSz: Number(o.origSz),
      kind: String(o.orderType ?? ''),
      reduceOnly: o.reduceOnly === true,
      trigger: o.triggerCondition && o.triggerCondition !== 'N/A' ? String(o.triggerCondition) : '',
      time: Number(o.timestamp) || 0,
      status: String(r.status ?? ''),
      statusTime: Number(r.statusTimestamp) || 0,
      oid: Number(o.oid) || 0,
    };
  }).filter((o) => o.coin)
    .sort((a, b) => b.statusTime - a.statusTime);

  /* ONE ROW PER ORDER, not one per status transition.
   *
   * The venue's history is a LOG: an order that filled appears twice, once as `open` and once as
   * `filled`, at the same timestamp with the same size and price. A history table that prints
   * both reads as though the account traded twice - and at a glance, with two identical BTC rows
   * a millisecond apart, that is exactly what it looks like. Sorted newest first, the first
   * record for an id is its latest state, which is the one worth keeping. */
  const seen = new Set<number>();
  const deduped = out.filter((o) => {
    if (!o.oid) return true;              // no id to key on: keep it rather than guess
    if (seen.has(o.oid)) return false;
    seen.add(o.oid);
    return true;
  }).slice(0, 300);
  for (const o of deduped) o.coin = await spotName(o.coin);
  return deduped;
}
