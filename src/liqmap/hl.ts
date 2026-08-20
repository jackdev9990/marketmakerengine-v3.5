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
