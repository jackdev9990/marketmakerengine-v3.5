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
 * CACHED FOR TWELVE SECONDS, and this used to be a minute on the reasoning that a number ticking
 * under a sentence is noise. The owner asked for the opposite - he wants the prices live - and on
 * this feed he is right for a reason the original note missed: a pill is not decoration beside old
 * news, it is the instrument the reader would trade RIGHT NOW, and a price a minute stale is one
 * they cannot act on.
 *
 * IT COSTS ALMOST NOTHING, which is what makes it defensible. Crypto comes from tickers() - our own
 * websocket feed, already live, no request at all. Everything else is ONE call to metaAndAssetCtxs
 * that returns all 116 HIP-3 markets together, so a screen naming a dozen instruments costs the
 * same single request whether it is cached for twelve seconds or sixty. Five calls a minute to a
 * venue's public endpoint, for a page somebody is watching, is not a thing to be careful about.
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

const TTL_MS = 12_000;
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
  const stale: string[] = [];
  for (const s of want) {
    const held = cache.get(s);
    if (held && now - held.at < TTL_MS) out[s] = held;
    else stale.push(s);
  }
  if (!stale.length) return out;

  const needXyz = stale.some((s) => BY_SYM.get(s)!.venue === 'xyz');
  const needCoins = stale.some((s) => BY_SYM.get(s)!.venue !== 'xyz');

  const jobs: Array<Promise<unknown>> = [];
  if (needXyz) jobs.push(xyz());
  let all: Awaited<ReturnType<typeof tickers>> | null = null;
  if (needCoins) jobs.push(tickers().then((t) => { all = t; }).catch(() => { /* carried below */ }));

  /* A PRICE PILL WAITS FOR NOBODY.
   *
   * This awaited both upstreams with no deadline, which is fine on a warm box and not fine on a
   * cold one. Measured minutes after a restart, while the recorder was still seeding several
   * hundred hyperliquid markets and the event loop had no idle: the first call to this endpoint
   * timed out at twenty-five seconds, the second answered in fourteen, the third in one. Deploys
   * are frequent, so that was the price of every deploy - "the prices aren't loading, super slow".
   *
   * The fetches are NOT cancelled, only stopped being waited on. They share their in-flight
   * promise, so they go on filling the cache and the very next poll is instant. What this call
   * returns in the meantime is the carry below - the last good reading, up to ten minutes old -
   * which is the tradeoff this file already made when it decided a stale price beats no price. A
   * pill that is a second out of date is a pill; a pill that arrives in twenty-five seconds is a
   * blank space. */
  await Promise.race([
    Promise.all(jobs),
    new Promise((resolve) => { const t2 = setTimeout(resolve, BUDGET_MS); t2.unref?.(); }),
  ]);

  for (const s of stale) {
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
    /* Whatever could not be refreshed falls back to the last good reading, until it is too old to
       stand behind. */
    const held = cache.get(s);
    if (held && now - held.at < CARRY_MS) out[s] = held;
  }
  return out;
}
