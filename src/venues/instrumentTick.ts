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
 * Bybit publishes it per instrument. One request per category covers every symbol in it, the
 * answer is cached in memory and on disk, and a symbol the venue does not name falls back to the
 * setting - which is now what it should always have been: an override, not the source.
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

async function fetchCategory(category: string): Promise<void> {
  const c = load();
  if (Date.now() - (c.fetchedAt[category] ?? 0) < TTL_MS) return;
  const existing = inflight.get(category);
  if (existing) return existing;

  const job = (async () => {
    /* One page holds every symbol in a category; the cursor is followed anyway, because a venue
       that adds a thousand listings should not silently truncate the table. */
    let cursor = '';
    let found = 0;
    for (let page = 0; page < 10; page++) {
      const url = `https://api.bybit.com/v5/market/instruments-info?category=${category}&limit=1000`
        + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`instruments-info ${res.status}`);
      const j = (await res.json()) as {
        result?: { list?: Array<{ symbol?: string; priceFilter?: { tickSize?: string } }>; nextPageCursor?: string };
      };
      for (const row of j.result?.list ?? []) {
        const t = Number(row.priceFilter?.tickSize);
        if (row.symbol && Number.isFinite(t) && t > 0) {
          c.ticks[`bybit:${row.symbol}`] = t;
          found++;
        }
      }
      cursor = j.result?.nextPageCursor ?? '';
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
  if (venue !== 'bybit') return null;
  const c = load();
  const hit = c.ticks[`bybit:${symbol}`];
  if (hit) {
    /* Refresh in the background once the day is up; the cached value serves meanwhile. */
    void fetchCategory(categoryOf(symbol));
    return hit;
  }
  void fetchCategory(categoryOf(symbol));
  return null;
}

/** Warm the table at boot so the first chart of the session already has real tick sizes. */
export function warmInstrumentTicks(): void {
  void fetchCategory('inverse');
  void fetchCategory('linear');
}
