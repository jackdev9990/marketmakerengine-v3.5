/* The number on a pill, from the venue that lists the market.
 *
 * The first cut priced shares, commodities and currencies from Yahoo, because that was the only
 * free source that answered for all of them. Then the universe changed: the owner's rule is that
 * a pill must be an instrument this audience can trade, so the equities became Hyperliquid's HIP-3
 * perpetuals and the commodities and currencies with them. Which makes the price question much
 * better than it was:
 *
 *   ONE REQUEST FOR ALL OF THEM. `metaAndAssetCtxs` with `dex: 'xyz'` returns the mark and the
 *   previous day's price for all 116 HIP-3 markets in a single call. A screen of headlines naming
 *   a dozen different shares costs one request, not a dozen.
 *
 *   IT IS THE PRICE THEY WOULD TRADE AT. Yahoo's NVDA is the last print on Nasdaq; xyz:NVDA is
 *   the perpetual this reader can actually take. When they disagree - and around a gap they do -
 *   the venue's own number is the honest one to print beside a headline.
 *
 *   AND IT NEVER GOES STALE OVERNIGHT. These perpetuals trade around the clock, so a Sunday
 *   headline about Nvidia carries a live number rather than Friday's close.
 *
 * Crypto comes from our own tickers() - the same numbers the watchlist and the chart show, so a
 * pill can never disagree with the chart beside it.
 *
 * CACHED FOR TWO SECONDS - and only the HIP-3 side is cached at all. The owner wants the pills
 * to tick like the venue's own screen, and the cost breakdown makes that nearly free: crypto
 * comes from tickers() - our own websocket feed, already live in memory, so a fresh coin quote
 * is a Map lookup and is taken fresh on EVERY request. Everything HIP-3 is ONE call to
 * metaAndAssetCtxs that returns all 116 markets together, so a two-second cache is one light
 * request every other second for the whole dex - thirty a minute, for a page somebody is
 * watching. The pill ticks once a second, which is what "live" means on a number you can trade.
 */
import { tickers } from '../server/tickers.js';
import { BY_SYM } from './assets.js';

export interface Quote {
  sym: string;
  last: number;
  /** Percent move against the venue's previous-day price. */
  changePct: number | null;
  /** What the price is quoted in, so a pill can print 158.94 as yen rather than dollars.
   *  An empty string means the number carries NO unit: see `level` in assets.ts, where the index
   *  levels say so - the S&P is 7,687, not $7,687. */
  ccy: string;
  /** When this reading was taken. */
  at: number;
}

const TTL_MS = 2_000;
/* A quote that could not be refreshed is still a quote for a while. The alternative is a pill that
   blinks to a dash every time an upstream request is refused, under a headline that has not
   changed. Past ten minutes it does go blank, because a stale price under a breaking headline is
   worse than no price. */
const CARRY_MS = 600_000;
/* How long a REQUEST may wait on the upstreams before answering from what it already has. Short,
   because the caller is a row of pills on a screen somebody is reading - see the note in quotes(). */
const BUDGET_MS = 2_500;

const cache = new Map<string, Quote>();

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : NaN;
};

/* ------------------------------------------------------------- the HIP-3 dex */

interface XyzCtx { markPx?: string; prevDayPx?: string }
let xyzAt = 0;
let xyzRows = new Map<string, Quote>();
let xyzInflight: Promise<void> | null = null;

async function loadXyz(): Promise<void> {
  const res = await fetch('https://api.hyperliquid.xyz/info', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'metaAndAssetCtxs', dex: 'xyz' }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json() as [{ universe?: Array<{ name?: string }> }, XyzCtx[]];
  const universe = j?.[0]?.universe ?? [];
  const ctxs = j?.[1] ?? [];
  const next = new Map<string, Quote>();
  for (let i = 0; i < universe.length; i++) {
    const name = universe[i]?.name;
    const c = ctxs[i];
    if (!name || !c) continue;
    const last = num(c.markPx);
    const prev = num(c.prevDayPx);
    if (!Number.isFinite(last)) continue;
    next.set(name, {
      sym: name.replace(/^xyz:/, ''),
      last,
      changePct: Number.isFinite(prev) && prev !== 0 ? ((last - prev) / prev) * 100 : null,
      /* Every HIP-3 market on this dex is quoted in dollars, including the currency pairs - JPY is
         a dollar price of yen exposure, not a yen price. The exception is an INDEX: the venue
         quotes exposure to the S&P in dollars, but the number on the pill is the index level, and
         a dollar sign in front of it says the S&P costs seven thousand dollars. */
      ccy: BY_SYM.get(name.replace(/^xyz:/, ''))?.level ? '' : 'USD',
      at: Date.now(),
    });
  }
  if (next.size) {
    xyzRows = next;
    xyzAt = Date.now();
  }
}

/** Shared across callers: a screen of headlines is one request, not one per symbol. */
function xyz(): Promise<void> {
  if (Date.now() - xyzAt < TTL_MS) return Promise.resolve();
  if (!xyzInflight) {
    xyzInflight = loadXyz()
      .catch(() => { /* the carry below answers */ })
      .finally(() => { xyzInflight = null; });
  }
  return xyzInflight;
}

/* --------------------------------------------------------------- the coins */

function fromTickers(market: string, venue: 'hl' | 'cex', all: Awaited<ReturnType<typeof tickers>>): Quote | null {
  const keys = venue === 'hl'
    ? [`hyperliquid:perp:${market}-USD`, `bybit:linear:${market}USDT`]
    : [`bybit:linear:${market}`, `bybit:spot:${market}`];
  for (const k of keys) {
    const t = all.tickers[k];
    if (t && Number.isFinite(t.last)) {
      return { sym: market, last: t.last, changePct: t.changePct, ccy: 'USD', at: Date.now() };
    }
  }
  const aliased = all.alias[`bybit:${market}`] ?? all.alias[`bybit:${market}USDT`];
  const t = aliased ? all.tickers[aliased] : undefined;
  if (t) return { sym: market, last: t.last, changePct: t.changePct, ccy: 'USD', at: Date.now() };
  return null;
}

/**
 * Prices for the symbols a screen of headlines mentions. Unknown symbols are simply absent from
 * the answer; the client prints the pill without a number, which is what it does before the first
 * response arrives anyway.
 */
export async function quotes(syms: string[]): Promise<Record<string, Quote>> {
  const now = Date.now();
  const want = [...new Set(syms.filter((s) => BY_SYM.has(s)))].slice(0, 80);
  const out: Record<string, Quote> = {};

  /* THE ANSWER GOES OUT FROM MEMORY, EVERY TIME.
   *
   * The old shape fired the upstreams and waited on them under a 2.5s budget - and paid that
   * budget on every poll, because Hyperliquid rate-limits this box and the HIP-3 round took the
   * full wait. A "one second" pill was really a three second pill. Now: tickers() answers from
   * the live websocket snapshot (its own cache serves stale-now / refresh-in-flight, so it costs
   * a Map build and nothing else), and the HIP-3 refresh runs in the BACKGROUND when its two
   * seconds are up, landing in xyzRows for the next poll to read. A poll costs no upstream wait
   * at all - which is what makes a poll a second defensible.
   *
   * The one exception is a cold process: no HIP-3 snapshot exists yet, so the first screen of
   * pills would go out bare when one request would fill them. That once, and only that once,
   * the caller waits under the old budget. */
  if (want.some((s) => BY_SYM.get(s)!.venue === 'xyz') && Date.now() - xyzAt >= TTL_MS) void xyz();

  const coinSyms = want.filter((s) => BY_SYM.get(s)!.venue !== 'xyz');
  const all: Awaited<ReturnType<typeof tickers>> | null = coinSyms.length
    ? await tickers().catch(() => null)
    : null;

  const bareXyz: string[] = [];
  for (const s of want) {
    const def = BY_SYM.get(s)!;
    let q: Quote | null = null;
    if (def.venue === 'xyz') {
      const row = xyzRows.get(def.market);
      q = row ? { ...row, sym: s } : null;
    } else if (all) {
      q = fromTickers(def.market.replace(/USDT$/, ''), def.venue, all);
      if (q) q = { ...q, sym: s };
    }
    if (q) { cache.set(s, q); out[s] = q; continue; }
    /* Whatever could not be read from a snapshot falls back to the last good reading, until it is
       too old to stand behind. */
    const held = cache.get(s);
    if (held && now - held.at < CARRY_MS) out[s] = held;
    else if (def.venue === 'xyz') bareXyz.push(s);
  }

  if (bareXyz.length && xyzRows.size === 0) {
    await Promise.race([
      xyz(),
      new Promise((resolve) => { const t2 = setTimeout(resolve, BUDGET_MS); t2.unref?.(); }),
    ]);
    for (const s of bareXyz) {
      const row = xyzRows.get(BY_SYM.get(s)!.market);
      if (row) out[s] = { ...row, sym: s };
    }
  }
  return out;
}
