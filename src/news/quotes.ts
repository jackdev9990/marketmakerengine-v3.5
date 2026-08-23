/* The number on a pill.
 *
 * The reference tool prints a percentage under each headline. The owner asked for the price too -
 * "so you have the percentage and price like they have, but we add just the price" - which is the
 * right call for a reason worth writing down: a percentage answers "did this move", a price
 * answers "from where", and a headline about oil is unreadable without the second one.
 *
 * TWO SOURCES, because this install already is one. Crypto comes from our own tickers(), which is
 * a single cached read of every Bybit and Hyperliquid market - the same numbers the watchlist and
 * the chart show, so a pill can never disagree with the chart beside it. Everything else - shares,
 * ETFs, futures, currencies, indices - comes from Yahoo's chart endpoint, one request per symbol,
 * cached: it is the only free source measured that answers for all five of those at once, and it
 * carries the previous close, which is what makes a percentage possible.
 *
 * CACHED FOR A MINUTE. A pill is read at a glance beside a headline that is already minutes old;
 * a number that ticks under a sentence is noise. The chart is where live belongs.
 */
import { tickers } from '../server/tickers.js';
import { BY_SYM } from './assets.js';

export interface Quote {
  sym: string;
  last: number;
  /** Percent move against the previous close, or the venue's 24h window for crypto. */
  changePct: number | null;
  /** What the price is quoted in, so a pill can print 158.94 as yen rather than dollars. */
  ccy: string;
  /** When this reading was taken. */
  at: number;
}

const TTL_MS = 60_000;
/* A quote that could not be refreshed is still a quote for a while. The alternative is a pill that
   blinks to a dash every time an upstream request is refused, under a headline that has not
   changed. Past ten minutes it does go blank, because a stale price under a breaking headline is
   worse than no price. */
const CARRY_MS = 600_000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const cache = new Map<string, Quote>();
const inflight = new Map<string, Promise<Quote | null>>();

async function yahoo(sym: string, quoteSym: string): Promise<Quote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(quoteSym)}?range=1d&interval=1d`;
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return null;
    const j = await res.json() as { chart?: { result?: Array<{ meta?: Record<string, unknown> }> } };
    const meta = j.chart?.result?.[0]?.meta;
    if (!meta) return null;
    const last = Number(meta.regularMarketPrice);
    const prev = Number(meta.chartPreviousClose ?? meta.previousClose);
    if (!Number.isFinite(last)) return null;
    return {
      sym,
      last,
      changePct: Number.isFinite(prev) && prev !== 0 ? ((last - prev) / prev) * 100 : null,
      ccy: typeof meta.currency === 'string' ? meta.currency : 'USD',
      at: Date.now(),
    };
  } catch { return null; }
}

/* Crypto is priced from what this install already holds open. Preference order is the venue this
   application is about first: a HYPE pill has no Bybit listing to fall back to, and a BTC pill
   should agree with the Hyperliquid mark the rest of the product quotes. */
function fromTickers(coin: string, all: Awaited<ReturnType<typeof tickers>>): Quote | null {
  const keys = [
    `hyperliquid:perp:${coin}-USD`,
    `bybit:linear:${coin}USDT`,
    `bybit:inverse:${coin}USD`,
    `bybit:spot:${coin}USDT`,
  ];
  for (const k of keys) {
    const t = all.tickers[k];
    if (t && Number.isFinite(t.last)) {
      return { sym: coin, last: t.last, changePct: t.changePct, ccy: 'USD', at: Date.now() };
    }
  }
  const aliased = all.alias[`bybit:${coin}USDT`];
  const t = aliased ? all.tickers[aliased] : undefined;
  if (t) return { sym: coin, last: t.last, changePct: t.changePct, ccy: 'USD', at: Date.now() };
  return null;
}

/**
 * Prices for the symbols a screen of headlines mentions. Unknown symbols are simply absent from
 * the answer; the client prints the pill without a number, which is what it does before the first
 * response arrives anyway.
 */
export async function quotes(syms: string[]): Promise<Record<string, Quote>> {
  const now = Date.now();
  const want = [...new Set(syms.filter((s) => BY_SYM.has(s)))].slice(0, 60);
  const out: Record<string, Quote> = {};
  const stale: string[] = [];
  for (const s of want) {
    const held = cache.get(s);
    if (held && now - held.at < TTL_MS) out[s] = held;
    else stale.push(s);
  }
  if (!stale.length) return out;

  const cryptoWanted = stale.filter((s) => BY_SYM.get(s)!.kind === 'crypto');
  const rest = stale.filter((s) => BY_SYM.get(s)!.kind !== 'crypto');

  const jobs: Array<Promise<void>> = [];
  if (cryptoWanted.length) {
    jobs.push((async () => {
      try {
        const all = await tickers();
        for (const s of cryptoWanted) {
          const q = fromTickers(BY_SYM.get(s)!.quote, all);
          if (q) { cache.set(s, q); out[s] = q; }
        }
      } catch { /* carried below */ }
    })());
  }
  /* Four at a time. Yahoo answers a single symbol per request and a screen of headlines can name
     a dozen; firing them all at once is the shape of request burst that got the X endpoint to
     refuse this address, and there is no reason to learn that twice. */
  const queue = [...rest];
  const worker = async () => {
    for (;;) {
      const s = queue.shift();
      if (!s) return;
      const held = inflight.get(s) ?? yahoo(s, BY_SYM.get(s)!.quote);
      inflight.set(s, held);
      const q = await held.finally(() => inflight.delete(s));
      if (q) { cache.set(s, q); out[s] = q; }
    }
  };
  for (let i = 0; i < Math.min(4, queue.length); i++) jobs.push(worker());
  await Promise.all(jobs);

  /* Whatever could not be refreshed falls back to the last good reading, until it is too old to
     stand behind. */
  for (const s of stale) {
    if (out[s]) continue;
    const held = cache.get(s);
    if (held && now - held.at < CARRY_MS) out[s] = held;
  }
  return out;
}
