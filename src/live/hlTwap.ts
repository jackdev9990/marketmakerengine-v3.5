/* TWAPs, from the one place they are visible without running a node.
 *
 * The reference channel publishes them beside the liquidations - "#xyz:DRAM TWAP Started: Buy
 * $11.40M over 2.5h ($76.01K/min) (194.0K)" - and they are the other half of what a desk keeps
 * this window open for. A liquidation is what already happened to somebody; a TWAP is somebody
 * telling you, in advance and in public, that they intend to buy eleven million dollars of
 * something over the next two and a half hours.
 *
 * THE TELL IS THE ZERO HASH, and it was found by accident while chasing something else.
 *
 * Every ordinary fill on Hyperliquid carries the hash of the transaction that placed the order.
 * A quarter of the public tape carries `0x000...0` instead, and those trades have a second odd
 * property: neither participant's `userFills` contains them. Both facts have the same cause -
 * a TWAP slice is not placed by a signed action, so there is no transaction to name, and its
 * fills live in `userTwapSliceFills` rather than in `userFills`. Verified directly: eighteen of
 * sixty active wallets returned slice fills, and every one of those fills carried the zero hash.
 *
 * So the public tape names, for free and for everybody, which wallet is running a TWAP on which
 * coin right now. What it does not carry is the ORDER - the total size, the duration, the side -
 * and that is what makes the message worth reading. `twapHistory` returns it exactly, one request
 * per wallet, and a wallet is only asked once per coin per half hour because a TWAP that runs for
 * two hours is one event and not two hundred slices.
 *
 * WHAT THIS CANNOT SEE, said plainly: a TWAP that has not filled a single slice yet is invisible
 * here, because there is nothing on the tape to notice. Hyperdash sees those because they read
 * Hyperliquid's own transaction stream from a node. Ours arrives at the first slice, which in
 * practice is within thirty seconds of the order being placed.
 */

/* Every /info call in this module is tagged `x-lc-hl: background` in its headers: it is always-on
   work nobody is waiting on, and the process's weight accountant (live/hlBudget.ts) must let a
   browser's own request past it. The venue meters by weight per IP, and the IP is shared with
   whoever is sitting at the machine. */
const INFO_URL = 'https://api.hyperliquid.xyz/info';

/** What the feed is handed. Shaped like every other row so it travels the same pipe. */
export interface TwapStart {
  ts: number;
  coin: string;
  /** a buy TWAP accumulates long exposure, a sell one sheds it - the row says Buy or Sell */
  side: 'long' | 'short';
  /** units of the instrument, which is the figure the reference prints last: "(194.0K)" */
  size: number;
  /** notional at the mark when it started */
  usd: number;
  address: string;
  /** how long the order runs, in minutes: 150 is their "2.5h" */
  minutes: number;
  method: string;
  kind: 'twap';
}

/* TEN MILLION, MEASURED OFF THE REFERENCE CHANNEL RATHER THAN GUESSED.

   This was 250_000, which is the reason the feed filled up with orders nobody would call news:
   Hyperliquid prints roughly twenty-four TWAPs an hour over that floor. Hyperdash's Flows channel
   published SEVENTY-NINE in twenty days - one every six hours - and the smallest three were
   $10.00M to the cent. That is a threshold, not a coincidence.

   Re-measure with tools/hyperdash-flows-scrape.mjs + tools/hyperdash-flows-thresholds.mjs; the
   twenty-day sample it reads is in tools/fixtures/hyperdash-flows-history.txt. */
const TWAP_USD = Number(process.env.HL_TWAP_USD ?? 10_000_000);

/* One wallet, one coin, one question per half hour. A TWAP prints a slice every thirty seconds for
   hours, so without this the same order would raise a lookup two hundred times. */
const ASK_TTL_MS = Number(process.env.HL_TWAP_ASK_TTL_MS ?? 30 * 60_000);

/* A ceiling on twapHistory calls, because this shares the /info budget with the liquidation map.
   The steady-state need is a handful a minute - new wallet-coin pairs, not slices - but the first
   minute after a restart is not steady state: every wallet with a TWAP already running looks new
   at once. Measured on production at boot: 152 candidates in the first minute. Twenty a minute is
   four hundred of the box's weight, which there is room for now that the liquidation feed asks its
   own question over a socket. */
const ASKS_PER_MIN = Number(process.env.HL_TWAP_ASKS_MIN ?? 20);

/* WHAT THE CEILING DOES TO WHAT IT CANNOT TAKE, and the first version got this wrong in the way
   that hides itself. A capped candidate was DROPPED - and its wallet-coin pair had already been
   stamped, so nothing would ask about it again for half an hour. The first minute after a restart
   turned away 108 wallets and forgot them, which is not a delay, it is a silent hole in coverage.
   They wait instead. A TWAP runs for hours and the freshness window is ten minutes wide, so a
   candidate asked about three minutes late is still the same announcement. */
const QUEUE_MAX = Number(process.env.HL_TWAP_QUEUE ?? 400);

/* How stale a start may be and still be announced. A TWAP found mid-flight is not news - it is a
   thing that was already happening - and republishing it every time the process restarts would be
   worse than not having it. */
const FRESH_MS = Number(process.env.HL_TWAP_FRESH_MS ?? 10 * 60_000);

/* Mid prices, for the notional. `allMids` is one of the venue's cheap calls and this holds the
   whole universe, so a TWAP on any coin can be priced without a request of its own. The builder
   dexes answer separately - `xyz:` names are absent from the main response entirely. */
const MIDS_MS = 30_000;
const DEXES = ['', ...String(process.env.HL_TWAP_DEXES ?? 'xyz').split(',').map((s) => s.trim()).filter(Boolean)];

const mids = new Map<string, number>();
const askedAt = new Map<string, number>();
const announced = new Set<number>();
const queue: string[] = [];
/* Wallets the venue has said out loud placed a TWAP, which is a fact rather than a suspicion.
   Small, because placements arrive at about one a minute and anything waiting behind sixty of
   them is outside the freshness window anyway. */
const urgent: string[] = [];
const URGENT_MAX = 60;
const queued = new Set<string>();
let asksThisMinute = 0;
let minuteAt = 0;
let started = false;
let startedAt = 0;
let sink: ((e: TwapStart) => void) | null = null;

const status = {
  /* `errors` is the TWAP lookups only. The mid poller used to share it, and 111 of them over an
     evening could not be told apart: a rate-limited lookup loses a TWAP, a failed mid poll loses
     nothing because the last price is still in the map. One counter answered neither question. */
  slices: 0, orders: 0, candidates: 0, asks: 0, errors: 0, midErrors: 0, found: 0, mids: 0, waiting: 0, dropped: 0,
};

/* WHAT SIZE IS A TWAP, ACTUALLY.
 *
 * The floor is ten million because that is where the reference channel's own floor sits, measured
 * off twenty days of it and held there by verify:flowsfilters. So a night with no TWAP rows is
 * parity working, not a hole - and the way to know which of those it is, on any given night, is to
 * count what the floor turned away rather than to reason about it.
 *
 * It costs nothing: by the time a start reaches this line its notional is already computed. Every
 * discovered start is counted into a decade band whatever the floor then does with it, and the
 * status reports starts per hour at or above each decade. If the reference channel ever moves its
 * floor, this says immediately what following it would cost or buy in rows a reader sees.
 *
 * Decades, because the answer is an order of magnitude rather than a number. */
const BANDS = [10_000, 100_000, 1_000_000, 10_000_000, 100_000_000];
const bandCount = new Array(BANDS.length + 1).fill(0);
let bandSince = 0;
function countBand(usd: number) {
  if (!bandSince) bandSince = Date.now();
  let i = 0;
  while (i < BANDS.length && usd >= (BANDS[i] as number)) i++;
  bandCount[i] = (bandCount[i] ?? 0) + 1;
}
/* Read as: how many starts an hour land at or above each decade, at the rate seen so far. */
function bandReport() {
  const hours = bandSince ? (Date.now() - bandSince) / 3_600_000 : 0;
  const out: Record<string, number> = {};
  let atOrAbove = 0;
  for (let i = bandCount.length - 1; i >= 1; i--) {
    atOrAbove += bandCount[i] ?? 0;
    out[`>=${(BANDS[i - 1] as number) / 1000}K`] = hours > 0.02 ? Math.round((atOrAbove / hours) * 10) / 10 : atOrAbove;
  }
  return { perHour: out, seen: bandCount.reduce((a, b) => a + b, 0), hours: Math.round(hours * 100) / 100 };
}

export const hlTwapStatus = () => ({
  ...status,
  queued: queue.length,
  urgent: urgent.length,
  announced: announced.size,
  floorUsd: TWAP_USD,
  sizes: bandReport(),
});

async function refreshMids(): Promise<void> {
  for (const dex of DEXES) {
    try {
      const res = await fetch(INFO_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-lc-hl': 'background' },
        body: JSON.stringify(dex ? { type: 'allMids', dex } : { type: 'allMids' }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) { status.midErrors++; continue; }
      const obj = await res.json() as Record<string, string>;
      for (const [k, v] of Object.entries(obj ?? {})) {
        const n = Number(v);
        /* The spot pairs come back as @index keys and a perp name is never numeric, so this drops
           them without needing to know the venue's naming scheme. */
        if (Number.isFinite(n) && n > 0 && !/^[@#]/.test(k)) mids.set(k, n);
      }
    } catch { status.midErrors++; }
  }
  status.mids = mids.size;
}

/* THE ORDER ITSELF, from Hyperliquid's global transaction stream - see hlChain.ts.
 *
 * The tape route below infers a TWAP from its FILLS, so it cannot see one until a slice has
 * printed and it cannot see one that never fills at all. A `twapOrder` action is the order being
 * placed, and it arrives seconds before the first slice.
 *
 * It still asks twapHistory rather than reading the action's own fields. The action names its
 * asset by ID - 110054 for a builder-dex market - and turning an id back into a coin means
 * carrying a map of three universes that changes whenever a market is listed. twapHistory answers
 * with the coin's NAME, the exact size, the duration and the side, which is the whole row. So the
 * stream decides WHEN to ask and the venue still decides WHAT is true; and because a placement is
 * a fact rather than a guess, it skips the per-coin cooldown the tape route needs. */
export function noteTwapOrder(address: string): void {
  if (!started || !address) return;
  status.orders++;
  if (queued.has(address)) return;
  queued.add(address);
  /* ITS OWN QUEUE, drained first. Sharing the tape's would have been a bug rather than a shortcut:
     that one is a FIFO trimmed from the front, because its front is its oldest entry, and a
     placement pushed to the front to jump the line would be the first thing evicted under the
     load that makes jumping the line matter. Two disciplines, two queues. */
  urgent.push(address);
  while (urgent.length > URGENT_MAX) {
    const gone = urgent.shift()!;
    queued.delete(gone);
    status.dropped++;
  }
}

/** THE TELL. One zero-hash trade means this wallet is working a TWAP on this coin. */
export function noteTwapSlice(address: string, coin: string): void {
  if (!started || !address || !coin) return;
  status.slices++;
  const key = `${address}|${coin}`;
  const now = Date.now();
  if (now - (askedAt.get(key) ?? 0) < ASK_TTL_MS) return;
  askedAt.set(key, now);
  if (askedAt.size > 8000) {
    for (const [k, t] of askedAt) if (now - t > ASK_TTL_MS) askedAt.delete(k);
  }
  status.candidates++;
  if (queued.has(address)) return;
  queued.add(address);
  queue.push(address);
  /* Bounded, and it gives up the OLDEST rather than refusing the newest: a candidate that has been
     waiting long enough to fall off this end is one whose start is already outside the freshness
     window, so asking about it would cost a request and publish nothing. Its stamp goes with it,
     so the next slice from that wallet raises it again rather than being cached away. */
  while (queue.length > QUEUE_MAX) {
    const gone = queue.shift()!;
    queued.delete(gone);
    status.dropped++;
    for (const k of askedAt.keys()) if (k.startsWith(`${gone}|`)) askedAt.delete(k);
  }
}

/* A REFUSED ASK IS NOT AN ANSWERED ONE, and this is the same mistake in a second place.
 *
 * The wallet-coin pair is stamped before the request goes out, so a refusal used to retire that
 * wallet for the full half hour - and refusals arrive in bursts, because the venue meters the
 * whole box. Eighteen of the first sixty asks after a restart came back refused, and every one of
 * them was a TWAP this process would then never look at again. Forgetting the stamp lets the next
 * slice from that wallet - thirty seconds later, since a TWAP keeps printing - raise it again. */
function forget(address: string): void {
  for (const k of askedAt.keys()) if (k.startsWith(`${address}|`)) askedAt.delete(k);
}

/* A 429 is the venue saying the whole IP is over, not that this wallet is unwelcome. Asking harder
   is exactly wrong; the queue is holding anyway and a TWAP is ten minutes wide. */
const REFUSED_PAUSE_MS = 20_000;
let refusedAt = 0;

async function ask(address: string): Promise<void> {
  status.asks++;
  try {
    const res = await fetch(INFO_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lc-hl': 'background' },
      body: JSON.stringify({ type: 'twapHistory', user: address }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      status.errors++;
      if (res.status === 429) refusedAt = Date.now();
      forget(address);
      return;
    }
    const rows = await res.json() as Array<{ time?: number; twapId?: number; state?: Record<string, any>; status?: { status?: string } }>;
    if (!Array.isArray(rows)) return;
    const now = Date.now();
    for (const r of rows) {
      if (String(r.status?.status ?? '') !== 'activated') continue;
      const id = Number(r.twapId);
      if (!Number.isFinite(id) || announced.has(id)) continue;
      const st = r.state ?? {};
      const ts = Number(st.timestamp) || (Number(r.time) || 0) * 1000;
      /* Only starts, and only recent ones - see FRESH_MS. `startedAt` is the same guard the
         liquidation feed uses: nothing from before this process was watching. */
      if (!Number.isFinite(ts) || ts < startedAt || now - ts > FRESH_MS) continue;
      const coin = String(st.coin ?? '');
      const size = Math.abs(Number(st.sz));
      const minutes = Number(st.minutes) || 0;
      if (!coin || !Number.isFinite(size) || size <= 0 || !minutes) continue;
      /* Priced at the mid, or at what it has already executed if the mid is unknown - which is the
         case for a coin on a builder dex this process is not tracking mids for. */
      const executed = Number(st.executedNtl);
      const executedSz = Number(st.executedSz);
      const px = mids.get(coin) ?? (executedSz > 0 && Number.isFinite(executed) ? executed / executedSz : 0);
      if (!px) continue;
      const usd = size * px;
      announced.add(id);
      if (announced.size > 5000) { for (const v of announced) { announced.delete(v); break; } }
      countBand(usd);
      if (usd < TWAP_USD) continue;
      status.found++;
      sink?.({
        ts,
        coin,
        side: st.side === 'B' ? 'long' : 'short',
        size,
        usd,
        address,
        minutes,
        method: 'twap',
        kind: 'twap',
      });
    }
  } catch {
    status.errors++;
    forget(address);
  }
}

function pump(): void {
  const now = Date.now();
  if (now - refusedAt < REFUSED_PAUSE_MS) return;
  if (now - minuteAt > 60_000) { minuteAt = now; asksThisMinute = 0; }
  while (urgent.length || queue.length) {
    if (asksThisMinute >= ASKS_PER_MIN) { status.waiting = urgent.length + queue.length; return; }
    const addr = (urgent.length ? urgent.shift() : queue.shift())!;
    queued.delete(addr);
    asksThisMinute++;
    void ask(addr);
  }
  status.waiting = 0;
}

/** Start watching. The sink is how a start reaches the feed - see src/live/hlLiq.ts. */
export function startHlTwap(emit: (e: TwapStart) => void): void {
  if (started) return;
  started = true;
  startedAt = Date.now();
  sink = emit;
  void refreshMids();
  setInterval(() => { void refreshMids(); }, MIDS_MS).unref?.();
  /* Drained on a timer rather than on arrival: slices land in bursts of a dozen and the ceiling is
     per minute, so a queue that empties itself steadily spends it on distinct wallets. */
  setInterval(pump, 2000).unref?.();
}
