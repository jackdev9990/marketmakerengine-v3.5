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

/**
 * One request with bounded retries.
 *
 * 429 and 5xx are transient and must not drop a tick; a 4xx that is not 429 is a bad request and
 * retrying it just spends the rate limit twice. Backoff is linear rather than exponential because
 * the poll interval is the real ceiling here - a request that has not succeeded in three tries
 * inside one tick should yield to the next tick rather than stack.
 */
async function hlFetch(url: string, init: RequestInit, tries = 3): Promise<Response | null> {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, init);
      if (res.ok) return res;
      if (res.status !== 429 && res.status < 500) return null;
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
