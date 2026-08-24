/* WHAT A MARKET IS DOING, in one line: the mark, the day's move, what has traded, what is open,
 * and what it costs to hold.
 *
 * The liquidation map's header had a coin picker and a great deal of empty space, and the reference
 * carries a strip of exactly these figures across the top of the same view. They are the context a
 * level needs: a wall two per cent away means one thing on a market that has moved half a per cent
 * today and another on one that has moved nine.
 *
 * ONE REQUEST FOR EVERY MARKET, not one per market. `metaAndAssetCtxs` answers with the whole
 * universe - mark, previous day's close, day notional, open interest and funding for every asset -
 * so a page asking about BTC costs nothing that a page asking about ZEC did not already pay. The
 * builder dexes answer separately and are merged in under their prefixed names.
 *
 * Cached rather than proxied. The figures move continuously and mean nothing at a resolution finer
 * than a minute; the /info budget on this box is shared with the liquidation map's sweep, which is
 * the thing that must not be starved.
 */

const INFO_URL = 'https://api.hyperliquid.xyz/info';

const TTL_MS = Number(process.env.HL_CTX_TTL_MS ?? 45_000);
const DEXES = ['', ...String(process.env.HL_CTX_DEXES ?? 'xyz').split(',').map((s) => s.trim()).filter(Boolean)];

export interface AssetCtx {
  coin: string;
  mark: number;
  prevDayPx: number;
  dayNtlVlm: number;
  openInterest: number;   // in coins
  openInterestUsd: number;
  funding: number;        // per hour, as a fraction
}

const ctx = new Map<string, AssetCtx>();
let at = 0;
let inflight: Promise<void> | null = null;

async function refresh(): Promise<void> {
  for (const dex of DEXES) {
    try {
      const res = await fetch(INFO_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) continue;
      const [meta, rows] = await res.json() as [{ universe: Array<{ name: string }> }, Array<Record<string, unknown>>];
      const universe = meta?.universe ?? [];
      for (let i = 0; i < universe.length; i++) {
        const name = universe[i]?.name;
        const r = rows?.[i];
        if (!name || !r) continue;
        const mark = Number(r.markPx);
        const oi = Number(r.openInterest);
        if (!Number.isFinite(mark) || mark <= 0) continue;
        ctx.set(name, {
          coin: name,
          mark,
          prevDayPx: Number(r.prevDayPx) || 0,
          dayNtlVlm: Number(r.dayNtlVlm) || 0,
          openInterest: Number.isFinite(oi) ? oi : 0,
          openInterestUsd: Number.isFinite(oi) ? oi * mark : 0,
          funding: Number(r.funding) || 0,
        });
      }
    } catch {
      /* A market's context is decoration on a page whose subject is its levels: a refused refresh
         leaves the last reading in place and the strip simply ages. */
    }
  }
  at = Date.now();
}

/** One market's context, or null while nothing has been read yet. */
export async function hlCtxFor(coin: string): Promise<AssetCtx | null> {
  if (Date.now() - at > TTL_MS && !inflight) {
    inflight = refresh().finally(() => { inflight = null; });
  }
  /* A cold cache waits; a warm one answers immediately and refreshes behind the reader. */
  if (!ctx.size && inflight) await inflight;
  return ctx.get(coin) ?? null;
}

export const hlCtxStatus = () => ({ markets: ctx.size, ageMs: at ? Date.now() - at : null });
