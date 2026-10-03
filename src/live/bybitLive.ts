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
import { persistClosed } from './persist.js';
import { journalTrade, journalCounts, heldAlready, journalTail } from './tapeJournal.js';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { politeFetch } from '../util/http.js';
import { markGap } from '../store/frames.js';
import { recorderLockStatus } from './recorderLock.js';
import type { FootprintBar, Trade } from '../types.js';

const WS_URL = 'wss://stream.bybit.com/v5/public/inverse';
const LINEAR_WS_URL = 'wss://stream.bybit.com/v5/public/linear';
/* 100, down from 250. The forming bar, the FPBS strip and the tape all repaint on this cadence,
 * and a quarter second reads as laggy next to the venue's own feed (Bybit batches around
 * 100-200ms upstream). Ten frames a second is where "live" starts feeling live; the fan-out is
 * SSE with conflation, so the cost scales with viewers, not trades. */
const EMIT_MS = 100;
/* The raw tape flushes faster than the bar rooms. The DOM ladder's last-price line and the time &
 * sales strip both ride this stream, and at 100ms the line visibly trailed the book beside it -
 * the book now pushes the moment the venue's update lands. 50ms halves the worst-case wait for a
 * print to reach the screen; the payload is a handful of trades either way. */
const TAPE_EMIT_MS = 50;

export interface LiveSpec {
  symbol: string;
  tickSize: number;
  tfMs: number;
}

/** The client receives the last few bars, not just the forming one, so a restart or a seed can
 *  repair the recent window rather than only the current candle. */
type Listener = (bars: FootprintBar[]) => void;

const EMIT_BARS = 12;

interface Room {
  spec: LiveSpec;
  acc: FootprintAccumulator;
  barStart: number;
  listeners: Set<Listener>;
  dirty: boolean;
  timer: NodeJS.Timeout | null;
}

/* Raw tape, kept separately from the bar rooms: the chart wants aggregates, a time & sales panel
   wants individual prints. One ring buffer per symbol, bounded. */
const TAPE_MAX = 500;
const tapes = new Map<string, { trades: Trade[]; listeners: Set<(t: Trade[]) => void>; pending: Trade[] }>();

const rooms = new Map<string, Room>();
const sockets = new Map<string, { ws: any; symbols: Set<string>; retry: number }>();
const roomKey = (s: LiveSpec) => `${s.symbol}|${s.tickSize}|${s.tfMs}`;

const isLinear = (symbol: string) => symbol.endsWith('USDT');

/** Trades arrive here already normalized; fan them into every room watching that symbol. */
function onTrade(t: Trade, execId?: string, already?: Map<string, number>): void {
  /* The journal sees everything, room or no room - it is the recorder, and it dedupes on the
     exec id because the REST seed overlaps the socket by design.

     `already` is the seed path's second guard, and the only one that survives a restart: the id
     set dies with the process, so across one nothing in memory knows what the previous process
     wrote. It is a multiset of the lines the FILE already holds, so a print is skipped only when
     the file holds that many copies of it - which keeps the venue's own repeated fills and still
     writes anything genuinely absent. See journalCounts(). */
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

function connect(symbol: string): void {
  /* A malformed symbol poisons far more than itself: Bybit refuses the WHOLE subscribe op when
     even one topic is unknown, so every symbol sharing the frame goes unsubscribed with it. An
     argv flag ('--help') that leaked into a symbol list once rode every reconnect and every
     quiet-topic resubscribe for hours on exactly this mechanism - the socket flapped, BTCUSD
     froze, and nothing in the logs said why beyond one repeating refusal line. Nothing that is
     not a plausible Bybit symbol gets into the subscription set, ever. */
  if (!/^[A-Z][A-Z0-9]{1,19}$/.test(symbol)) {
    console.warn(`[live] refusing to subscribe malformed symbol ${JSON.stringify(symbol)}`);
    return;
  }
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
  let opened = false;
  /* The last moment this socket provably heard the venue - the honest start of any blind
     window, spent on the reconnect that reseeds it. */
  let downFrom = 0;

  ws.addEventListener('open', () => {
    const reconnect = entry!.retry > 0 || opened;
    opened = true;
    entry!.retry = 0;
    lastTrade = Date.now();      // do not judge a socket for the silence that preceded it
    for (const s of entry!.symbols) lastTradePer.set(s, Date.now());
    resubAt = 0;
    ws.send(JSON.stringify({ op: 'subscribe', args: [...entry!.symbols].map((s) => `publicTrade.${s}`) }));
    console.log(`[live] connected ${url} (${[...entry!.symbols].join(', ')})`);
    /* MARK THE BLIND WINDOW BEFORE REPAIRING IT - an explicit gap marker on disk per symbol, so
       a hole in the record is a fact rather than something only the hourly volume tripwire can
       infer. Whatever the seed recovers lands inside the marked window. */
    if (reconnect && downFrom && recorderLockStatus().held) {
      for (const sym of entry!.symbols) markGap('bybit', sym, downFrom, Date.now(), 'ws-reconnect');
    }
    /* RESEED after a reconnect, not just at boot. The socket carries nothing from the window it
       was away for, and the journal is the archive until the venue publishes the day - so the
       minutes lost to a reconnect were lost for good, twice a day, forever. seedSymbol floors
       every print against the journal file's own last timestamp, so this cannot double-count. */
    if (reconnect) for (const sym of entry!.symbols) void seedSymbol(sym);
  });

  /* Liveness, not just closure. A half-open socket - a NAT timeout, a path change - fires
     neither close nor error: it just swallows our pings forever, and the recorder goes silent
     until a process restart happens to heal it. Every message (trades or Bybit's pong) proves
     the CONNECTION is alive; 45 seconds of silence on a stream that pongs every 15 is a corpse,
     and corpses get terminated so the ordinary reconnect path can do its job.

     But a live connection is not a live SUBSCRIPTION, and that distinction cost 2026-08-23 three
     holes of 60, 60 and 90 minutes. The socket reconnected in two seconds each time, kept
     answering our pings for the next hour, and delivered no trades at all: `lastMsg` was fed by
     the pongs, so the watchdog was satisfied while the recorder wrote nothing and the journal
     came out with the day punched through. Bybit's own volume for one of those hours was 21.9M
     against the 2.3M we recorded - the integrity check said so, hourly, into a log.

     So there are TWO clocks. `lastMsg` still catches the dead connection. `lastTrade` catches the
     live connection that has stopped carrying data, and escalates: resubscribe first, because it
     is a few bytes and fixes a dropped subscription without disturbing anything, and only recycle
     the socket if that did not bring the tape back. A genuinely quiet symbol costs one idempotent
     resubscribe every ninety seconds, which is the right price for never losing an hour again. */
  let lastMsg = Date.now();
  let lastTrade = Date.now();
  /* Per-symbol heartbeat, the socket-wide `lastTrade`'s missing sibling: one Map entry per
     topic this connection carries, fed only by real trade payloads for that symbol. */
  const lastTradePer = new Map<string, number>();
  let resubAt = 0;
  const RESUB_MS = 90_000;
  const DEAD_MS = 240_000;
  const watchdog = setInterval(() => {
    if (entry!.ws !== ws) { clearInterval(watchdog); return; }
    const now = Date.now();
    if (now - lastMsg > 45_000) {
      console.log(`[live] ${url} silent 45s - terminating half-open socket`);
      clearInterval(watchdog);
      try { (ws as any).terminate ? (ws as any).terminate() : ws.close(); } catch { /* already dead */ }
      drop();
      return;
    }
    /* Nothing subscribed means nothing is expected: an empty socket must not recycle itself. */
    if (!entry!.symbols.size) return;
    /* Per-SYMBOL silence, not per-socket. The inverse socket carries BTCUSD, BTCPERP and
       ETHUSD together, and BTCUSD's firehose kept the socket-wide `lastTrade` warm while
       ETHUSD - same connection - delivered nothing at all for an hour: the integrity check
       recorded 0.196 of the venue's volume while this watchdog slept, convinced that any
       socket carrying one busy topic is carrying them all. Each symbol is now judged alone:
       a topic quiet past RESUB_MS gets its own idempotent resubscribe, and a topic still
       dead past DEAD_MS recycles the whole socket - a connection that answers pings but
       refuses to carry one topic cannot be repaired in place. */
    let recycle = false;
    const quietTopics: string[] = [];
    const perQuiet = (sym: string) => now - (lastTradePer.get(sym) ?? lastTrade);
    for (const sym of entry!.symbols) {
      const q = perQuiet(sym);
      if (q > DEAD_MS) recycle = true;
      else if (q > RESUB_MS) quietTopics.push(`publicTrade.${sym}`);
    }
    if (recycle && (!resubAt || now - resubAt > RESUB_MS)) {
      resubAt = now;
      const dead = [...entry!.symbols].filter((s) => perQuiet(s) > DEAD_MS);
      console.log(`[live] ${url} no trades for ${dead.map((s) => `${s}:${Math.round(perQuiet(s) / 1000)}s`).join(' ')} after resubscribes - recycling`);
      clearInterval(watchdog);
      try { (ws as any).terminate ? (ws as any).terminate() : ws.close(); } catch { /* already dead */ }
      drop();
      return;
    }
    if (quietTopics.length && (!resubAt || now - resubAt > RESUB_MS)) {
      resubAt = now;
      console.log(`[live] ${url} quiet topics - resubscribing ${quietTopics.join(', ')}`);
      try {
        ws.send(JSON.stringify({ op: 'subscribe', args: quietTopics }));
      } catch {
        /* a socket that cannot be written to is dead; the 45s clock will take it */
      }
      /* REST backstop while the topic is quiet. 2026-08-30: Bybit's own ws carried
         publicTrade.ETHUSD for nobody - success:true, then silence, while recent-trade REST
         kept serving live prints. A resubscribe cannot fix that; the seeder can, because it
         dedupes against the journal (journalCounts multiset), so ws and REST can overlap
         without double-counting. Cost: one politeFetch per quiet symbol per cycle. */
      for (const t of quietTopics) void seedSymbol(t.slice('publicTrade.'.length));
    }
  }, 10_000);

  ws.addEventListener('message', (ev: any) => {
    lastMsg = Date.now();
    let msg: any;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (msg.success === false || (msg.op === 'event' && msg.type === 'error')) {
      /* A refused subscribe used to vanish into the topic filter below - the socket looked
         healthy, subscribed nothing, and per-symbol quiet was the only tell left. */
      console.log(`[live] ${url} subscribe/event error: ${JSON.stringify(msg).slice(0, 200)}`);
      /* A REFUSED TOPIC POISONS THE WHOLE SUBSCRIBE. Bybit rejects the op when even one topic is
         unknown, and every OTHER symbol in the same args array goes unsubscribed with it - which
         is how the inverse feed went silent for stretches: one dead name in the set refused the
         op, and BTCUSD quietly never subscribed. Evict the refused name and resubscribe the
         survivors, the same cure the OI feed shipped for the identical failure.
         ONLY 'handler not found' evicts. 'already subscribed' arrives with the same
         success:false shape and names a topic too - it is Bybit confirming the subscription
         we just double-asked for, and evicting on it once ate the whole inverse set symbol
         by symbol. The name may carry punctuation, so match loosely. */
      const dead = /handler not found,topic:publicTrade\.(\S+)/.exec(String(msg.ret_msg ?? ''))?.[1];
      if (dead && entry!.symbols.has(dead)) {
        entry!.symbols.delete(dead);
        lastTradePer.delete(dead);
        console.log(`[live] ${url} evicted dead symbol ${dead} - resubscribing ${[...entry!.symbols].join(', ')}`);
        try {
          if (entry!.symbols.size) {
            ws.send(JSON.stringify({ op: 'subscribe', args: [...entry!.symbols].map((s) => `publicTrade.${s}`) }));
          }
        } catch {
          /* the reconnect path resubscribes everything */
        }
      }
      return;
    }
    if (!msg.topic?.startsWith('publicTrade.') || !Array.isArray(msg.data)) return;
    /* Only a real trade payload moves this clock. A pong proves the connection, not the feed. */
    if (msg.data.length) {
      lastTrade = Date.now();
      lastTradePer.set(msg.topic.slice('publicTrade.'.length), Date.now());
    }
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
      }, typeof d.i === 'string' ? d.i : undefined);
    }
  });

  const drop = () => {
    if (entry!.ws !== ws) return;
    entry!.ws = null;
    downFrom = lastMsg;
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

/**
 * Seed from Bybit's REST tape so the forming bar is not empty on the first paint, and so a
 * restart's downtime window lands in the journal.
 *
 * The daily archive is only published after a day closes, so between midnight and now there is
 * nothing to load from disk. `/v5/market/recent-trade` caps at 1000 trades, which is a partial
 * fill rather than a complete one - the complete fill is the recorder running continuously; this
 * covers the minutes it was not.
 */
async function seedSymbol(symbol: string): Promise<void> {
  /* The same malformed-symbol guard the socket path has: a seed costs a REST round trip and
     writes nothing, but its log line would sit there implying coverage that does not exist. */
  if (!/^[A-Z][A-Z0-9]{1,19}$/.test(symbol)) {
    console.warn(`[live] refusing to seed malformed symbol ${JSON.stringify(symbol)}`);
    return;
  }
  const category = isLinear(symbol) ? 'linear' : 'inverse';
  const url =
    `https://api.bybit.com/v5/market/recent-trade?category=${category}` +
    `&symbol=${symbol}&limit=1000`;
  try {
    const res = await politeFetch(url);
    if (!res) return;
    const body: any = await res.json();
    const list = body?.result?.list;
    if (!Array.isArray(list)) return;
    /* One multiset per day the seed touches (midnight boots span two files). Built here, once -
       not per trade - because it reads the journal file. */
    const held = new Map<string, Map<string, number>>();
    const heldFor = (ts: number): Map<string, number> => {
      const day = new Date(ts).toISOString().slice(0, 10);
      let m = held.get(day);
      if (m === undefined) {
        m = journalCounts('bybit', symbol, day);
        held.set(day, m);
      }
      return m;
    };
    /* Every day-file the seed will touch, read once up front, so the total below is taken
       before a single print has been skipped against it. */
    for (const d of list) heldFor(Number(d.time ?? d.T) || Date.now());
    let heldTotal = 0;
    for (const m of held.values()) for (const c of m.values()) heldTotal += c;

    // newest first from Bybit; feed oldest first so the accumulator sees time moving forward
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      const size = parseFloat(d.size ?? d.v);
      const price = parseFloat(d.price ?? d.p);
      const ts = Number(d.time ?? d.T);
      if (!Number.isFinite(size) || !Number.isFinite(price) || !Number.isFinite(ts)) continue;
      const id = d.execId ?? d.i;
      onTrade({
        ts,
        price,
        size,
        side: (d.side ?? d.S) === 'Buy' ? 'buy' : 'sell',
        venue: 'bybit',
        symbol,
      }, typeof id === 'string' ? id : undefined, heldFor(ts));
    }
    /* Report what LANDED, not what was fetched. "seeded with 1000 recent trades" while writing
       nothing is the kind of line that makes a stalled recorder look healthy. Every skip
       decremented the multiset by one, so the drop in its total IS the number already held. */
    let remaining = 0;
    for (const m of held.values()) for (const c of m.values()) remaining += c;
    const already = heldTotal - remaining;
    console.log(`[live] seeded ${symbol}: ${list.length} fetched, ${already} already recorded, ${list.length - already} new`);
  } catch (e) {
    console.warn(`[live] seed failed for ${symbol}: ${(e as Error).message}`);
  }
}

/**
 * Record a symbol with no viewer attached: open (or join) its socket and backfill the last
 * thousand prints into the journal. The socket set never drops a symbol, so once recording
 * starts it survives every viewer coming and going.
 */
export function startRecording(symbol: string): void {
  connect(symbol);
  void seedSymbol(symbol);
}

/**
 * Fill a new room's accumulator from the journal, back to the start of the bar it is forming.
 *
 * Only the CURRENT bar: the ones before it are the archive's job, and a partial older bar would
 * be refused by every client anyway. Failure is silent and harmless - a room that cannot read the
 * journal is exactly the room this code shipped without, which is to say an empty one.
 */
function seedRoomFromJournal(room: Room): void {
  const t0 = Date.now();
  const barStart = Math.floor(t0 / room.spec.tfMs) * room.spec.tfMs;
  let n = 0;
  try {
    for (const t of journalTail('bybit', room.spec.symbol, barStart)) {
      room.acc.add(t);
      n++;
    }
  } catch (e) {
    console.warn(`[live] room seed failed for ${room.spec.symbol}: ${(e as Error).message}`);
    return;
  }
  if (!n) return;
  room.barStart = barStart;
  room.dirty = true;
  console.log(`[live] room ${room.spec.symbol} ${room.spec.tickSize}/${room.spec.tfMs}ms `
    + `seeded ${n} prints from the journal in ${Date.now() - t0}ms`);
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
    /* SEED IT BEFORE IT JOINS THE FAN-OUT.
     *
     * A room's accumulator starts empty, so one created twenty minutes into a thirty-minute bar
     * reported a twentieth of that bar's volume - and every client refused it, correctly, because
     * a partial live bar must never overwrite the archive's fuller copy. What the user saw was a
     * newest candle that stopped moving until the period turned over. Measured on this install:
     * the room said 6,765 where the archive said 17,573,868.
     *
     * The journal has the missing trades and always did. Read synchronously and BEFORE the room
     * is in `rooms`, so no socket message can interleave and no print can arrive through both
     * paths - Node runs one thing at a time, and that is the whole guarantee this relies on. */
    seedRoomFromJournal(room);
    rooms.set(key, room);
    void seedSymbol(spec.symbol);
    room.timer = setInterval(() => {
      if (!room!.dirty || !room!.listeners.size) return;
      room!.dirty = false;
      const { bars } = room!.acc.finish(0);
      if (!bars.length) return;

      /* Write the closed ones to disk before anything else touches them.
       *
       * Today's bars exist only here until the exchange publishes its archive about a day later,
       * so a restart - a deploy, a crash, the memory cap - loses everything since midnight. Twice
       * this week a deploy left a visible hole in the current day. These are a stand-in until the
       * nightly catch-up fetches the authoritative version, which then wins permanently. */
      try {
        persistClosed(
          { venue: 'bybit', symbol: room!.spec.symbol, tickSize: room!.spec.tickSize, tfMs: room!.spec.tfMs },
          bars,
        );
      } catch (e) {
        // a disk problem must not stop the feed; the archive is the real record either way
        console.warn(`[live] persist failed: ${(e as Error).message}`);
      }
      // bound memory: a live room runs for days
      room!.acc.pruneBefore(room!.barStart - room!.spec.tfMs * 400);
      const tail = bars.slice(-EMIT_BARS);
      for (const l of room!.listeners) l(tail);
    }, EMIT_MS);
    connect(spec.symbol);
  }
  room.listeners.add(fn);

  // replay what the room already holds - on a quiet book the next trade can be minutes away,
  // and a fresh subscriber would otherwise stare at nothing while the feed is "live"
  if (room.acc.barCount > 0) {
    const { bars } = room.acc.finish(0);
    if (bars.length) fn(bars.slice(-EMIT_BARS));
  }

  return () => {
    room!.listeners.delete(fn);
    if (!room!.listeners.size) {
      if (room!.timer) clearInterval(room!.timer);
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
    const timer = setInterval(() => {
      const t = tapes.get(symbol);
      if (!t || !t.pending.length || !t.listeners.size) return;
      const batch = t.pending.splice(0, t.pending.length);
      for (const l of t.listeners) l(batch);
    }, TAPE_EMIT_MS);
    (tape as any).timer = timer;
    connect(symbol);
  }
  tape.listeners.add(fn);
  if (tape.trades.length) fn(tape.trades.slice(-120));

  return () => {
    const t = tapes.get(symbol);
    if (!t) return;
    t.listeners.delete(fn);
    if (!t.listeners.size) {
      clearInterval((t as any).timer);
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
    sockets: [...sockets.entries()].map(([url, e]) => ({
      url,
      connected: !!e.ws,
      symbols: [...e.symbols],
    })),
  };
}
