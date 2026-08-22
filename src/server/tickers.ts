/* Last price and the day's move for every symbol at once.
 *
 * The watchlist needs a price for twenty instruments. Fetching them one at a time is twenty
 * requests for numbers the venue already publishes in one, so this pulls whole categories and
 * indexes them. A watchlist of any length therefore costs the same upstream calls as a watchlist
 * of one - which matters here because the split grid means four panels can each be showing a
 * watchlist, and each panel is a separate document with its own fetch.
 *
 * Cached for a few seconds and shared. A watchlist is read at a glance: a number that changes ten
 * times a second is harder to read, not easier, and live belongs to the tape and the book.
 *
 * Bybit and Hyperliquid, because those are the two venues this install has live plumbing for.
 * Binance is archive-only here, and a watchlist row that never updates would be worse than a row
 * that is not offered.
 */

export interface Ticker {
  /** venueId:market:symbol. The MARKET is load-bearing - see the note on `alias`. */
  key: string;
  venue: string;
  market: string;
  symbol: string;
  last: number;
  /** Percent change over the venue's own 24h window, already in percent. */
  changePct: number | null;
  /** 24h turnover in quote currency, for sorting a list by what is actually traded. */
  turnover: number | null;
}

/* A SYMBOL IS NOT UNIQUE WITHIN A VENUE, and this cost us a wrong number on screen before it was
 * caught: Bybit lists BTCUSD as an inverse perpetual AND as a spot pair. Keyed on venue and symbol
 * alone, whichever category was fetched last won - so the watchlist showed the perp's name beside
 * spot's turnover, which for BTCUSD is $21k against $248M. Every key carries the market now.
 *
 * `alias` exists for callers that do not know the market: it maps venue:symbol to the key of the
 * most likely instrument, preferring derivatives over spot because that is what this tool is for.
 * A caller that knows its market should always pass it. */
const TTL_MS = 5000;
/* HOW LONG A PRICE OUTLIVES THE VENUE THAT STOPPED ANSWERING.
 *
 * A refused round used to blank every row of that venue: Hyperliquid rate-limits this box for
 * three seconds and the whole Hyperliquid half of someone's watchlist reads as dashes, then comes
 * back, then goes again. Dashes mean "no such price", and a price two seconds old is not that -
 * so the last good reading is carried forward for two minutes, which is long enough to ride out
 * every refusal seen here and far short of the point where a stale price could be mistaken for a
 * live one. Past that it does go to dashes, because a delisted instrument must eventually stop
 * printing a number. */
const CARRY_MS = 120_000;
let cache: { at: number; rows: Map<string, Ticker>; alias: Map<string, string> } | null = null;
let inflight: Promise<{ rows: Map<string, Ticker>; alias: Map<string, string> }> | null = null;
/** Every key this process has ever priced, with when it was last priced. */
const lastGood = new Map<string, { t: Ticker; at: number }>();

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : NaN;
};

async function bybitCategory(category: 'linear' | 'inverse' | 'spot', out: Map<string, Ticker>): Promise<void> {
  const res = await fetch(`https://api.bybit.com/v5/market/tickers?category=${category}`);
  if (!res.ok) return;
  const j = (await res.json()) as any;
  if (j.retCode !== 0 || !j.result?.list) return;
  for (const r of j.result.list) {
    const last = num(r.lastPrice);
    if (!Number.isFinite(last)) continue;
    const pct = num(r.price24hPcnt);
    /* TURNOVER IS NOT THE SAME FIELD ON AN INVERSE CONTRACT, and reading it as though it were
       printed BTCUSD at "3.2k" next to ETHUSDT at "4.33B" - the same column claiming BTC trades
       a millionth of ETH. On linear and spot, turnover24h is the quote total. On inverse the
       contract IS the quote unit, so turnover24h is denominated in the base coin and volume24h
       is the dollar figure. One column, one unit, or it is not a column. */
    const raw = category === 'inverse' ? num(r.volume24h) : num(r.turnover24h);
    const key = `bybit:${category}:${r.symbol}`;
    out.set(key, {
      key,
      venue: 'bybit',
      market: category,
      symbol: String(r.symbol),
      last,
      changePct: Number.isFinite(pct) ? pct * 100 : null,
      turnover: Number.isFinite(raw) ? raw : null,
    });
  }
}

/* Hyperliquid publishes the mark and the PREVIOUS DAY'S price rather than a percentage, so the
   move is computed here. Doing it client-side would mean every panel repeating the same
   arithmetic on the same numbers. */
async function hyperliquid(out: Map<string, Ticker>): Promise<void> {
  const res = await fetch('https://api.hyperliquid.xyz/info', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
  });
  if (!res.ok) return;
  const j = (await res.json()) as any;
  const universe = j?.[0]?.universe;
  const ctxs = j?.[1];
  if (!Array.isArray(universe) || !Array.isArray(ctxs)) return;
  for (let i = 0; i < universe.length; i++) {
    const name = universe[i]?.name;
    const c = ctxs[i];
    if (!name || !c) continue;
    const last = num(c.markPx);
    const prev = num(c.prevDayPx);
    if (!Number.isFinite(last)) continue;
    const symbol = `${name}-USD`;
    const key = `hyperliquid:perp:${symbol}`;
    out.set(key, {
      key,
      venue: 'hyperliquid',
      market: 'perp',
      symbol,
      last,
      changePct: Number.isFinite(prev) && prev !== 0 ? ((last - prev) / prev) * 100 : null,
      turnover: Number.isFinite(num(c.dayNtlVlm)) ? num(c.dayNtlVlm) : null,
    });
  }
}

/** Preference when a caller names a symbol without its market. Derivatives first: this is a
 *  derivatives tool, and the spot pair sharing a perp's name is the surprising answer. */
const MARKET_RANK = ['inverse', 'linear', 'perp', 'spot'];

/** Every ticker this install can price, plus the unqualified-name index. Callers share one fetch. */
export async function tickers(): Promise<{ tickers: Record<string, Ticker>; alias: Record<string, string> }> {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) {
    return { tickers: Object.fromEntries(cache.rows), alias: Object.fromEntries(cache.alias) };
  }
  /* One upstream fetch even when four panels ask at the same moment - which is exactly what a
     four-cell layout does on load. */
  if (!inflight) {
    inflight = (async () => {
      const out = new Map<string, Ticker>();
      /* A venue that fails must not take the others down: a Bybit hiccup should cost the Bybit
         rows, not the whole watchlist. */
      await Promise.allSettled([
        bybitCategory('linear', out),
        bybitCategory('inverse', out),
        bybitCategory('spot', out),
        hyperliquid(out),
      ]);
      /* Carry the recent past over the gaps this round left - see CARRY_MS. */
      const now2 = Date.now();
      for (const t of out.values()) lastGood.set(t.key, { t, at: now2 });
      for (const [key, held] of lastGood) {
        if (out.has(key)) continue;
        if (now2 - held.at > CARRY_MS) { lastGood.delete(key); continue; }
        out.set(key, held.t);
      }

      const alias = new Map<string, string>();
      const rankOf = (m: string) => {
        const i = MARKET_RANK.indexOf(m);
        return i < 0 ? MARKET_RANK.length : i;
      };
      for (const t of out.values()) {
        const plain = `${t.venue}:${t.symbol}`;
        const held = alias.get(plain);
        if (!held || rankOf(t.market) < rankOf(out.get(held)!.market)) alias.set(plain, t.key);
      }
      /* An empty result is a FAILURE, not a market with no instruments in it, so it must not be
         cached over the last good answer. */
      if (out.size) cache = { at: Date.now(), rows: out, alias };
      return cache ?? { rows: out, alias };
    })().finally(() => { inflight = null; });
  }
  const r = await inflight;
  return { tickers: Object.fromEntries(r.rows), alias: Object.fromEntries(r.alias) };
}
