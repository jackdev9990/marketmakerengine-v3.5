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
import { instrumentTick } from '../venues/instrumentTick.js';

export interface Ticker {
  /** venueId:market:symbol. The MARKET is load-bearing - see the note on `alias`. */
  key: string;
  venue: string;
  market: string;
  symbol: string;
  last: number;
  /** Percent change over the venue's own 24h window, already in percent. */
  changePct: number | null;
  /** The same move in PRICE, which is the column beside the percentage on every desk tool. */
  change: number | null;
  /** 24h turnover in quote currency, for sorting a list by what is actually traded. */
  turnover: number | null;
  /* HOW MANY DECIMALS THIS INSTRUMENT IS QUOTED IN, decided here rather than in the browser.
   *
   * A rule of thumb on the number itself - two places above a dollar, four below - reads BTC at
   * 77,577.60 and SOL at 95.55 and is wrong about both: Bybit steps BTCUSD in halves and SOLUSDT
   * in thousandths, so one column prints a digit that can never move and the other rounds away a
   * digit that moves all day. The venue publishes its own price step per instrument and this
   * install already caches it (venues/instrumentTick.ts), so the precision is the venue's answer.
   * Hyperliquid has no fixed step - five significant figures, so it changes with the price - and
   * there the string the venue sent is the answer, held at its widest so the column cannot
   * lengthen and shorten under the eye. */
  dp: number;
}

/* A SYMBOL IS NOT UNIQUE WITHIN A VENUE, and this cost us a wrong number on screen before it was
 * caught: Bybit lists BTCUSD as an inverse perpetual AND as a spot pair. Keyed on venue and symbol
 * alone, whichever category was fetched last won - so the watchlist showed the perp's name beside
 * spot's turnover, which for BTCUSD is $21k against $248M. Every key carries the market now.
 *
 * `alias` exists for callers that do not know the market: it maps venue:symbol to the key of the
 * most likely instrument, preferring derivatives over spot because that is what this tool is for.
 * A caller that knows its market should always pass it. */
/* HOW OFTEN THE NUMBER IS ALLOWED TO BE NEW.
 *
 * A watchlist is read at a glance, so this is not a tape - but the owner asked for a row that
 * moves like a ticker, and two seconds reads as a stall next to every other number on the
 * screen. One second is one bulk call per venue in that window however many panels are open;
 * the per-call timeouts and the carry below keep a refusing venue from turning that cadence
 * into a stall. */
const TTL_MS = 1000;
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
/* HOW LONG ONE UPSTREAM CALL MAY RUN BEFORE IT IS WRITTEN OFF.
 *
 * fetch() has no opinion about a server that accepts the connection and then says nothing - it
 * waits, on the order of minutes, and everything downstream of the answer waits with it. This
 * route is polled every two seconds by every watchlist on the page, and the single-flight
 * promise below means they ALL wait on the same round - so one stalled Bybit connection used
 * to hold every row of every watchlist at its dashes at once: not an error anywhere, just a
 * list that never filled, for as long as the stall lasted. Eight seconds is past every
 * upstream this file reads under normal load, and short enough that a dead one costs a round,
 * not a visit. AbortError lands in the same allSettled/catch paths a refusal already does. */
const UPSTREAM_MS = 8000;
let cache: { at: number; rows: Map<string, Ticker>; alias: Map<string, string> } | null = null;
let inflight: Promise<{ rows: Map<string, Ticker>; alias: Map<string, string> }> | null = null;
/** Every key this process has ever priced, with when it was last priced. */
const lastGood = new Map<string, { t: Ticker; at: number }>();

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : NaN;
};

/** How many decimal places a printed number carries. "0.00100" is five, 77577 is none. */
const dpOf = (s: string): number => {
  const dot = s.indexOf('.');
  return dot < 0 ? 0 : Math.min(8, s.length - dot - 1);
};

/** The decimals a price step implies: 0.5 is one place, 0.001 is three. */
const dpOfTick = (tick: number): number => {
  if (!Number.isFinite(tick) || tick <= 0) return -1;
  const s = tick.toExponential(8);
  const [mant, exp] = s.split('e');
  const digits = (mant ?? '').replace(/^-?\d\.?/, '').replace(/0+$/, '').length;
  return Math.max(0, Math.min(8, digits - Number(exp ?? 0)));
};

/** Bybit's published step for this instrument, or the precision of the string it just sent. */
function bybitDp(symbol: string, raw: string): number {
  const fromTick = dpOfTick(instrumentTick('bybit', symbol) ?? NaN);
  return fromTick >= 0 ? fromTick : dpOf(raw);
}

/* HYPERLIQUID HAS NO TICK, IT HAS A RULE, and the rule is what to print.
 *
 * A price there carries at most FIVE SIGNIFICANT FIGURES and at most (6 - szDecimals) decimals, so
 * the step changes with the price - $0.001 at $80 and $1 at $80,000 on the same instrument. Two
 * ways to get this wrong, and this column had the first: print the string the venue sent, and the
 * mark - an average, not a traded price - arrives as 82.878 on one poll and 82.8785 on the next, so
 * a column of tabular figures grows and shrinks a character every two seconds. Hold the widest ever
 * seen instead and every row creeps to a meaningless trailing zero within the hour.
 *
 * The venue publishes szDecimals beside the price. Both halves of its own rule, applied, give one
 * answer per instrument that does not move: HYPE 82.878, PURR 0.14634, BTC 77471. */
function hlPrecision(last: number, szDecimals: number): number {
  const a = Math.abs(last);
  const sig = a > 0 ? 4 - Math.floor(Math.log10(a)) : 2;
  const cap = 6 - (Number.isFinite(szDecimals) ? szDecimals : 0);
  return Math.max(0, Math.min(8, cap, sig));
}

async function bybitCategory(category: 'linear' | 'inverse' | 'spot', out: Map<string, Ticker>): Promise<void> {
  /* The timeout is the whole point of UPSTREAM_MS: this call is the one the whole route waits
     behind, so it is the one that must be incapable of waiting forever. */
  const res = await fetch(`https://api.bybit.com/v5/market/tickers?category=${category}`, {
    signal: AbortSignal.timeout(UPSTREAM_MS),
  });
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
    /* The move in price, from the venue's own 24h open rather than from the percentage: derived
       back out of a rounded percent, a $77,000 instrument's change is wrong by tens of dollars. */
    const prev = num(r.prevPrice24h);
    out.set(key, {
      key,
      venue: 'bybit',
      market: category,
      symbol: String(r.symbol),
      last,
      changePct: Number.isFinite(pct) ? pct * 100 : null,
      change: Number.isFinite(prev) ? last - prev : null,
      turnover: Number.isFinite(raw) ? raw : null,
      /* The venue's own step where it has published one - this install caches the whole table
         (venues/instrumentTick.ts) - and the precision of the string it sent until it has. */
      dp: bybitDp(String(r.symbol), String(r.lastPrice ?? '')),
    });
  }
}

/* HYPERLIQUID PUBLISHES THE MARK AND THE PREVIOUS DAY'S PRICE rather than a percentage, so the
   move is computed here - every panel repeating that arithmetic is panels agreeing loudly.

   ONE UNIVERSE IS NOT ENOUGH ANY MORE. The equities, indices, FX and metals a watchlist can hold
   live on HIP-3 builder dexes, and a row saved from the picker spells its coin the way the
   catalogue spells it: "BTC" for the core universe, "xyz:GOLD" for a builder's. So the fetch
   loops the dex list - one POST per dex, a handful, with the list itself fetched once per
   process - and each coin is filed under the key a catalogue row actually carries
   (hyperliquid:linear:xyz:GOLD). The BTC-USD spelling this file used to emit is kept as a second
   key, so a caller built on it keeps its number. */
let hlDexNames: string[] | null = null;
async function hyperliquid(out: Map<string, Ticker>): Promise<void> {
  const post = async (body: unknown): Promise<any> => {
    const res = await fetch('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(UPSTREAM_MS),
    });
    if (!res.ok) throw new Error(`hyperliquid info ${res.status}`);
    return res.json();
  };
  if (!hlDexNames) {
    try {
      const dexs = (await post({ type: 'perpDexs' })) as Array<{ name?: string } | null>;
      hlDexNames = (dexs || []).map((d) => d?.name).filter((n): n is string => !!n);
    } catch {
      /* the core universe is still worth pricing if the dex list will not come */
      hlDexNames = [];
    }
  }
  /* AND THE WHOLE LOOP IS ON A CLOCK. Each dex ask is bounded above, but the loop is
     sequential - with a builder-dex list N long, one cold round could stack N timeouts into a
     single answer, and the first caller after a boot waits through all of them. Seven seconds
     from the loop's start, dexes that have not answered yet simply miss this round; the carry
     (CARRY_MS) holds their rows from the last round that did answer. */
  const started = Date.now();
  for (const dex of ['', ...hlDexNames]) {
    if (Date.now() - started > 7000) break;
    try {
      const j = (await post(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' })) as any;
      const universe = j?.[0]?.universe;
      const ctxs = j?.[1];
      if (!Array.isArray(universe) || !Array.isArray(ctxs)) continue;
      for (let i = 0; i < universe.length; i++) {
        const name = universe[i]?.name;
        const c = ctxs[i];
        if (!name || !c) continue;
        const last = num(c.markPx);
        const prev = num(c.prevDayPx);
        if (!Number.isFinite(last)) continue;
        const ticker: Ticker = {
          key: `hyperliquid:linear:${name}`,
          venue: 'hyperliquid',
          market: 'linear',
          symbol: name,
          last,
          changePct: Number.isFinite(prev) && prev !== 0 ? ((last - prev) / prev) * 100 : null,
          change: Number.isFinite(prev) ? last - prev : null,
          turnover: Number.isFinite(num(c.dayNtlVlm)) ? num(c.dayNtlVlm) : null,
          dp: hlPrecision(last, num(universe[i]?.szDecimals)),
        };
        out.set(ticker.key, ticker);
        const legacy: Ticker = { ...ticker, key: `hyperliquid:perp:${name}-USD`, symbol: `${name}-USD` };
        out.set(legacy.key, legacy);
      }
    } catch {
      continue; /* a dex that refuses costs only its own rows */
    }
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
  /* A REFRESH IN FLIGHT DOES NOT HOLD THE ANSWER HOSTAGE. The single-flight promise means every
     panel shares one upstream round - which is right when the round lands and wrong the moment
     it stalls: callers were queued on a promise with no deadline. Whatever cache exists, even
     one well past its TTL, goes out NOW, and the running round lands in the cache for the next
     ask two seconds later. Only a process holding nothing at all waits once, bounded by the
     per-call timeouts above. */
  if (cache) {
    return { tickers: Object.fromEntries(cache.rows), alias: Object.fromEntries(cache.alias) };
  }
  const r = await inflight;
  return { tickers: Object.fromEntries(r.rows), alias: Object.fromEntries(r.alias) };
}
