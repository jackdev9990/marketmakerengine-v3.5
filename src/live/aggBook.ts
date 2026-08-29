/* ONE BOOK OUT OF SEVERAL EXCHANGES.
 *
 * A single venue's book answers "what can I trade here". The question a size actually cares about
 * is "what is there", and for a coin that trades in twenty places the answer at any price is the
 * sum across all of them. That is the one thing the reference aggregators do that this did not.
 *
 * THREE DECISIONS, and the first two are the ones that make the sum mean anything.
 *
 * 1. A COMMON UNIT. Bybit's inverse contracts are quoted in USD, its linear ones in the coin, and
 *    Hyperliquid in the coin. Adding those numbers together produces a figure with no unit, which
 *    is worse than no figure at all because it looks like one. Everything here is normalised to
 *    the BASE COIN before it is summed, and the linear contract is preferred for exactly that
 *    reason - it is already in the right unit, so nothing has to be divided by a price that is
 *    itself different on every venue.
 *
 * 2. COVERAGE IS PART OF THE ANSWER. These venues do not reach equally far and it is not close:
 *    Bybit's linear book stops around a third of one per cent from the touch, Hyperliquid reaches
 *    twenty-five. So a level half a per cent out is NOT a market-wide total, it is Hyperliquid
 *    alone - and an aggregate that does not say so is a lie told in a bigger font. Every level
 *    carries a mask of which venues contributed to it, and every venue reports the range it
 *    actually covered. The client draws both.
 *
 * 3. A COARSER QUESTION DESERVES A COARSER GRID. Prices differ between venues by the basis - a few
 *    dollars on BTC - so the union of raw levels is both enormous and finer than the answer
 *    warrants. Dollar-precise depth at the touch is what the single-venue ladder already does
 *    better; what this view is for is where size sits ACROSS the market. So levels are rolled up
 *    to a fraction of price and clipped to a band around it, and both numbers go out on the wire,
 *    because a view that quietly coarsens its own data owes the reader that fact.
 */
import { subscribeBybitBook, type BookSnapshot } from './bybitBook.js';
import { subscribeHlBook } from './hlBook.js';

/** Which venues can contribute, and the bit each one owns in a level's mask. */
export const AGG_VENUES = ['bybit', 'hyperliquid'] as const;
export type AggVenue = (typeof AGG_VENUES)[number];
const BIT: Record<AggVenue, number> = { bybit: 1, hyperliquid: 2 };

/** A level as it goes out: price, size in base coin, and who contributed. */
type AggLevel = [number, number, number];

export interface AggSnapshot {
  coin: string;
  ts: number;
  b: AggLevel[];
  a: AggLevel[];
  lo: number | null;
  hi: number | null;
  full: true;
  /** Per venue: the range it actually covered this frame, so the client can state it. */
  cover: Record<string, { lo: number; hi: number } | null>;
  /** Which venues are contributing at all - a venue that never connected is not in here. */
  venues: string[];
  /** The bucket size this frame was rolled up to, and the band it was clipped to. Stated because
   *  a view that coarsens its own data owes the reader the fact. */
  step: number;
  band: number;
}

const EMIT_MS = 200;

/* WHAT A COMBINED BOOK IS FOR, and therefore what it should carry.
 *
 * The first version emitted the raw union and truncated it to the nearest thousand levels. Both
 * halves of that were wrong. Bybit quotes a thousand levels inside a third of one per cent, so the
 * truncation threw away every Hyperliquid level past the touch - the aggregate reached 0.28% while
 * one of its own inputs reached twenty-five - and untruncated it was fifty kilobytes a frame,
 * several times a second, per viewer.
 *
 * Neither is what this view is for. Dollar-precise depth at the touch is what the single-venue
 * ladder already does better; the question here is where size sits ACROSS the market, and that is
 * a coarser question by nature. So the merge buckets to a fraction of price and clips to a band
 * around it - three per cent, which is where combined depth is actually contested and is also
 * where the second venue stops contributing at all. Past that the Hyperliquid book on its own is
 * the honest answer and is one menu row away.
 *
 * Both numbers are reported on the wire, because a view that quietly coarsens its own data owes
 * the reader that fact. */
const BAND = 0.03;
const BUCKET_FRAC = 0.0002;

/** A round-ish bucket size near `frac` of price, so the rows land on readable numbers. */
const NICE = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
function niceStep(want: number): number {
  if (!(want > 0)) return 1;
  const decade = 10 ** Math.floor(Math.log10(want));
  for (const n of NICE) if (n * decade >= want) return n * decade;
  return 10 * decade;
}

/** The symbol each venue lists a coin under. Linear on Bybit: it is quoted in the coin already. */
function symbolFor(venue: AggVenue, coin: string): string {
  return venue === 'bybit' ? `${coin}USDT` : coin;
}

interface Room {
  coin: string;
  books: Map<AggVenue, BookSnapshot>;
  offs: (() => void)[];
  listeners: Set<(s: AggSnapshot) => void>;
  timer: NodeJS.Timeout | null;
  dirty: boolean;
}

const rooms = new Map<string, Room>();

function merge(room: Room, limit: number): AggSnapshot {
  /* Summed per exact price, per side. Two venues quoting the same price is the common case near
     the touch and the whole point of the exercise; two venues quoting a price a dollar apart stay
     a dollar apart, because that is the truth and the client's own row size is what decides
     whether they belong together. */
  const bid = new Map<number, { s: number; m: number }>();
  const ask = new Map<number, { s: number; m: number }>();
  const cover: AggSnapshot['cover'] = {};
  const venues: string[] = [];

  /* The touch has to come from somewhere before anything can be bucketed around it. Taken from
     whichever venue is present rather than from a nominated one, so a single-venue frame - which
     is every frame for the first second - still produces a usable picture. */
  let mid = 0;
  for (const snap of room.books.values()) {
    const bb = snap?.b?.[0]?.[0];
    const ba = snap?.a?.[0]?.[0];
    if (bb && ba) { mid = (bb + ba) / 2; break; }
  }
  const step = mid > 0 ? niceStep(mid * BUCKET_FRAC) : 0;
  const floorP = mid > 0 ? mid * (1 - BAND) : 0;
  const ceilP = mid > 0 ? mid * (1 + BAND) : Infinity;

  for (const [venue, snap] of room.books) {
    if (!snap) continue;
    venues.push(venue);
    const bit = BIT[venue];
    let lo = Infinity;
    let hi = -Infinity;
    const take = (rows: [number, number][], into: Map<number, { s: number; m: number }>, dir: number) => {
      for (const [price, size] of rows ?? []) {
        if (!(price > 0) || !(size > 0)) continue;
        /* Coverage is measured on what the venue SENT, not on what survived the clip - it is a
           statement about the venue, and clipping it would make every venue look identical. */
        if (price < lo) lo = price;
        if (price > hi) hi = price;
        if (price < floorP || price > ceilP) continue;
        /* Bids down, asks up: a bucket must never claim liquidity at a better price than where it
           rests, the same rule the ladder buckets by. */
        const b = step > 0
          ? (dir < 0 ? Math.floor(price / step) * step : Math.ceil(price / step) * step)
          : price;
        const key = +b.toFixed(8);
        const cur = into.get(key);
        if (cur) { cur.s += size; cur.m |= bit; } else into.set(key, { s: size, m: bit });
      }
    };
    take(snap.b as [number, number][], bid, -1);
    take(snap.a as [number, number][], ask, +1);
    cover[venue] = Number.isFinite(lo) ? { lo, hi } : null;
  }

  const b: AggLevel[] = [...bid.entries()]
    .sort((x, y) => y[0] - x[0]).slice(0, limit)
    .map(([p, v]) => [p, v.s, v.m] as AggLevel);
  const a: AggLevel[] = [...ask.entries()]
    .sort((x, y) => x[0] - y[0]).slice(0, limit)
    .map(([p, v]) => [p, v.s, v.m] as AggLevel);

  return {
    coin: room.coin,
    ts: Date.now(),
    b,
    a,
    lo: b.length ? b[b.length - 1]![0] : null,
    hi: a.length ? a[a.length - 1]![0] : null,
    full: true,
    cover,
    venues,
    step,
    band: BAND,
  };
}

/**
 * Subscribe to a combined book for one coin. Returns the unsubscribe.
 *
 * Every venue is optional in practice: one that refuses a symbol simply never contributes, the
 * others carry on, and its absence shows up as a missing entry in `cover` rather than as an error.
 * A coin listed on one venue and not another is the normal case, not a failure.
 */
export function subscribeAggBook(
  coin: string,
  fn: (s: AggSnapshot) => void,
  levels = 1000,
): () => void {
  const key = coin.toUpperCase();
  let room = rooms.get(key);
  if (!room) {
    room = { coin: key, books: new Map(), offs: [], listeners: new Set(), timer: null, dirty: false };
    rooms.set(key, room);

    for (const venue of AGG_VENUES) {
      const sym = symbolFor(venue, key);
      try {
        const off = venue === 'hyperliquid'
          ? subscribeHlBook(sym, (snap: BookSnapshot) => {
            room!.books.set(venue, snap);
            room!.dirty = true;
          })
          : subscribeBybitBook(sym, (snap: BookSnapshot) => {
            /* The near-only frames the Bybit module emits between deep ones would shrink this
               venue's contribution nine frames out of ten and make the aggregate pulse. Only
               whole ladders are taken; the deep beat is once a second, which is the right cadence
               for a picture of the entire market anyway. */
            if (snap.full === false) return;
            room!.books.set(venue, snap);
            room!.dirty = true;
          }, levels);
        room.offs.push(off);
      } catch {
        /* a venue that will not take this symbol simply does not appear in the answer */
      }
    }

    room.timer = setInterval(() => {
      const r = rooms.get(key);
      if (!r || !r.dirty || !r.listeners.size || !r.books.size) return;
      r.dirty = false;
      const snap = merge(r, levels);
      for (const l of r.listeners) {
        try { l(snap); } catch { /* one bad subscriber must not stop the others */ }
      }
    }, EMIT_MS);
    room.timer.unref?.();
  }

  room.listeners.add(fn);
  return () => {
    const r = rooms.get(key);
    if (!r) return;
    r.listeners.delete(fn);
    if (r.listeners.size) return;
    for (const off of r.offs) {
      try { off(); } catch { /* closing anyway */ }
    }
    if (r.timer) clearInterval(r.timer);
    rooms.delete(key);
  };
}

/** What the status endpoint reports. */
export function aggBookStatus() {
  return [...rooms.values()].map((r) => ({
    coin: r.coin,
    venues: [...r.books.keys()],
    listeners: r.listeners.size,
  }));
}
