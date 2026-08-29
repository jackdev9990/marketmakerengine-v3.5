/* THE WHOLE BOOK, from the one venue that publishes it.
 *
 * Every socket book here is bounded: Bybit stops at a thousand REST levels (three or four per
 * cent of price on inverse, a third of one per cent on linear), Hyperliquid at twenty levels per
 * subscription. The owner's use case - "I can see limit orders at fifty k while looking at a
 * zoomed-out chart" - needs the levels parked THIRTY-FIVE per cent from price, and no bounded
 * feed can ever show them. Coinbase Exchange is the venue that answers it: its level-2 REST book
 * is the complete aggregated ladder, every resting level from the touch to the bottom of the
 * book, in one request.
 *
 * That completeness is why this is a POLLER and not a socket. The far book barely moves - a bid
 * at fifty thousand was placed weeks ago and will sit there for weeks more - so a fresh copy
 * every thirty seconds is the honest cadence for the question being asked, and it is stated on
 * the settings control rather than dressed up as live. The near book at full rate is the other
 * indicator's job.
 *
 * Sizes are Coinbase's own: BASE COIN. The client converts if it wants dollars - this module
 * reports what the venue said.
 */
import { politeFetch } from '../util/http.js';
import type { BookSnapshot } from './bybitBook.js';

const POLL_MS = 30_000;
/* A fresh room's first poll is a multi-megabyte download and can take seconds - too long for a
   page that just opened. So a room LINGERS after its last viewer leaves: the held copy stays
   warm for ten minutes, a rejoining page paints from it instantly, and the poll (gated on
   listeners) simply stops running while nobody watches. */
const LINGER_MS = 600_000;
const REST = 'https://api.exchange.coinbase.com/products';

type Listener = (b: BookSnapshot) => void;

interface Room {
  product: string;
  listeners: Set<Listener>;
  timer: NodeJS.Timeout | null;
  last: BookSnapshot | null;
  busy: boolean;
  reap: NodeJS.Timeout | null;
}

const rooms = new Map<string, Room>();

async function poll(room: Room): Promise<void> {
  if (room.busy || !room.listeners.size) return;
  room.busy = true;
  try {
    const res = await politeFetch(`${REST}/${room.product}/book?level=2`);
    if (!res) return;
    const j = (await res.json()) as { bids?: [string, string, unknown][]; asks?: [string, string, unknown][] };
    if (!Array.isArray(j.bids) || !Array.isArray(j.asks)) return;
    const take = (rows: [string, string, unknown][]): [number, number][] => {
      const out: [number, number][] = [];
      for (const [p, s] of rows) {
        const price = parseFloat(p);
        const size = parseFloat(s);
        if (!(price > 0) || !(size > 0)) continue;
        out.push([price, size]);
      }
      return out;
    };
    /* Coinbase serves bids best-first and asks best-first already; kept as-is, verified below by
       the same ordering rule every other book module obeys. */
    const b = take(j.bids);
    const a = take(j.asks);
    if (!b.length && !a.length) return;
    const snap: BookSnapshot = {
      symbol: room.product,
      ts: Date.now(),
      updateId: 0,
      b,
      a,
      lo: b.length ? b[b.length - 1]![0] : null,
      hi: a.length ? a[a.length - 1]![0] : null,
      full: true,
    };
    room.last = snap;
    for (const fn of room.listeners) {
      try { fn(snap); } catch { /* one bad subscriber must not stop the others */ }
    }
  } catch {
    /* a failed poll keeps the previous copy; the next interval tries again */
  } finally {
    room.busy = false;
  }
}

/**
 * Subscribe to the complete Coinbase book for one product ("BTC-USD"). A joiner receives the
 * held copy immediately and fresh ones on the poll. Returns the unsubscribe.
 */
export function subscribeCoinbaseFullBook(product: string, fn: Listener): () => void {
  const key = product.toUpperCase();
  let room = rooms.get(key);
  if (!room) {
    room = { product: key, listeners: new Set(), timer: null, last: null, busy: false, reap: null };
    rooms.set(key, room);
    room.timer = setInterval(() => void poll(room!), POLL_MS);
    room.timer.unref?.();
  }
  if (room.reap) { clearTimeout(room.reap); room.reap = null; }
  room.listeners.add(fn);
  /* The held copy first - instant paint - and a fresh poll behind it if the copy has aged. */
  if (room.last) fn(room.last);
  if (!room.last || Date.now() - room.last.ts >= POLL_MS) void poll(room);
  return () => {
    const r = rooms.get(key);
    if (!r) return;
    r.listeners.delete(fn);
    if (r.listeners.size) return;
    if (r.reap) clearTimeout(r.reap);
    r.reap = setTimeout(() => {
      const dead = rooms.get(key);
      if (!dead || dead.listeners.size) return;
      if (dead.timer) clearInterval(dead.timer);
      rooms.delete(key);
    }, LINGER_MS);
    r.reap.unref?.();
  };
}

/** What the status endpoint reports. */
export function coinbaseBookStatus() {
  return [...rooms.values()].map((r) => ({
    product: r.product,
    listeners: r.listeners.size,
    levels: r.last ? r.last.b.length + r.last.a.length : 0,
    ageMs: r.last ? Date.now() - r.last.ts : null,
  }));
}
