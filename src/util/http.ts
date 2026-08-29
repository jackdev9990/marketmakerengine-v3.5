/**
 * Polite HTTP for public exchange archives.
 *
 * Learned the hard way on 2026-08-18: ~5,000 HEAD requests to public.bybit.com in a few minutes
 * tripped CloudFront and every URL started returning 403 - including known-good ones. While
 * throttled, EVERY request 403s, which makes 403 look like it means "missing". It does not:
 * verified once the block cleared, Bybit returns a clean 404 for a key that does not exist
 * (2019-09-01, 2018-01-01) and 200 for one that does. 403 means throttled, full stop.
 *
 * A backfill that records 403 as "day missing" would therefore silently skip real data during any
 * throttling episode. So 403 is always retried and never treated as absence.
 *
 * Also: probing day-by-day was never necessary. GET https://public.bybit.com/trading/<SYMBOL>/
 * returns the full directory listing - 2,513 filenames for BTCUSD in one 178 KB response.
 *
 * So: one token bucket per host, bounded concurrency, exponential backoff with jitter, and a
 * caller-visible distinction between "definitely absent" (404) and "gave up" (throttled out).
 */

export interface RateLimit {
  /** sustained requests per second for this host */
  rps: number;
  /** how many requests may be in flight at once */
  concurrency: number;
}

const DEFAULT_LIMIT: RateLimit = { rps: 4, concurrency: 3 };

/** Per-host limits. Bybit is the strict one; data.binance.vision tolerates more. */
const HOST_LIMITS: Record<string, RateLimit> = {
  'public.bybit.com': { rps: 4, concurrency: 3 },
  'data.binance.vision': { rps: 8, concurrency: 6 },
  'api.exchange.coinbase.com': { rps: 8, concurrency: 4 },
};

class HostQueue {
  private inFlight = 0;
  private tokens: number;
  private lastRefill = performance.now();
  private waiters: Array<() => void> = [];

  constructor(private limit: RateLimit) {
    this.tokens = limit.rps;
  }

  private refill(): void {
    const now = performance.now();
    const elapsed = (now - this.lastRefill) / 1000;
    if (elapsed <= 0) return;
    this.tokens = Math.min(this.limit.rps, this.tokens + elapsed * this.limit.rps);
    this.lastRefill = now;
  }

  async acquire(): Promise<void> {
    for (;;) {
      this.refill();
      if (this.inFlight < this.limit.concurrency && this.tokens >= 1) {
        this.tokens -= 1;
        this.inFlight++;
        return;
      }
      await new Promise<void>((r) => {
        this.waiters.push(r);
        setTimeout(() => {
          const i = this.waiters.indexOf(r);
          if (i >= 0) {
            this.waiters.splice(i, 1);
            r();
          }
        }, 1000 / this.limit.rps);
      });
    }
  }

  release(): void {
    this.inFlight--;
    const next = this.waiters.shift();
    if (next) next();
  }
}

const queues = new Map<string, HostQueue>();

function queueFor(url: string): HostQueue {
  const host = new URL(url).host;
  let q = queues.get(host);
  if (!q) {
    q = new HostQueue(HOST_LIMITS[host] ?? DEFAULT_LIMIT);
    queues.set(host, q);
  }
  return q;
}

export class HttpGaveUp extends Error {
  constructor(
    readonly url: string,
    readonly lastStatus: number,
    readonly attempts: number,
  ) {
    super(`gave up on ${url} after ${attempts} attempts (last status ${lastStatus})`);
    this.name = 'HttpGaveUp';
  }
}

export interface PoliteOptions {
  /* POST is here for ONE reason and it is not a write. Hyperliquid's whole read API is a single
     POST endpoint - `info`, with the question in the body - so a venue that publishes candles,
     metadata and recent trades cannot be asked anything at all through a GET. Retrying it is safe
     precisely because nothing behind it changes state; the day a real write needs this, it wants
     its own path rather than this one's backoff. */
  method?: 'GET' | 'HEAD' | 'POST';
  body?: string;
  headers?: Record<string, string>;
  /** total attempts before throwing HttpGaveUp */
  attempts?: number;
  /** treat these statuses as a definite absence and resolve to null instead of retrying */
  absentOn?: number[];
  signal?: AbortSignal;
}

/**
 * Fetch with per-host rate limiting and backoff.
 * Resolves to `null` when the resource is definitely absent (404 by default).
 * Throws {@link HttpGaveUp} when retries are exhausted - never silently reports absence.
 */
export async function politeFetch(url: string, opts: PoliteOptions = {}): Promise<Response | null> {
  const { method = 'GET', body, headers, attempts = 6, absentOn = [404], signal } = opts;
  const q = queueFor(url);
  let lastStatus = 0;

  for (let attempt = 0; attempt < attempts; attempt++) {
    await q.acquire();
    let res: Response;
    try {
      res = await fetch(url, { method, headers, signal, ...(body != null ? { body } : {}) });
    } catch (e) {
      q.release();
      if (signal?.aborted) throw e;
      await backoff(attempt);
      continue;
    } finally {
      // release only after headers are in; the body is streamed by the caller
    }
    q.release();

    if (res.ok || res.status === 206) return res;
    lastStatus = res.status;
    if (absentOn.includes(res.status)) return null;

    // 403 here is usually CloudFront throttling rather than a missing key, so it is retried.
    await res.body?.cancel().catch(() => {});
    await backoff(attempt);
  }

  throw new HttpGaveUp(url, lastStatus, attempts);
}

function backoff(attempt: number): Promise<void> {
  const base = Math.min(30_000, 800 * 2 ** attempt);
  const jitter = base * 0.3 * Math.random();
  return new Promise((r) => setTimeout(r, base + jitter));
}

/** Bounded-concurrency map that preserves input order. */
export async function pool<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}
