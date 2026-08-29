/**
 * Live tape from Binance USD-M futures, in the same shape the Bybit feed already fans out.
 *
 * WHY THIS EXISTS. Every chart on this site could be compared against another tool on Bybit and
 * nowhere else, because Bybit was the only venue with a live feed - so a Binance chart stopped at
 * whatever the daily archive had last published, about a day back, while the tool beside it was
 * live. Two charts of the same instrument, one of them a day stale, is not a difference anybody
 * can reason about. The archive still wins when it lands; this covers the window before it does.
 *
 * ONE SOCKET FOR THE VENUE, not one per symbol: Binance multiplexes streams on a single
 * connection and counts connections, not subscriptions, against its limits. Symbols are added
 * with SUBSCRIBE on the socket that is already open.
 *
 * `@trade`, NOT `@aggTrade`. The aggregated stream would be a third of the messages for the same
 * sums, and it is what this was written against first - but on 2026-08-23 it delivered NOTHING on
 * USD-M futures. Subscribing to it is acknowledged (`{"result":null,"id":1}`) and then the socket
 * sits silent, on the combined endpoint and the raw one alike, while `btcusdt@trade` on the same
 * connection carries 80 prints in ten seconds. A stream that acknowledges and never delivers is
 * the worst kind to depend on, so the per-fill stream is what runs. It also matches the archive
 * this venue publishes as `trades` print for print, which is what the nightly rewrite compares
 * against, and its `t` is a real exchange id the journal can prove a duplicate with.
 */
import { persistClosed } from './persist.js';
import { journalTrade, journalCounts, heldAlready } from './tapeJournal.js';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { politeFetch } from '../util/http.js';
import type { FootprintBar, Trade } from '../types.js';

/** The venue id the warehouse, the journal and the catalogue all know this feed by. */
export const VENUE = 'binance-um';

const WS_URL = 'wss://fstream.binance.com/stream';
const REST = 'https://fapi.binance.com/fapi/v1/trades';
/* Same cadence as the Bybit room. Ten frames a second is where live starts feeling live, and the
   fan-out is conflated SSE, so the cost scales with viewers rather than with trades. */
const EMIT_MS = 100;
const EMIT_BARS = 12;
const TAPE_MAX = 500;

export interface LiveSpec {
  symbol: string;
  tickSize: number;
  tfMs: number;
}

type Listener = (bars: FootprintBar[]) => void;

interface Room {
  spec: LiveSpec;
  acc: FootprintAccumulator;
  barStart: number;
  listeners: Set<Listener>;
  dirty: boolean;
  timer: NodeJS.Timeout | null;
}

const rooms = new Map<string, Room>();
const tapes = new Map<string, { trades: Trade[]; listeners: Set<(t: Trade[]) => void>; pending: Trade[]; timer?: NodeJS.Timeout }>();
const roomKey = (s: LiveSpec) => `${s.symbol}|${s.tickSize}|${s.tfMs}`;
const streamOf = (symbol: string) => `${symbol.toLowerCase()}@trade`;

/* One socket, one set of symbols on it, one retry counter. */
const venueSocket: { ws: WebSocket | null; symbols: Set<string>; retry: number } = {
  ws: null,
  symbols: new Set(),
  retry: 0,
};
let nextId = 1;

/** Trades arrive normalized; fan them into the journal, the tape ring and every room. */
function onTrade(t: Trade, execId?: string, already?: Map<string, number>): void {
  if (heldAlready(already, t)) return;
  journalTrade(t, execId);
  const tape = tapes.get(t.symbol);
  if (tape) {
    tape.trades.push(t);
    if (tape.trades.length > TAPE_MAX) tape.trades.splice(0, tape.trades.length - TAPE_MAX);
    tape.pending.push(t);
  }
  for (const room of rooms.values()) {
    if (room.spec.symbol !== t.symbol) continue;
    const start = Math.floor(t.ts / room.spec.tfMs) * room.spec.tfMs;
    if (start > room.barStart) room.barStart = start;
    room.acc.add(t);
    room.dirty = true;
  }
}

/* A send on a socket that is not open throws a DOMException, and a throw inside a WebSocket event
   listener is not caught by anything - it reaches process.nextTick and takes the process down.
   That failure mode cost this server two restarts today from a different module, so the send is
   guarded at the one place every caller goes through. */
function subscribeOn(ws: WebSocket, symbols: Iterable<string>): boolean {
  const params = [...symbols].map(streamOf);
  if (!params.length) return true;
  try {
    ws.send(JSON.stringify({ method: 'SUBSCRIBE', params, id: nextId++ }));
    return true;
  } catch {
    return false;
  }
}

function connect(symbol: string): void {
  venueSocket.symbols.add(symbol);

  if (venueSocket.ws) {
    /* A failure here is a socket that is dead or not open yet; the reconnect path resubscribes
       everything either way. */
    subscribeOn(venueSocket.ws, [symbol]);
    return;
  }

  const ws = new WebSocket(WS_URL);
  venueSocket.ws = ws;
  let opened = false;

  /* TWO CLOCKS, for the reason the Bybit feed grew two: a socket that answers pings while
     carrying no data looks alive to any check that watches the connection. `lastMsg` catches the
     dead connection, `lastTrade` catches the live one that has stopped delivering, and the
     escalation is resubscribe first, recycle only if that did not bring the tape back. */
  let lastMsg = Date.now();
  let lastTrade = Date.now();
  let resubAt = 0;
  const RESUB_MS = 90_000;
  const DEAD_MS = 240_000;

  ws.addEventListener('open', () => {
    /* A socket superseded while it was still connecting has nothing to say and must not speak for
       the live one. */
    if (venueSocket.ws !== ws) { try { ws.close(); } catch { /* already gone */ } return; }
    const reconnect = venueSocket.retry > 0 || opened;
    opened = true;
    venueSocket.retry = 0;
    lastMsg = Date.now();
    lastTrade = Date.now();
    resubAt = 0;
    subscribeOn(ws, venueSocket.symbols);
    console.log(`[live] connected ${WS_URL} (${[...venueSocket.symbols].join(', ')})`);
    /* Binance closes every connection at 24 hours whether or not anything is wrong, so a
       reconnect is a scheduled event here rather than an incident - and every one of them is a
       hole in the journal unless the window it was away for is seeded back. */
    if (reconnect) for (const sym of venueSocket.symbols) void seedSymbol(sym);
  });

  const watchdog = setInterval(() => {
    if (venueSocket.ws !== ws) { clearInterval(watchdog); return; }
    const now = Date.now();
    if (now - lastMsg > 45_000) {
      console.log('[live] binance silent 45s - terminating half-open socket');
      clearInterval(watchdog);
      try { ws.close(); } catch { /* already dead */ }
      drop();
      return;
    }
    if (!venueSocket.symbols.size) return;
    const quiet = now - lastTrade;
    if (quiet > DEAD_MS && resubAt && now - resubAt > RESUB_MS) {
      console.log(`[live] binance no trades for ${Math.round(quiet / 1000)}s after a resubscribe - recycling`);
      clearInterval(watchdog);
      try { ws.close(); } catch { /* already dead */ }
      drop();
      return;
    }
    if (quiet > RESUB_MS && now - resubAt > RESUB_MS) {
      resubAt = now;
      console.log(`[live] binance no trades for ${Math.round(quiet / 1000)}s - resubscribing`);
      /* A socket that cannot be written to is dead; the 45-second clock takes it. */
      subscribeOn(ws, venueSocket.symbols);
    }
  }, 10_000);

  ws.addEventListener('message', (ev: MessageEvent) => {
    if (venueSocket.ws !== ws) return;
    lastMsg = Date.now();
    let msg: { stream?: string; data?: Record<string, unknown> };
    try {
      msg = JSON.parse(String(ev.data)) as typeof msg;
    } catch {
      return;
    }
    /* The combined-stream envelope; a SUBSCRIBE acknowledgement has neither field. */
    const d = msg.data;
    if (!d || d.e !== 'trade') return;
    const size = parseFloat(String(d.q));
    const price = parseFloat(String(d.p));
    const ts = Number(d.T);
    /* NOT-A-TRADE PRINTS. About one message in two hundred on this stream carries `X:"NA"` with
       price "0" and size "0" - a placeholder that still consumes a real trade id. Both are finite
       numbers, so the "is this a number" test every other venue needs let them through, and each
       one dropped a bar's LOW to zero: 13 of today's first 25 Binance minutes came out with a low
       of 0, which rescaled the whole price axis from 0 to 80,000. A trade has a positive price and
       a positive size, and nothing else is a trade. */
    if (!(price > 0) || !(size > 0) || !Number.isFinite(ts)) return;
    lastTrade = Date.now();
    onTrade({
      ts,
      price,
      size,
      /* `m` is whether the BUYER was the maker, so a true means the aggressor sold. Binance
         reports the passive side and every other venue here reports the taker's; getting this
         backwards inverts delta, CVD and every imbalance on the chart while leaving the volume
         exactly right, which is the hardest kind of wrong to notice. */
      side: d.m === true ? 'sell' : 'buy',
      venue: VENUE,
      symbol: String(d.s ?? '').toUpperCase(),
    }, d.t != null ? String(d.t) : undefined);
  });

  const drop = () => {
    if (venueSocket.ws !== ws) return;
    venueSocket.ws = null;
    const wait = Math.min(30_000, 1000 * 2 ** venueSocket.retry++);
    console.log(`[live] binance disconnected, retrying in ${wait}ms`);
    setTimeout(() => {
      if (venueSocket.symbols.size) connect([...venueSocket.symbols][0]!);
    }, wait);
  };
  ws.addEventListener('close', drop);
  ws.addEventListener('error', drop);
}

/**
 * Seed from the REST tape, so the forming bar is not empty on the first paint and so the minutes
 * a restart or a reconnect was away land in the journal.
 *
 * `/fapi/v1/trades` caps at 1000 prints, which on BTCUSDT is a minute of a quiet book and seconds
 * of a busy one. It is a partial repair, not a complete one - the complete one is the recorder
 * running continuously - and the day is rewritten from the venue's archive tomorrow.
 */
async function seedSymbol(symbol: string): Promise<void> {
  try {
    const res = await politeFetch(`${REST}?symbol=${symbol}&limit=1000`);
    if (!res) return;
    const list = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(list) || !list.length) return;

    /* One multiset per day the seed touches - a boot near midnight spans two files - read once
       up front so the total below is taken before a single print has been skipped against it. */
    const held = new Map<string, Map<string, number>>();
    const heldFor = (ts: number): Map<string, number> => {
      const day = new Date(ts).toISOString().slice(0, 10);
      let m = held.get(day);
      if (m === undefined) {
        m = journalCounts(VENUE, symbol, day);
        held.set(day, m);
      }
      return m;
    };
    for (const d of list) heldFor(Number(d.time) || Date.now());
    let heldTotal = 0;
    for (const m of held.values()) for (const c of m.values()) heldTotal += c;

    /* Binance answers oldest first, which is the order the accumulator wants. */
    for (const d of list) {
      const size = parseFloat(String(d.qty));
      const price = parseFloat(String(d.price));
      const ts = Number(d.time);
      if (!(price > 0) || !(size > 0) || !Number.isFinite(ts)) continue;
      onTrade({
        ts,
        price,
        size,
        side: d.isBuyerMaker === true ? 'sell' : 'buy',
        venue: VENUE,
        symbol,
      }, d.id != null ? String(d.id) : undefined, heldFor(ts));
    }

    /* Report what LANDED, not what was fetched: "seeded with 1000" while writing nothing is the
       line that makes a stalled recorder look healthy. */
    let remaining = 0;
    for (const m of held.values()) for (const c of m.values()) remaining += c;
    const already = heldTotal - remaining;
    console.log(`[live] seeded ${VENUE} ${symbol}: ${list.length} fetched, ${already} already recorded, ${list.length - already} new`);
  } catch (e) {
    console.warn(`[live] binance seed failed for ${symbol}: ${(e as Error).message}`);
  }
}

/** Record a symbol with no viewer attached. The socket set never drops a symbol once added. */
export function startRecording(symbol: string): void {
  connect(symbol);
  void seedSymbol(symbol);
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
    void seedSymbol(spec.symbol);
    room.timer = setInterval(() => {
      const r = rooms.get(key);
      if (!r || !r.dirty || !r.listeners.size) return;
      r.dirty = false;
      const { bars } = r.acc.finish(0);
      if (!bars.length) return;
      /* Today exists only here until the archive publishes it, so a restart would otherwise lose
         everything since midnight. persistClosed only tops up a grid that already exists, so this
         cannot invent datasets for whatever tick a browser happens to be on. */
      try {
        persistClosed({ venue: VENUE, symbol: r.spec.symbol, tickSize: r.spec.tickSize, tfMs: r.spec.tfMs }, bars);
      } catch (e) {
        console.warn(`[live] persist failed: ${(e as Error).message}`);
      }
      r.acc.pruneBefore(r.barStart - r.spec.tfMs * 400);
      const tail = bars.slice(-EMIT_BARS);
      for (const l of r.listeners) l(tail);
    }, EMIT_MS);
    connect(spec.symbol);
  }
  room.listeners.add(fn);

  /* Replay what the room holds: on a quiet book the next trade can be minutes away, and a fresh
     subscriber would otherwise stare at nothing while the feed is "live". */
  if (room.acc.barCount > 0) {
    const { bars } = room.acc.finish(0);
    if (bars.length) fn(bars.slice(-EMIT_BARS));
  }

  return () => {
    const r = rooms.get(key);
    if (!r) return;
    r.listeners.delete(fn);
    if (!r.listeners.size) {
      if (r.timer) clearInterval(r.timer);
      rooms.delete(key);
    }
  };
}

/** Subscribe to the raw tape. Sends the recent buffer immediately, then batches at EMIT_MS. */
export function subscribeTape(symbol: string, fn: (trades: Trade[]) => void): () => void {
  let tape = tapes.get(symbol);
  if (!tape) {
    tape = { trades: [], listeners: new Set(), pending: [] };
    tapes.set(symbol, tape);
    tape.timer = setInterval(() => {
      const t = tapes.get(symbol);
      if (!t || !t.pending.length || !t.listeners.size) return;
      const batch = t.pending.splice(0, t.pending.length);
      for (const l of t.listeners) l(batch);
    }, EMIT_MS);
    connect(symbol);
  }
  tape.listeners.add(fn);
  if (tape.trades.length) fn(tape.trades.slice(-120));

  return () => {
    const t = tapes.get(symbol);
    if (!t) return;
    t.listeners.delete(fn);
    if (!t.listeners.size) {
      if (t.timer) clearInterval(t.timer);
      tapes.delete(symbol);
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
    sockets: [{ url: WS_URL, connected: !!venueSocket.ws, symbols: [...venueSocket.symbols] }],
  };
}
