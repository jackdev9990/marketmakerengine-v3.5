/* Live order book from Hyperliquid, and the reach here is the whole point.
 *
 * THE PROBLEM WITH THIS VENUE'S BOOK, and the thing that makes it better than the others.
 *
 * Hyperliquid's `l2Book` returns TWENTY LEVELS PER SIDE and no more, whatever you ask. Read once
 * at full precision that is a book covering plus or minus a quarter of one tenth of a per cent of
 * BTC - forty numbers describing thirty-eight dollars - which is why the first version of the
 * heatmap that sourced from here drew two coloured blobs.
 *
 * But the twenty levels are BUCKETS, and `nSigFigs` sets how wide a bucket is. Measured on
 * 2026-08-22 with BTC at 77.3k:
 *
 *     nSigFigs   bucket     twenty levels cover
 *     (none)     $1         -0.025% / +0.025%
 *     5          $10        -0.025% / +0.025%
 *     4          $100       -0.25%  / +0.25%
 *     3          $100       -2.5%   / +2.5%
 *     2          $1000      -25%    / +25%
 *
 * So the venue will tell you where size is parked twenty-five per cent away - a thing NO other
 * venue here will answer at any price. Bybit stops at three per cent on inverse and a third of one
 * on linear; Binance stops at a fifth of one. It just will not tell you at fine granularity, and
 * asking at one granularity means choosing between the touch and the horizon.
 *
 * SO DO NOT CHOOSE. Four subscriptions per coin, one per tier, merged outward: the finest tier
 * owns the prices it covers, and each coarser tier contributes ONLY beyond the last one's edge.
 * The result is a single ladder that is dollar-precise at the spread and still reaches a quarter
 * of the way down the chart - which is exactly how a book is read, in detail where you are trading
 * and in shape where you are not.
 *
 * Same discipline as the Bybit module's REST seed, for the same reason: a coarser source may
 * EXTEND a finer one and must never overwrite it. Here it is enforced by construction rather than
 * by a merge rule, because each tier arrives in its own message and is kept in its own map.
 */
import type { BookSnapshot } from './bybitBook.js';

const WS_URL = 'wss://api.hyperliquid.xyz/ws';

/* The tiers, finest first. `null` is the venue's own default - full precision - and the rest are
 * nSigFigs values. Five tiers rather than four because the default and nSigFigs 5 cover the same
 * ground on a five-figure asset but not on a cheap one, where the default is finer. */
const TIERS: Array<number | null> = [null, 4, 3, 2];

/* Hyperliquid pushes a book message per tier on every change, and four tiers times a busy coin is
 * a lot of frames for a human to read. Same conflation as the Bybit book, same reasoning: ten
 * frames a second is past the point where the eye reads motion rather than redraws. */
const EMIT_MS = 100;

type Listener = (b: BookSnapshot) => void;

interface Room {
  coin: string;
  symbol: string;
  /** One map per tier, so a coarse update can never land on a fine level. */
  bids: Map<number, number>[];
  asks: Map<number, number>[];
  ts: number;
  ready: boolean;
  dirty: boolean;
  listeners: Set<Listener>;
  timer: NodeJS.Timeout | null;
}

const rooms = new Map<string, Room>();
let ws: WebSocket | null = null;
let retry = 0;
let pingTimer: NodeJS.Timeout | null = null;

/** `BTC-USD` and `HYPE-USD` are how this app names them; the venue calls them `BTC`, `HYPE`. */
export const coinOf = (symbol: string): string => String(symbol).replace(/-USD$/i, '').replace(/USD$/i, '');

function applyTier(side: Map<number, number>, rows: Array<{ px: string; sz: string }>): void {
  side.clear();
  for (const r of rows ?? []) {
    const px = parseFloat(r.px);
    const sz = parseFloat(r.sz);
    if (!Number.isFinite(px) || !Number.isFinite(sz) || sz === 0) continue;
    side.set(px, sz);
  }
}

/* MERGE OUTWARD. The finest tier is taken whole; every coarser tier contributes only what lies
 * beyond the edge of everything already taken. A coarse bucket that straddles the fine edge is
 * dropped rather than trimmed: its size includes liquidity the fine tier has already reported, and
 * counting that twice is worse than a one-bucket gap. */
function merge(maps: Map<number, number>[], dir: -1 | 1): [number, number][] {
  const out: [number, number][] = [];
  let edge: number | null = null;
  for (const m of maps) {
    if (!m.size) continue;
    const rows = [...m.entries()].sort((x, y) => (dir < 0 ? y[0] - x[0] : x[0] - y[0])) as [number, number][];
    for (const row of rows) {
      if (edge !== null && (dir < 0 ? row[0] >= edge : row[0] <= edge)) continue;
      out.push(row);
    }
    const last = rows[rows.length - 1];
    if (last) edge = edge === null ? last[0] : (dir < 0 ? Math.min(edge, last[0]) : Math.max(edge, last[0]));
  }
  return out;
}

function emit(room: Room): void {
  if (!room.dirty || !room.ready || !room.listeners.size) return;
  room.dirty = false;
  const b = merge(room.bids, -1);
  const a = merge(room.asks, 1);
  if (!b.length && !a.length) return;
  const snap: BookSnapshot = {
    symbol: room.symbol,
    ts: room.ts,
    updateId: 0,
    b,
    a,
    lo: b.length ? b[b.length - 1]![0] : null,
    hi: a.length ? a[a.length - 1]![0] : null,
    /* Always the whole ladder. The near/deep split the Bybit module needs exists because that
       book is a thousand levels and retransmitting the far ones is waste; this one is eighty
       rows total, which costs less than the flag would. */
    full: true,
  };
  for (const fn of room.listeners) {
    try {
      fn(snap);
    } catch {
      /* one bad subscriber must not stop the others */
    }
  }
}

function subscribeAll(room: Room): void {
  if (!ws || ws.readyState !== 1) return;
  for (const sig of TIERS) {
    const subscription: Record<string, unknown> = { type: 'l2Book', coin: room.coin };
    if (sig !== null) subscription.nSigFigs = sig;
    try {
      ws.send(JSON.stringify({ method: 'subscribe', subscription }));
    } catch {
      /* the reconnect path resubscribes everything */
    }
  }
}

function onMessage(raw: string): void {
  let msg: any;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (msg?.channel !== 'l2Book' || !msg.data?.coin) return;
  const room = [...rooms.values()].find((r) => r.coin === msg.data.coin);
  if (!room) return;

  /* WHICH TIER THIS IS, worked out from the data rather than taken from the message - the venue
     does not echo nSigFigs back. The bucket width is the gap between adjacent levels, and the
     tier is whichever subscription would produce it. Getting this wrong would overwrite the fine
     tier with a coarse one, so it falls back to the finest slot only when there is genuinely one
     level to measure, where the distinction cannot matter. */
  const levels = msg.data.levels ?? [];
  const idx = tierIndexOf(levels[0] ?? [], levels[1] ?? []);
  applyTier(room.bids[idx]!, levels[0] ?? []);
  applyTier(room.asks[idx]!, levels[1] ?? []);
  room.ts = Number(msg.data.time) || Date.now();
  room.ready = true;
  room.dirty = true;
}

/* The bucket width, read off the levels themselves, mapped to a tier slot. Slots are ordered
 * finest to coarsest, so a wider gap means a later slot. */
function tierIndexOf(bids: Array<{ px: string }>, asks: Array<{ px: string }>): number {
  const gap = (rows: Array<{ px: string }>): number => {
    if (!rows || rows.length < 2) return NaN;
    let smallest = Infinity;
    for (let i = 1; i < rows.length; i++) {
      const d = Math.abs(parseFloat(rows[i]!.px) - parseFloat(rows[i - 1]!.px));
      if (d > 0 && d < smallest) smallest = d;
    }
    return smallest;
  };
  const g = Math.min(gap(bids), gap(asks));
  if (!Number.isFinite(g)) return 0;
  const ref = Math.abs(parseFloat((bids[0] ?? asks[0])?.px ?? '0')) || 1;
  /* How many significant figures a bucket of this width keeps, at a price of this size: the
     price's digit count, less the bucket's. A $10 bucket on a $77,000 price keeps four - 77,010
     is four figures and a zero.
     
     This was written as one rounded division and came out a figure too fine, which was not a
     cosmetic error: nSigFigs 4 then scored a tie with the raw tier, the tie went to the earlier
     slot, and the coarse book overwrote the fine one on arrival. The ladder reached twenty-five
     per cent and reported a ten-dollar spread on a venue whose spread is a dollar - deep and
     blunt, which is the exact failure this whole module exists to avoid. */
  const digits = Math.floor(Math.log10(ref)) + 1;
  const sig = digits - Math.round(Math.log10(g));

  /* Anything at least as fine as the finest NAMED tier belongs to the raw one, whatever its
     figure count - a cheap coin's raw book carries more of them than BTC's. */
  const finestNamed = Math.max(...TIERS.filter((t): t is number => t !== null));
  if (sig >= finestNamed + 1) return 0;
  const exact = TIERS.findIndex((t) => t === sig);
  if (exact >= 0) return exact;
  /* No exact match means an unexpected width; take the nearest COARSER slot rather than a finer
     one, because putting coarse rows in a fine slot is the mistake that loses the touch. */
  for (let i = TIERS.length - 1; i >= 1; i--) {
    const t = TIERS[i];
    if (typeof t === 'number' && t <= sig) return i;
  }
  return TIERS.length - 1;
}

function connect(): void {
  if (ws) return;
  const sock = new WebSocket(WS_URL);
  ws = sock;

  sock.addEventListener('open', () => {
    retry = 0;
    for (const room of rooms.values()) subscribeAll(room);
    console.log(`[hlbook] connected (${[...rooms.values()].map((r) => r.coin).join(', ')})`);
  });
  sock.addEventListener('message', (ev: any) => onMessage(String(ev.data)));

  const drop = () => {
    if (ws !== sock) return;
    ws = null;
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    /* A dropped socket means every tier is stale, and a stale coarse tier merged under a fresh
       fine one is a ladder that is half current - worse than one that is briefly empty. */
    for (const room of rooms.values()) {
      room.ready = false;
      for (const m of room.bids) m.clear();
      for (const m of room.asks) m.clear();
    }
    if (!rooms.size) return;
    const wait = Math.min(30_000, 1000 * 2 ** retry++);
    console.log(`[hlbook] disconnected, retrying in ${wait}ms`);
    setTimeout(connect, wait).unref?.();
  };
  sock.addEventListener('close', drop);
  sock.addEventListener('error', drop);

  pingTimer = setInterval(() => {
    try {
      if (ws === sock) sock.send(JSON.stringify({ method: 'ping' }));
      else if (pingTimer) clearInterval(pingTimer);
    } catch {
      if (pingTimer) clearInterval(pingTimer);
    }
  }, 30_000);
  pingTimer.unref?.();
}

/** Subscribe to one symbol's book. Returns an unsubscribe function. */
export function subscribeHlBook(symbol: string, fn: Listener): () => void {
  const coin = coinOf(symbol);
  let room = rooms.get(coin);
  if (!room) {
    room = {
      coin,
      symbol,
      bids: TIERS.map(() => new Map<number, number>()),
      asks: TIERS.map(() => new Map<number, number>()),
      ts: 0,
      ready: false,
      dirty: false,
      listeners: new Set(),
      timer: null,
    };
    rooms.set(coin, room);
    room.timer = setInterval(() => emit(room!), EMIT_MS);
    room.timer.unref?.();
    connect();
    subscribeAll(room);
  }
  room.listeners.add(fn);

  return () => {
    room!.listeners.delete(fn);
    if (room!.listeners.size) return;
    if (ws && ws.readyState === 1) {
      for (const sig of TIERS) {
        const subscription: Record<string, unknown> = { type: 'l2Book', coin };
        if (sig !== null) subscription.nSigFigs = sig;
        try {
          ws.send(JSON.stringify({ method: 'unsubscribe', subscription }));
        } catch {
          /* closing anyway */
        }
      }
    }
    if (room!.timer) clearInterval(room!.timer);
    rooms.delete(coin);
  };
}

/** What the status endpoint reports, so a stale book is visible rather than silently wrong. */
export function hlBookStatus() {
  return {
    connected: !!ws,
    rooms: [...rooms.values()].map((r) => ({
      coin: r.coin,
      ready: r.ready,
      tiers: r.bids.map((m, i) => ({ tier: TIERS[i], levels: m.size + r.asks[i]!.size })),
      listeners: r.listeners.size,
      ageMs: r.ts ? Date.now() - r.ts : null,
    })),
  };
}
