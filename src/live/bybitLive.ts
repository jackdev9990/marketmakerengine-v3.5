/**
 * Live tape from Bybit's public WebSocket, aggregated into the current partial bar.
 *
 * One upstream subscription per symbol, fanned out to every browser watching it - the shape the
 * plan specifies, and the reason ten thousand viewers is still one exchange connection.
 *
 * Updates are conflated to a fixed cadence rather than pushed per trade. Every venue does this
 * (Coinbase batches level2 at 50ms, Binance depth at 100ms, Bybit at 200ms) because it cuts far
 * more bytes than any encoding change and it caps the client's repaint rate for free.
 */
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import type { FootprintBar, Trade } from '../types.js';

const WS_URL = 'wss://stream.bybit.com/v5/public/inverse';
const LINEAR_WS_URL = 'wss://stream.bybit.com/v5/public/linear';
const EMIT_MS = 250;

export interface LiveSpec {
  symbol: string;
  tickSize: number;
  tfMs: number;
}

type Listener = (bar: FootprintBar) => void;

interface Room {
  spec: LiveSpec;
  acc: FootprintAccumulator;
  barStart: number;
  listeners: Set<Listener>;
  dirty: boolean;
  timer: NodeJS.Timeout | null;
}

const rooms = new Map<string, Room>();
const sockets = new Map<string, { ws: any; symbols: Set<string>; retry: number }>();
const roomKey = (s: LiveSpec) => `${s.symbol}|${s.tickSize}|${s.tfMs}`;

const isLinear = (symbol: string) => symbol.endsWith('USDT');

/** Trades arrive here already normalized; fan them into every room watching that symbol. */
function onTrade(t: Trade): void {
  for (const room of rooms.values()) {
    if (room.spec.symbol !== t.symbol) continue;
    const start = Math.floor(t.ts / room.spec.tfMs) * room.spec.tfMs;
    if (start !== room.barStart) {
      room.acc.reset();
      room.barStart = start;
    }
    room.acc.add(t);
    room.dirty = true;
  }
}

function connect(symbol: string): void {
  const url = isLinear(symbol) ? LINEAR_WS_URL : WS_URL;
  let entry = sockets.get(url);
  if (!entry) {
    entry = { ws: null, symbols: new Set(), retry: 0 };
    sockets.set(url, entry);
  }
  entry.symbols.add(symbol);

  if (entry.ws) {
    // already connected: just add the subscription
    try {
      entry.ws.send(JSON.stringify({ op: 'subscribe', args: [`publicTrade.${symbol}`] }));
    } catch {
      /* the reconnect path will resubscribe everything */
    }
    return;
  }

  const ws = new WebSocket(url);
  entry.ws = ws;

  ws.addEventListener('open', () => {
    entry!.retry = 0;
    ws.send(JSON.stringify({ op: 'subscribe', args: [...entry!.symbols].map((s) => `publicTrade.${s}`) }));
    console.log(`[live] connected ${url} (${[...entry!.symbols].join(', ')})`);
  });

  ws.addEventListener('message', (ev: any) => {
    let msg: any;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (!msg.topic?.startsWith('publicTrade.') || !Array.isArray(msg.data)) return;
    for (const d of msg.data) {
      // Bybit v5 publicTrade: S = side of the TAKER, v = size, p = price, T = ms
      const size = parseFloat(d.v);
      const price = parseFloat(d.p);
      const ts = Number(d.T);
      if (!Number.isFinite(size) || !Number.isFinite(price) || !Number.isFinite(ts)) continue;
      onTrade({
        ts,
        price,
        size,
        side: d.S === 'Buy' ? 'buy' : 'sell',
        venue: 'bybit',
        symbol: d.s ?? msg.topic.slice('publicTrade.'.length),
      });
    }
  });

  const drop = () => {
    if (entry!.ws !== ws) return;
    entry!.ws = null;
    const wait = Math.min(30_000, 1000 * 2 ** entry!.retry++);
    console.log(`[live] ${url} disconnected, retrying in ${wait}ms`);
    setTimeout(() => {
      if (entry!.symbols.size) connect([...entry!.symbols][0]!);
    }, wait);
  };
  ws.addEventListener('close', drop);
  ws.addEventListener('error', drop);

  // Bybit closes an idle connection after 20s without a ping
  const ping = setInterval(() => {
    try {
      if (entry!.ws === ws) ws.send(JSON.stringify({ op: 'ping' }));
      else clearInterval(ping);
    } catch {
      clearInterval(ping);
    }
  }, 15_000);
}

/** Subscribe to live partial bars. Returns an unsubscribe function. */
export function subscribe(spec: LiveSpec, fn: Listener): () => void {
  const key = roomKey(spec);
  let room = rooms.get(key);
  if (!room) {
    room = {
      spec,
      acc: new FootprintAccumulator(spec.tickSize, spec.tfMs),
      barStart: 0,
      listeners: new Set(),
      dirty: false,
      timer: null,
    };
    rooms.set(key, room);
    room.timer = setInterval(() => {
      if (!room!.dirty || !room!.listeners.size) return;
      room!.dirty = false;
      const { bars } = room!.acc.finish(0);
      const bar = bars[bars.length - 1];
      if (bar) for (const l of room!.listeners) l(bar);
    }, EMIT_MS);
    connect(spec.symbol);
  }
  room.listeners.add(fn);

  return () => {
    room!.listeners.delete(fn);
    if (!room!.listeners.size) {
      if (room!.timer) clearInterval(room!.timer);
      rooms.delete(key);
    }
  };
}

export function liveStatus() {
  return {
    rooms: [...rooms.values()].map((r) => ({
      symbol: r.spec.symbol,
      tick: r.spec.tickSize,
      tfMinutes: r.spec.tfMs / 60_000,
      listeners: r.listeners.size,
      barStart: r.barStart,
    })),
    sockets: [...sockets.entries()].map(([url, e]) => ({
      url,
      connected: !!e.ws,
      symbols: [...e.symbols],
    })),
  };
}
