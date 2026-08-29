/* Liquidations ("REKT") from Bybit's public WebSocket, recorded forward.
 *
 * Bybit publishes NO liquidation archive - not for a day, not for an hour. Unlike trades, which
 * can be backfilled seven years deep, a liquidation that happens while nothing is listening is
 * gone. So this does two jobs at once: it fans the live feed out to browsers, and it appends every
 * print to disk, because the archive we will have in a year is exactly the one we start keeping
 * today.
 *
 * Topic notes, learned by probing the live socket rather than from memory:
 *   - `liquidation.{symbol}` is GONE. It answers `success:false, "handler not found"`.
 *   - `allLiquidation.{symbol}` is the live one, pushed at 500ms.
 *   - A subscribe carrying several topics fails ATOMICALLY: one bad topic in the args array and
 *     the whole batch is refused, which is how the dead topic was found.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { recorderLockStatus } from './recorderLock.js';
import { dirname } from 'node:path';

const WS_URL = 'wss://stream.bybit.com/v5/public/inverse';
const LINEAR_WS_URL = 'wss://stream.bybit.com/v5/public/linear';
const EMIT_MS = 500;
const KEEP = 500;

export interface Liquidation {
  ts: number;
  price: number;
  size: number;
  usd: number;
  /** which side got liquidated: a long being closed prints as a market SELL */
  side: 'long' | 'short';
}

type Listener = (batch: Liquidation[]) => void;

interface Room {
  symbol: string;
  recent: Liquidation[];
  pending: Liquidation[];
  listeners: Set<Listener>;
  timer: NodeJS.Timeout | null;
  total: number;
}

const rooms = new Map<string, Room>();
const sockets = new Map<string, { ws: any; symbols: Set<string>; retry: number }>();
const isLinear = (symbol: string) => symbol.endsWith('USDT');
const isInverse = (symbol: string) => !symbol.endsWith('USDT');

const filePath = (symbol: string, date: string) => `data/rekt/bybit/${symbol}/${date}.ndjson`;

/**
 * `S` on allLiquidation is the POSITION side that was liquidated: "Buy" means a LONG was closed,
 * which reaches the tape as an aggressive SELL and pushes price down.
 *
 * The older, now-removed `liquidation` topic used the opposite convention - it reported the ORDER
 * side - so anything written against that documentation has this backwards. The first prints are
 * logged raw on purpose so the mapping can be confirmed against a real cascade rather than trusted.
 */
function sideOf(S: string): 'long' | 'short' {
  return S === 'Buy' ? 'long' : 'short';
}

let logged = 0;

function record(symbol: string, liq: Liquidation): void {
  /* ONLY THE PROCESS THAT HOLDS THE RECORDER LOCK WRITES, for the reason the lock exists: every
     process that boots this server opens its own Bybit socket, so a second instance on another
     port appends every liquidation a second time, in the same millisecond, at the same price and
     size. That is indistinguishable from a real one on the way back in, and it doubles both the
     marks on the chart and the totals in the fixed-range profile's label. The trade journal was
     put behind this lock on 2026-08-23; the liquidation file was left out of that fix and today's
     BTCUSD file has three prints written twice to prove it. Not holding the lock still serves the
     live stream normally - it just does not add to the record. */
  if (!recorderLockStatus().held) return;
  const date = new Date(liq.ts).toISOString().slice(0, 10);
  const path = filePath(symbol, date);
  try {
    if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, JSON.stringify(liq) + '\n');
  } catch {
    /* a full disk must not take the live feed down; the browser still gets the print */
  }
}

/** Read a recorded day back. Returns [] for a day nobody was listening on - which is honest. */
export function rektHistory(symbol: string, date: string): Liquidation[] {
  const path = filePath(symbol, date);
  if (!existsSync(path)) return [];
  try {
    return readFileSync(path, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Liquidation);
  } catch {
    return [];
  }
}

function emit(room: Room): void {
  if (!room.pending.length || !room.listeners.size) return;
  const batch = room.pending;
  room.pending = [];
  for (const fn of room.listeners) {
    try {
      fn(batch);
    } catch {
      /* one bad subscriber must not stop the others */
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
  if (msg.op === 'subscribe' && msg.success === false) {
    console.log(`[rekt] ${msg.ret_msg}`);
    return;
  }
  if (typeof msg.topic !== 'string' || !msg.topic.startsWith('allLiquidation.') || !Array.isArray(msg.data)) return;

  for (const d of msg.data) {
    const symbol: string = d.s ?? msg.topic.slice('allLiquidation.'.length);
    const room = rooms.get(symbol);
    if (!room) continue;

    const price = parseFloat(d.p);
    const size = parseFloat(d.v);
    const ts = Number(d.T ?? msg.ts ?? Date.now());
    if (!Number.isFinite(price) || !Number.isFinite(size) || !Number.isFinite(ts)) continue;

    if (logged < 5) {
      logged++;
      console.log(`[rekt] raw ${JSON.stringify(d)}`);
    }

    const liq: Liquidation = {
      ts,
      price,
      size,
      // inverse contracts quote size in USD already; linear and spot need the price
      usd: isInverse(symbol) ? size : size * price,
      side: sideOf(String(d.S)),
    };
    room.recent.push(liq);
    if (room.recent.length > KEEP) room.recent.splice(0, room.recent.length - KEEP);
    room.pending.push(liq);
    room.total++;
    record(symbol, liq);
  }
}

function connect(symbol: string): void {
  const url = isLinear(symbol) ? LINEAR_WS_URL : WS_URL;
  const topic = `allLiquidation.${symbol}`;
  let entry = sockets.get(url);
  if (!entry) {
    entry = { ws: null, symbols: new Set(), retry: 0 };
    sockets.set(url, entry);
  }
  entry.symbols.add(symbol);

  if (entry.ws) {
    try {
      entry.ws.send(JSON.stringify({ op: 'subscribe', args: [topic] }));
    } catch {
      /* the reconnect path resubscribes everything */
    }
    return;
  }

  const ws = new WebSocket(url);
  entry.ws = ws;

  ws.addEventListener('open', () => {
    entry!.retry = 0;
    ws.send(JSON.stringify({
      op: 'subscribe',
      args: [...entry!.symbols].map((s) => `allLiquidation.${s}`),
    }));
    console.log(`[rekt] connected ${url} (${[...entry!.symbols].join(', ')})`);
  });

  ws.addEventListener('message', (ev: any) => onMessage(String(ev.data)));

  const drop = () => {
    if (entry!.ws !== ws) return;
    entry!.ws = null;
    const wait = Math.min(30_000, 1000 * 2 ** entry!.retry++);
    console.log(`[rekt] ${url} disconnected, retrying in ${wait}ms`);
    setTimeout(() => {
      if (entry!.symbols.size) connect([...entry!.symbols][0]!);
    }, wait);
  };
  ws.addEventListener('close', drop);
  ws.addEventListener('error', drop);

  const ping = setInterval(() => {
    try {
      if (entry!.ws === ws) ws.send(JSON.stringify({ op: 'ping' }));
      else clearInterval(ping);
    } catch {
      clearInterval(ping);
    }
  }, 15_000);
}

/** Subscribe to one symbol's liquidations. Returns an unsubscribe function. */
export function subscribeRekt(symbol: string, fn: Listener): () => void {
  let room = rooms.get(symbol);
  if (!room) {
    room = { symbol, recent: [], pending: [], listeners: new Set(), timer: null, total: 0 };
    rooms.set(symbol, room);
    room.timer = setInterval(() => emit(room!), EMIT_MS);
  }
  const first = room.listeners.size === 0;
  room.listeners.add(fn);
  if (first) connect(symbol);
  // a joiner sees what was already recorded rather than an empty chart until the next cascade
  else if (room.recent.length) fn(room.recent.slice());

  return () => {
    room!.listeners.delete(fn);
    // the upstream subscription is deliberately KEPT: this is the only copy of the data that will
    // ever exist, and dropping it the moment nobody is looking is how a gap gets made
  };
}

/** Seed a viewer with today's recorded prints, without waiting for the next one. */
export function rektRecent(symbol: string): Liquidation[] {
  return rooms.get(symbol)?.recent.slice() ?? [];
}

export function rektStatus() {
  return {
    rekt: [...rooms.values()].map((r) => ({
      symbol: r.symbol,
      recorded: r.total,
      buffered: r.recent.length,
      listeners: r.listeners.size,
    })),
  };
}

/** Start recording without a browser attached, so the archive accumulates from server start. */
export function recordRekt(symbols: string[]): void {
  for (const s of symbols) subscribeRekt(s, () => {});
}

/* ------------------------------------------------------------------- the flow
 *
 * ONE stream carrying MANY symbols, for the liquidation feed.
 *
 * The per-symbol subscription above answers "what got liquidated on the chart I am looking at".
 * A flow answers the other question - "what is getting liquidated anywhere" - and that is a
 * different shape: the symbol has to travel WITH each print, because a row that says
 * "Liquidated Short: $100K" without naming the coin is not a feed, it is noise.
 *
 * It reuses the rooms rather than opening its own sockets: a room already fans one upstream
 * subscription out to any number of listeners, and the flow is just another listener on each.
 * Bybit refuses a whole batch if one topic in it is bad, so symbols are subscribed one at a time
 * through the existing path, which has already learned that lesson.
 */
export interface FlowPrint extends Liquidation {
  symbol: string;
}

export function subscribeFlow(symbols: string[], fn: (batch: FlowPrint[]) => void): () => void {
  const offs: Array<() => void> = [];
  for (const symbol of symbols) {
    offs.push(subscribeRekt(symbol, (batch) => {
      if (!batch.length) return;
      fn(batch.map((l) => ({ ...l, symbol })));
    }));
  }
  return () => { for (const off of offs) off(); };
}

/** The most recent prints across a set of symbols, newest last - a joiner's seed. */
export function flowRecent(symbols: string[], limit = 60): FlowPrint[] {
  const out: FlowPrint[] = [];
  for (const symbol of symbols) {
    const room = rooms.get(symbol);
    if (!room) continue;
    for (const l of room.recent) out.push({ ...l, symbol });
  }
  out.sort((a, b) => a.ts - b.ts);
  return out.slice(-limit);
}
