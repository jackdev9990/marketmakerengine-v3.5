/* Resting depth over time - the source behind the liquidity heatmap.
 *
 * The heatmap already existed and drew two enormous blobs of colour, and the reason was not the
 * renderer: it was sourced from Hyperliquid, whose public L2 returns TWENTY LEVELS PER SIDE at a
 * bucketing chosen by nSigFigs. Covering three per cent of price with forty buckets means each one
 * is a hundred dollars tall, so six cells fill the screen. No renderer recovers from that. A
 * depth heatmap is a picture of where size RESTS, and forty numbers cannot draw it.
 *
 * So it comes from a venue with a real book. Bybit publishes five hundred levels on the socket and
 * a thousand over REST, which the DOM already maintains - this bins that same live book on a fixed
 * price step and keeps a ring of snapshots. Fixed is the operative word: the old source varied its
 * step between snapshots (ten in one, a hundred in the next), and a column drawn at the coarsest
 * step in its group is a column of blocks.
 *
 * One ring per symbol+step, shared by every viewer, so ten browsers watching BTC cost one book
 * subscription and one binning pass.
 */
import { subscribeBybitBook, type BookSnapshot } from './bybitBook.js';
import { niceStep } from './depthJournal.js';

/** One binned picture of the book: price -> resting size each side. */
export interface DepthSnap {
  ts: number;
  mid: number;
  /** The bin width these rows were summed at. CONSTANT for a given stream. */
  step: number;
  /** [binPrice, bidSize, askSize], bin price is the bottom of the bin. */
  bins: [number, number, number][];
  /** The honest edge of the book this was built from. */
  lo: number | null;
  hi: number | null;
}

type Listener = (snaps: DepthSnap[], seed: boolean) => void;

/* Two seconds is the reference's own cadence and the right trade: the book churns far faster, but
 * a heatmap is about what PERSISTS, and a column per 250ms is thirty thousand columns an hour that
 * all look the same. */
const SNAP_MS = 2000;
/* Twenty minutes of live ring. History beyond this is the recorder's job, not the ring's. */
const RING_MAX = 600;
/* A ceiling on rows per snapshot, so a tight step on a wide range cannot produce a payload nobody
 * can paint. Four hundred rows over a visible chart is finer than one row per pixel. */
const MAX_BINS = 400;
/* How deep to ask the book for. The DOM asks for five hundred; the heatmap wants the same ladder,
 * and asking for the same number means both share one subscription. */
const LEVELS = 500;

interface Room {
  key: string;
  symbol: string;
  step: number;
  ring: DepthSnap[];
  listeners: Set<Listener>;
  off: (() => void) | null;
  last: BookSnapshot | null;
  timer: NodeJS.Timeout | null;
}

const rooms = new Map<string, Room>();

/** Sum the book into fixed-width bins around the mid. */
function bin(book: BookSnapshot, step: number): DepthSnap | null {
  if (!book || !book.b?.length || !book.a?.length || !(step > 0)) return null;
  const bestBid = book.b[0]![0];
  const bestAsk = book.a[0]![0];
  const mid = (bestBid + bestAsk) / 2;
  if (!Number.isFinite(mid) || mid <= 0) return null;

  const rows = new Map<number, [number, number]>();
  const add = (price: number, size: number, side: 0 | 1) => {
    if (!Number.isFinite(price) || !(size > 0)) return;
    const b0 = Math.floor(price / step) * step;
    let e = rows.get(b0);
    if (!e) { e = [0, 0]; rows.set(b0, e); }
    e[side] += size;
  };
  for (const [p, s] of book.b) add(p, s, 0);
  for (const [p, s] of book.a) add(p, s, 1);

  /* Trim from the FAR side inward if the step was fine enough to blow past the row cap - the rows
     nearest the mid are the ones anyone reads, and dropping the far tail is honest about which
     end was lost. */
  let out = [...rows.entries()].map(([p, [bd, ak]]) => [p, bd, ak] as [number, number, number]);
  if (out.length > MAX_BINS) {
    out.sort((x, y) => Math.abs(x[0] - mid) - Math.abs(y[0] - mid));
    out = out.slice(0, MAX_BINS);
  }
  out.sort((x, y) => x[0] - y[0]);
  return { ts: book.ts || Date.now(), mid, step, bins: out, lo: book.lo ?? null, hi: book.hi ?? null };
}

/* AUTO STEP, and it is the journal's rule on purpose.
 *
 * The live tail and the recorded past are drawn into the same field, so they have to be binned
 * the same way - a tail at ten dollars over a history at five paints its own columns twice as
 * tall as the ones beside them, which reads as a seam at the live edge. Both now size the step
 * against the reach the venue actually serves, which is about one per cent on Bybit inverse.
 * `step<=0` from a caller means "you decide". */
function autoStep(book: BookSnapshot): number {
  const mid = (book.b[0]![0] + book.a[0]![0]) / 2;
  const lo = book.lo ?? 0;
  const hi = book.hi ?? 0;
  const reach = hi > lo ? hi - lo : mid * 0.02;
  return niceStep(Math.min(mid * 0.04, reach) / 350);
}

function roomFor(symbol: string, step: number): Room {
  const key = `${symbol}|${step}`;
  let room = rooms.get(key);
  if (room) return room;
  room = { key, symbol, step, ring: [], listeners: new Set(), off: null, last: null, timer: null };
  rooms.set(key, room);

  /* ONLY THE FULL LADDER.
   *
   * The book arrives in two cadences - the touch at every emit, the whole ladder once a second -
   * because retransmitting five hundred largely unchanged rows ten times a second is waste. A
   * heatmap wants the WHOLE thing: binning whatever arrived last meant binning the near book nine
   * frames in ten, and the near book is a hundred and fifty levels covering fifty dollars, so the
   * map drew eleven rows and called it depth. The fast frames are right for the ladder and wrong
   * for this; the full frames arrive faster than a column is taken anyway. */
  room.off = subscribeBybitBook(symbol, (b) => {
    if (b.full === false) return;
    room!.last = b;
    if (!(room!.step > 0) && b.b?.length && b.a?.length) room!.step = autoStep(b);
  }, LEVELS);
  room.timer = setInterval(() => {
    const r = rooms.get(key);
    if (!r || !r.last || !(r.step > 0)) return;
    const snap = bin(r.last, r.step);
    if (!snap) return;
    r.ring.push(snap);
    if (r.ring.length > RING_MAX) r.ring.splice(0, r.ring.length - RING_MAX);
    for (const fn of r.listeners) {
      try { fn([snap], false); } catch { /* one bad listener must not stop the rest */ }
    }
  }, SNAP_MS);
  room.timer.unref?.();
  return room;
}

/**
 * Watch binned depth for one symbol at one step. The listener is seeded with the ring so a joiner
 * sees the history that exists rather than an empty grid that fills over the next ten minutes.
 */
export function subscribeDepth(symbol: string, step: number, fn: Listener): () => void {
  const room = roomFor(symbol, step);
  room.listeners.add(fn);
  if (room.ring.length) {
    try { fn(room.ring.slice(), true); } catch { /* seed failure is the caller's problem */ }
  }
  return () => {
    room.listeners.delete(fn);
    /* The ring is kept when the last viewer leaves, for a while: a reload should land back on the
       history it just had rather than on an empty chart. The book subscription is what costs
       something, and that is released. */
    if (!room.listeners.size) {
      room.off?.();
      room.off = null;
      if (room.timer) { clearInterval(room.timer); room.timer = null; }
      rooms.delete(room.key);
    }
  };
}

export const depthStatus = () => [...rooms.values()].map((r) => ({
  symbol: r.symbol, step: r.step, ring: r.ring.length, viewers: r.listeners.size,
}));
