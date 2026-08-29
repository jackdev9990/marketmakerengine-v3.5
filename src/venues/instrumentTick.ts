/* THE INSTRUMENT'S OWN PRICE INCREMENT, from the venue rather than from a guess.
 *
 * The Tick control on the chart is a MULTIPLIER of this - "Tick x20" means twenty of the
 * instrument's ticks per cluster row - which is the same thing Exocharts' own tick control means,
 * and the whole reason the two tools can be set to the same number and compared.
 *
 * It used to be one hand-set number in Settings, 0.10, for all 8,441 instruments. That is right
 * for Bybit's BTCUSD and wrong for nearly everything else: ETHUSDT steps 0.01, SOLUSDT 0.001,
 * DOGEUSDT 0.00001. On those, "x20" claimed twenty ticks and drew two hundred or two thousand, so
 * the same number typed into two tools produced ladders an order of magnitude apart - and every
 * comparison against another chart started from a row height nobody had agreed on.
 *
 * Every venue publishes it per instrument, one request per category, and the answer is cached in
 * memory and on disk. A symbol no venue names falls back to the setting - which is what it should
 * always have been: an override, not the source.
 *
 * BYBIT WAS THE ONLY VENUE ASKED, and that is how a comparison against another tool goes wrong
 * without anything looking wrong. On Binance the table answered null, the client fell back to its
 * configured 0.10, and "Tick x20" drew a $2.00 row on BTCUSDT by luck and a $0.20 row on ETHUSDT
 * by mistake - the other tool, reading the venue's real 0.01 step, drew $0.20 and $0.20. Same
 * number typed into both, two different ladders, and no number on either screen wrong enough to
 * point at. Binance (spot, USD-M, COIN-M) and Coinbase are now asked directly.
 *
 * Hyperliquid is deliberately absent: it has no fixed tick. A price there carries at most five
 * significant figures and at most (6 - szDecimals) decimals, so the step CHANGES with the price -
 * $0.1 at $1,000 and $1 at $10,000 on the same instrument. A single number would be a lie for
 * most of the range, so that venue keeps the client's own setting.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CACHE_FILE = join('data', 'instrument-ticks.json');
/* A tick size changes when a venue re-scales a contract - rare, and never mid-session. A day is
   short enough to pick that up and long enough that this is not a request path. */
const TTL_MS = 86_400_000;

interface Cached {
  fetchedAt: Record<string, number>;   // category -> when it was last pulled
  ticks: Record<string, number>;       // "venue:symbol" -> tick size
}

let cache: Cached | null = null;
const inflight = new Map<string, Promise<void>>();

function load(): Cached {
  if (cache) return cache;
  try {
    if (existsSync(CACHE_FILE)) {
      const parsed = JSON.parse(readFileSync(CACHE_FILE, 'utf8')) as Cached;
      if (parsed && typeof parsed === 'object' && parsed.ticks) {
        cache = { fetchedAt: parsed.fetchedAt ?? {}, ticks: parsed.ticks };
        return cache;
      }
    }
  } catch {
    /* a corrupt cache is a cold cache, not a failure */
  }
  cache = { fetchedAt: {}, ticks: {} };
  return cache;
}

function save(): void {
  if (!cache) return;
  try {
    mkdirSync('data', { recursive: true });
    const tmp = `${CACHE_FILE}.tmp`;
    writeFileSync(tmp, JSON.stringify(cache));
    renameSync(tmp, CACHE_FILE);
  } catch {
    /* the in-memory copy still serves this process */
  }
}

const categoryOf = (symbol: string): 'linear' | 'inverse' =>
  (symbol.endsWith('USDT') || symbol.endsWith('PERP') ? 'linear' : 'inverse');

/** The venue tables that can be asked, and the one request that answers each of them whole. */
const TABLES: Record<string, { url: string; parse: (j: unknown) => Array<[string, number]> }> = {
  'bybit:linear': { url: bybitUrl('linear'), parse: parseBybit },
  'bybit:inverse': { url: bybitUrl('inverse'), parse: parseBybit },
  'bybit-spot': { url: bybitUrl('spot'), parse: parseBybit },
  'binance-spot': { url: 'https://api.binance.com/api/v3/exchangeInfo', parse: parseBinance },
  'binance-um': { url: 'https://fapi.binance.com/fapi/v1/exchangeInfo', parse: parseBinance },
  'binance-cm': { url: 'https://dapi.binance.com/dapi/v1/exchangeInfo', parse: parseBinance },
  coinbase: { url: 'https://api.exchange.coinbase.com/products', parse: parseCoinbase },
};

function bybitUrl(category: string): string {
  return `https://api.bybit.com/v5/market/instruments-info?category=${category}&limit=1000`;
}

function parseBybit(j: unknown): Array<[string, number]> {
  const list = (j as { result?: { list?: Array<{ symbol?: string; priceFilter?: { tickSize?: string } }> } })
    .result?.list ?? [];
  const out: Array<[string, number]> = [];
  for (const row of list) {
    const t = Number(row.priceFilter?.tickSize);
    if (row.symbol && Number.isFinite(t) && t > 0) out.push([row.symbol, t]);
  }
  return out;
}

/** Binance names the step inside the symbol's PRICE_FILTER, the same shape on all three markets. */
function parseBinance(j: unknown): Array<[string, number]> {
  const symbols = (j as {
    symbols?: Array<{ symbol?: string; filters?: Array<{ filterType?: string; tickSize?: string }> }>;
  }).symbols ?? [];
  const out: Array<[string, number]> = [];
  for (const row of symbols) {
    const f = (row.filters ?? []).find((x) => x.filterType === 'PRICE_FILTER');
    const t = Number(f?.tickSize);
    if (row.symbol && Number.isFinite(t) && t > 0) out.push([row.symbol, t]);
  }
  return out;
}

/** Coinbase calls it quote_increment, and its ids carry the dash the app keeps ("BTC-USD"). */
function parseCoinbase(j: unknown): Array<[string, number]> {
  const rows = (j as Array<{ id?: string; quote_increment?: string }>) ?? [];
  const out: Array<[string, number]> = [];
  for (const row of rows) {
    const t = Number(row.quote_increment);
    if (row.id && Number.isFinite(t) && t > 0) out.push([row.id, t]);
  }
  return out;
}

async function fetchCategory(category: string): Promise<void> {
  const c = load();
  if (Date.now() - (c.fetchedAt[category] ?? 0) < TTL_MS) return;
  const existing = inflight.get(category);
  if (existing) return existing;

  const table = TABLES[category];
  if (!table) return;
  /* THE KEY THE LOOKUP WILL USE, and `startsWith('bybit')` was not it. The two derivative
     categories - `bybit:linear` and `bybit:inverse` - are one venue id, `bybit`. `bybit-spot` is
     a DIFFERENT venue id that also starts with those five letters, so it wrote its ticks under
     `bybit:` and then looked for them under `bybit-spot:` and found nothing - and worse, spot's
     BTCUSDT overwrote the linear perp's entry for the same symbol. The tick control on the spot
     chart fell back to a configured 0.10 while the perp beside it used the venue's own step. */
  const venueKey = category === 'bybit:linear' || category === 'bybit:inverse' ? 'bybit' : category;

  const job = (async () => {
    let cursor = '';
    let found = 0;
    for (let page = 0; page < 10; page++) {
      const url = table.url + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`${res.status}`);
      const j: unknown = await res.json();
      for (const [symbol, t] of table.parse(j)) {
        c.ticks[`${venueKey}:${symbol}`] = t;
        found++;
      }
      /* A venue that adds a thousand listings should not silently truncate the table. */
      cursor = (j as { result?: { nextPageCursor?: string } }).result?.nextPageCursor ?? '';
      if (!cursor) break;
    }
    if (found) {
      c.fetchedAt[category] = Date.now();
      save();
    }
  })().catch((e) => {
    console.warn(`[ticks] ${category}: ${(e as Error).message}`);
  }).finally(() => {
    inflight.delete(category);
  });

  inflight.set(category, job);
  return job;
}

/**
 * What one price step is on this instrument, or null if the venue has not been asked yet.
 *
 * Synchronous by design: it is read on the bars path, which must not wait on a third party. The
 * first request for an unknown category answers null and starts the fetch, so the second one -
 * seconds later, on any symbol in that category - has it. The client keeps its configured value
 * until then, which is exactly the old behaviour.
 */
export function instrumentTick(venue: string, symbol: string): number | null {
  const category = venue === 'bybit' ? `bybit:${categoryOf(symbol)}` : venue;
  if (!TABLES[category]) return null;
  const c = load();
  const hit = c.ticks[`${venue}:${symbol}`];
  /* Refresh in the background once the day is up; the cached value serves meanwhile. */
  void fetchCategory(category);
  return hit ?? null;
}

/** Warm the tables at boot so the first chart of the session already has real tick sizes. */
export function warmInstrumentTicks(): void {
  for (const category of Object.keys(TABLES)) void fetchCategory(category);
}
