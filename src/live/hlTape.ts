/* Hyperliquid's trade tape, in the shape the rest of the app already speaks.
 *
 * The book panel shows a ladder and a tape side by side, and a tape column that is empty because
 * the venue is not wired reads as a broken panel rather than as an unbuilt one. So this exists for
 * the same reason the book module does: the DOM has to work on the venue this project's other
 * halves - the liquidation map, the wallet tracker, the flow feed - are all pointed at.
 *
 * One socket for every coin anyone is watching, and one subscription per coin. The liquidation
 * probe keeps its OWN socket to the same host on purpose: it subscribes to forty coins it chose
 * for its own reasons and unsubscribing a coin here must not silence it there.
 */

const WS_URL = 'wss://api.hyperliquid.xyz/ws';

/** The wire shape every tape consumer in this app already reads. */
export interface TapePrint {
  ts: number;
  price: number;
  size: number;
  side: 'buy' | 'sell';
}

type Listener = (prints: TapePrint[]) => void;

interface Room {
  coin: string;
  listeners: Set<Listener>;
  pending: TapePrint[];
  timer: NodeJS.Timeout | null;
}

/* Prints are batched rather than forwarded one at a time. A busy coin trades faster than a
 * server-sent event is worth writing, and the client appends a batch as cheaply as a single. */
const FLUSH_MS = 250;

const rooms = new Map<string, Room>();
let ws: WebSocket | null = null;
let retry = 0;

export const coinOf = (symbol: string): string => String(symbol).replace(/-USD$/i, '').replace(/USD$/i, '');

function flush(room: Room): void {
  if (!room.pending.length || !room.listeners.size) {
    room.pending.length = 0;
    return;
  }
  const batch = room.pending.slice();
  room.pending.length = 0;
  for (const fn of room.listeners) {
    try {
      fn(batch);
    } catch {
      /* one bad subscriber must not stop the others */
    }
  }
}

function subscribe(coin: string): void {
  if (!ws || ws.readyState !== 1) return;
  try {
    ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin } }));
  } catch {
    /* the reconnect path resubscribes everything */
  }
}

function connect(): void {
  if (ws) return;
  const sock = new WebSocket(WS_URL);
  ws = sock;

  sock.addEventListener('open', () => {
    retry = 0;
    for (const coin of rooms.keys()) subscribe(coin);
  });

  sock.addEventListener('message', (ev: any) => {
    let msg: any;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (msg?.channel !== 'trades' || !Array.isArray(msg.data)) return;
    for (const t of msg.data) {
      const room = rooms.get(String(t.coin ?? ''));
      if (!room) continue;
      const price = Number(t.px);
      const size = Number(t.sz);
      if (!Number.isFinite(price) || !Number.isFinite(size)) continue;
      /* The venue names the AGGRESSOR: B is a buy that lifted the offer. That is the same
         convention the Bybit tape uses, so the tape column colours the same way on both. */
      room.pending.push({ ts: Number(t.time) || Date.now(), price, size, side: t.side === 'B' ? 'buy' : 'sell' });
    }
  });

  const drop = () => {
    if (ws !== sock) return;
    ws = null;
    if (!rooms.size) return;
    const wait = Math.min(30_000, 1000 * 2 ** retry++);
    setTimeout(connect, wait).unref?.();
  };
  sock.addEventListener('close', drop);
  sock.addEventListener('error', drop);
}

/** Subscribe to one symbol's prints. Returns an unsubscribe function. */
export function subscribeHlTape(symbol: string, fn: Listener): () => void {
  const coin = coinOf(symbol);
  let room = rooms.get(coin);
  if (!room) {
    room = { coin, listeners: new Set(), pending: [], timer: null };
    rooms.set(coin, room);
    room.timer = setInterval(() => flush(room!), FLUSH_MS);
    room.timer.unref?.();
    connect();
    subscribe(coin);
  }
  room.listeners.add(fn);

  return () => {
    room!.listeners.delete(fn);
    if (room!.listeners.size) return;
    if (ws && ws.readyState === 1) {
      try {
        ws.send(JSON.stringify({ method: 'unsubscribe', subscription: { type: 'trades', coin } }));
      } catch {
        /* closing anyway */
      }
    }
    if (room!.timer) clearInterval(room!.timer);
    rooms.delete(coin);
  };
}
