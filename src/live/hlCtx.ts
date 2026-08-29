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

/* This module's read is LIVE traffic to the weight accountant (live/hlBudget.ts), and it was
   briefly tagged background by mistake: /api/hl/ctx is a route a browser waits on, so a refresh
   that gets turned away is a panel that never fills. It is cheap enough to be live - one
   metaAndAssetCtxs per dex behind a 45s cache. */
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
let fails = 0;
let inflight: Promise<void> | null = null;

async function refresh(): Promise<void> {
  let got = false;
  for (const dex of DEXES) {
    try {
      const res = await fetch(INFO_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) { fails++; continue; }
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
        got = true;
      }
    } catch {
      fails++;
      /* A market's context is decoration on a page whose subject is its levels: a refused refresh
         leaves the last reading in place and the strip simply ages. */
    }
  }
  /* ONLY A REFRESH THAT READ SOMETHING RESETS THE CLOCK.
   *
   * It used to stamp unconditionally, and that turned one refused request into forty-five seconds
   * of blindness: `at` moved, so the next call saw a fresh cache, and `ctx` was empty, so it
   * returned null instantly rather than waiting for anything. A caller that needs a mark - the
   * staking watcher does, it cannot price a row without one - simply got nothing, with no error and
   * no retry, and the venue answers 429 often enough for that to matter. Leaving `at` alone means
   * the next call tries again.
   *
   * A refresh that read SOME of the dexes still counts: the main one carries the coins anybody
   * asks about, and a builder dex refusing should not invalidate it. */
  if (got) at = Date.now();
}

/** One market's context, or null while nothing has been read yet. */
export async function hlCtxFor(coin: string): Promise<AssetCtx | null> {
  if (Date.now() - at > TTL_MS && !inflight) {
    inflight = refresh().finally(() => { inflight = null; });
  }
  /* A cold cache waits; a warm one answers immediately and refreshes behind the reader. */
  if (!ctx.size && inflight) await inflight;
  /* And a cold cache whose one attempt was refused waits for the next attempt too, rather than
     handing back a null the caller has no way to interpret. Bounded to one extra wait: past that
     the venue is having a bad minute and a decorative strip can age. */
  if (!ctx.size && Date.now() - at > TTL_MS) {
    inflight = inflight ?? refresh().finally(() => { inflight = null; });
    await inflight;
  }
  return ctx.get(coin) ?? null;
}

export const hlCtxStatus = () => ({ markets: ctx.size, fails, ageMs: at ? Date.now() - at : null });
