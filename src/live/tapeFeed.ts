/**
 * The live-tape machinery, once, for every venue that is not Bybit derivatives.
 *
 * WHY A FACTORY. Everything below - the room bookkeeping, the conflated fan-out, the journal
 * dedupe, the REST seed that repairs a reconnect's window, the two watchdog clocks - is identical
 * whatever socket the prints arrive on. What differs per venue is four small things: the URL, how
 * you ask for a symbol, how a message becomes a trade, and where the REST tape lives. Writing the
 * machinery again per venue is how the Bybit feed's hard-won lessons (the half-open socket, the
 * live-connection-with-a-dead-subscription, the seed that must be floored against the journal)
 * end up implemented in one venue and missing in the next.
 *
 * Bybit's own derivatives feed (live/bybitLive.ts) is deliberately NOT built on this. It carries
 * the recorder for the instrument this product is actually about, it has been through three
 * classes of socket failure in production, and rewriting it to prove a point about code reuse is
 * a trade nobody asked for. It is the reference this was generalised FROM, not a caller of it.
 *
 * TWO CLOCKS, kept from that feed, because they cost real data to learn. `lastMsg` catches the
 * dead connection - a NAT timeout or a path change fires neither close nor error, it just
 * swallows everything forever. `lastTrade` catches the live connection whose SUBSCRIPTION has
 * died: the socket reconnects in two seconds, keeps answering pings for the next hour, and
 * delivers nothing. On 2026-08-23 that cost three holes of 60, 60 and 90 minutes. So the
 * escalation is resubscribe first - a few bytes, fixes a dropped subscription without disturbing
 * anything - and recycle the socket only if that did not bring the tape back.
 */
import { persistClosed } from './persist.js';
import { journalTrade, journalCounts, heldAlready, journalTail } from './tapeJournal.js';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { markGap } from '../store/frames.js';
import { recorderLockStatus } from './recorderLock.js';
import type { FootprintBar, Trade } from '../types.js';

/** Same cadence as the Bybit rooms: ten frames a second, conflated, so cost scales with viewers. */
const EMIT_MS = 100;
const EMIT_BARS = 12;
const TAPE_MAX = 500;
const RESUB_MS = 90_000;
const DEAD_MS = 240_000;
const SILENT_MS = 45_000;

/** A print as a venue reports it, before it is a Trade. */
export interface RawPrint {
  ts: number;
  price: number;
  size: number;
  side: 'buy' | 'sell';
  symbol: string;
  /** The venue's own id for this fill, where it has one. The journal dedupes on it. */
  id?: string;
}

export interface FeedSpec {
  /** The venue id the warehouse, the journal and the catalogue know this feed by. */
  venue: string;
  wsUrl: string;
  /* The subscribe frame for these symbols, or null when the URL already names the streams.
   *
   * An ARRAY where the venue has no way to name more than one stream per frame: Hyperliquid's
   * `subscribe` method takes a single `subscription` object, so twenty markets is twenty frames.
   * Returning them together keeps that a property of the venue rather than of the socket loop. */
  subscribeFrame(symbols: string[], id: number): string | string[] | null;
  /** One message to zero or more prints. Acknowledgements and heartbeats return nothing. */
  parse(data: string): RawPrint[];
  /** The venue's recent-trades REST tape, OLDEST FIRST. */
  seed(symbol: string): Promise<RawPrint[]>;
  /** Some venues drop a connection that has not spoken; this is sent on that interval. */
  heartbeat?: { everyMs: number; frame: string };
  /* WHICH NAMES A SUBSCRIBE FRAME MAY CARRY. The default is the strict uppercase shape shared by
   * the CEXes; a venue whose instruments spell differently (Hyperliquid's HIP-3 names - `xyz~AAPL`,
   * `para:2Y`, single letters like `S`, digit-led `0G`) supplies its own, because the 2026-10-03
   * audit found the strict shape refusing 163 of 511 declared datasets at every boot: those tapes
   * carried only their ten-print REST seeds and nothing live. The first character still has to be
   * alphanumeric, which is what keeps a leaked argv flag (`--help`) out of a subscribe frame. */
  symbolRe?: RegExp;
}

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

export interface TapeFeed {
  venue: string;
  /** Open (or join) the socket for a symbol and seed it, with no viewer attached. */
  startRecording(symbol: string): void;
  subscribe(spec: LiveSpec, fn: Listener): () => void;
  subscribeTape(symbol: string, fn: (trades: Trade[]) => void): () => void;
  status(): { venue: string; rooms: unknown[]; sockets: unknown[] };
}

/**
 * Fill a new live room's accumulator from the journal, back to the start of the bar it is
 * forming. See bybitLive.ts for the failure this exists to stop - an empty accumulator makes the
 * forming bar a fraction of its true size, every client refuses a partial bar over the archive's
 * fuller copy, and the newest candle stops moving until the period turns over. The shape is
 * identical here because the room lifecycle is.
 */
function seedRoomFromJournal(
  venue: string,
  room: { spec: LiveSpec; acc: FootprintAccumulator; barStart: number; dirty: boolean },
): void {
  const t0 = Date.now();
  const barStart = Math.floor(t0 / room.spec.tfMs) * room.spec.tfMs;
  let n = 0;
  try {
    for (const t of journalTail(venue, room.spec.symbol, barStart)) {
      room.acc.add(t);
      n++;
    }
  } catch (e) {
    console.warn(`[live] room seed failed for ${venue} ${room.spec.symbol}: ${(e as Error).message}`);
    return;
  }
  if (!n) return;
  room.barStart = barStart;
  room.dirty = true;
  console.log(`[live] room ${venue} ${room.spec.symbol} ${room.spec.tickSize}/${room.spec.tfMs}ms `
    + `seeded ${n} prints from the journal in ${Date.now() - t0}ms`);
}

export function createTapeFeed(feed: FeedSpec): TapeFeed {
  const rooms = new Map<string, Room>();
  const tapes = new Map<string, {
    trades: Trade[];
    listeners: Set<(t: Trade[]) => void>;
    pending: Trade[];
    timer?: NodeJS.Timeout;
  }>();
  const roomKey = (s: LiveSpec) => `${s.symbol}|${s.tickSize}|${s.tfMs}`;

  /* One socket for the venue, one set of symbols on it, one retry counter. Venues count
     CONNECTIONS rather than subscriptions against their limits, so symbols share. */
  const sock: { ws: WebSocket | null; symbols: Set<string>; retry: number } = {
    ws: null,
    symbols: new Set(),
    retry: 0,
  };
  let nextId = 1;

  function onTrade(p: RawPrint, already?: Map<string, number>): void {
    const t: Trade = {
      ts: p.ts,
      price: p.price,
      size: p.size,
      side: p.side,
      venue: feed.venue,
      symbol: p.symbol,
      ...(p.id ? { id: p.id } : {}),
    };
    if (heldAlready(already, t)) return;
    journalTrade(t, p.id);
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

  /* A send on a socket that is not open throws a DOMException, and a throw inside a WebSocket
     event listener is caught by nothing: it reaches process.nextTick and takes the process down.
     That failure mode killed this server twice on 2026-08-23 from another module, so every send
     in here goes through one guarded call. */
  function send(ws: WebSocket, frame: string | string[] | null): boolean {
    if (frame === null) return true;
    try {
      for (const one of Array.isArray(frame) ? frame : [frame]) ws.send(one);
      return true;
    } catch {
      return false;
    }
  }

  function connect(symbol?: string): void {
    /* Same poisoned-subscribe guard bybitLive.ts carries: one malformed topic refuses the whole
       subscribe frame at the venue, taking every healthy symbol on the socket down with it. The
       venue's own spelling decides what is malformed - see FeedSpec.symbolRe. */
    const okName = feed.symbolRe ?? /^[A-Z][A-Z0-9-]{1,19}$/;
    if (symbol && !okName.test(symbol)) {
      console.warn(`[live] refusing to subscribe malformed symbol ${JSON.stringify(symbol)}`);
      return;
    }
    if (symbol) sock.symbols.add(symbol);

    if (sock.ws) {
      if (symbol) send(sock.ws, feed.subscribeFrame([symbol], nextId++));
      return;
    }

    const ws = new WebSocket(feed.wsUrl);
    sock.ws = ws;
    let opened = false;
    let lastMsg = Date.now();
    let lastTrade = Date.now();
    let resubAt = 0;
    /* The last moment this socket provably heard the venue - the honest start of any blind
       window. Set on drop, spent on the reconnect that reseeds it. */
    let downFrom = 0;

    const drop = () => {
      if (sock.ws !== ws) return;
      sock.ws = null;
      downFrom = lastMsg;
      const wait = Math.min(30_000, 1000 * 2 ** sock.retry++);
      console.log(`[live] ${feed.venue} disconnected, retrying in ${wait}ms`);
      setTimeout(() => {
        if (sock.symbols.size) connect();
      }, wait);
    };

    ws.addEventListener('open', () => {
      /* A socket superseded while it was still connecting has nothing to say and must not speak
         for the live one. */
      if (sock.ws !== ws) { try { ws.close(); } catch { /* already gone */ } return; }
      const reconnect = sock.retry > 0 || opened;
      opened = true;
      sock.retry = 0;
      lastMsg = Date.now();
      lastTrade = Date.now();
      resubAt = 0;
      send(ws, feed.subscribeFrame([...sock.symbols], nextId++));
      console.log(`[live] connected ${feed.wsUrl} (${[...sock.symbols].join(', ')})`);
      /* MARK THE BLIND WINDOW BEFORE REPAIRING IT: an explicit gap marker is written for every
         symbol the socket carries, so a hole in the record is a fact on disk rather than
         something only the integrity tripwire can infer. Marker first, refill after - whatever
         the seed recovers is already inside the marked window. */
      if (reconnect && downFrom && recorderLockStatus().held) {
        for (const s of sock.symbols) markGap(feed.venue, s, downFrom, Date.now(), 'ws-reconnect');
      }
      /* RESEED after a reconnect, not just at boot. The socket carries nothing from the window it
         was away for, and the journal is the archive until the venue publishes the day - so those
         minutes would be lost for good. seedSymbol floors every print against what the journal
         file already holds, so this cannot double-count. */
      if (reconnect) for (const s of sock.symbols) void seedSymbol(s);
    });

    ws.addEventListener('message', (ev: MessageEvent) => {
      if (sock.ws !== ws) return;
      lastMsg = Date.now();
      let prints: RawPrint[];
      try {
        prints = feed.parse(String(ev.data));
      } catch {
        return;                       // a malformed frame is not a reason to stop listening
      }
      if (!prints.length) return;     // an acknowledgement proves the connection, not the feed
      lastTrade = Date.now();
      for (const p of prints) onTrade(p);
    });

    ws.addEventListener('close', drop);
    ws.addEventListener('error', drop);

    const watchdog = setInterval(() => {
      if (sock.ws !== ws) { clearInterval(watchdog); return; }
      const now = Date.now();
      if (now - lastMsg > SILENT_MS) {
        console.log(`[live] ${feed.venue} silent ${SILENT_MS / 1000}s - terminating half-open socket`);
        clearInterval(watchdog);
        try { ws.close(); } catch { /* already dead */ }
        drop();
        return;
      }
      if (!sock.symbols.size) return;   // nothing subscribed means nothing is expected
      const quiet = now - lastTrade;
      if (quiet > DEAD_MS && resubAt && now - resubAt > RESUB_MS) {
        console.log(`[live] ${feed.venue} no trades for ${Math.round(quiet / 1000)}s after a resubscribe - recycling`);
        clearInterval(watchdog);
        try { ws.close(); } catch { /* already dead */ }
        drop();
        return;
      }
      if (quiet > RESUB_MS && now - resubAt > RESUB_MS) {
        resubAt = now;
        console.log(`[live] ${feed.venue} no trades for ${Math.round(quiet / 1000)}s - resubscribing`);
        send(ws, feed.subscribeFrame([...sock.symbols], nextId++));
      }
    }, 10_000);

    if (feed.heartbeat) {
      const beat = setInterval(() => {
        if (sock.ws !== ws) { clearInterval(beat); return; }
        send(ws, feed.heartbeat!.frame);
      }, feed.heartbeat.everyMs);
    }
  }

  /**
   * Seed from the venue's REST tape, so the forming bar is not empty on the first paint and the
   * minutes a restart or reconnect was away land in the journal.
   *
   * Every venue caps this at somewhere between sixty and a thousand prints, which is a partial
   * repair rather than a complete one - the complete one is the recorder running continuously -
   * and the day is rewritten from the archive when the venue publishes it.
   */
  async function seedSymbol(symbol: string): Promise<void> {
    let list: RawPrint[];
    try {
      list = await feed.seed(symbol);
    } catch (e) {
      console.warn(`[live] ${feed.venue} seed failed for ${symbol}: ${(e as Error).message}`);
      return;
    }
    if (!list.length) return;

    /* One multiset per day the seed touches - a boot near midnight spans two files - built here
       once rather than per print, because each one reads a journal file. */
    const held = new Map<string, Map<string, number>>();
    const heldFor = (ts: number): Map<string, number> => {
      const day = new Date(ts).toISOString().slice(0, 10);
      let m = held.get(day);
      if (m === undefined) {
        m = journalCounts(feed.venue, symbol, day);
        held.set(day, m);
      }
      return m;
    };
    for (const p of list) heldFor(p.ts);
    let heldTotal = 0;
    for (const m of held.values()) for (const c of m.values()) heldTotal += c;

    for (const p of list) onTrade(p, heldFor(p.ts));

    /* Report what LANDED, not what was fetched: "seeded with 1000" while writing nothing is the
       line that makes a stalled recorder look healthy. Every skip decremented the multiset, so
       the drop in its total IS the number already held. */
    let remaining = 0;
    for (const m of held.values()) for (const c of m.values()) remaining += c;
    const already = heldTotal - remaining;
    console.log(`[live] seeded ${feed.venue} ${symbol}: ${list.length} fetched, ${already} already recorded, ${list.length - already} new`);
  }

  return {
    venue: feed.venue,

    startRecording(symbol: string): void {
      connect(symbol);
      void seedSymbol(symbol);
    },

    subscribe(spec: LiveSpec, fn: Listener): () => void {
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
        /* SEEDED BEFORE IT JOINS THE FAN-OUT, for the reason bybitLive.ts spells out: an empty
           accumulator makes the forming bar a fraction of its real size, every client refuses a
           partial bar over the archive's fuller one, and the newest candle stops moving until the
           period turns over. Synchronously, so no socket message can interleave. */
        seedRoomFromJournal(feed.venue, room);
        rooms.set(key, room);
        void seedSymbol(spec.symbol);
        room.timer = setInterval(() => {
          const r = rooms.get(key);
          if (!r || !r.dirty || !r.listeners.size) return;
          r.dirty = false;
          const { bars } = r.acc.finish(0);
          if (!bars.length) return;
          /* Today exists only here until the archive publishes it, so a restart would otherwise
             lose everything since midnight. persistClosed only tops up a grid that already
             exists, so this cannot invent a dataset for whatever tick a browser happens to be
             on, and it drops the forming bar. */
          try {
            persistClosed(
              { venue: feed.venue, symbol: r.spec.symbol, tickSize: r.spec.tickSize, tfMs: r.spec.tfMs },
              bars,
            );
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

      /* Replay what the room already holds: on a quiet book the next trade can be minutes away,
         and a fresh subscriber would otherwise stare at nothing while the feed is "live". */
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
    },

    subscribeTape(symbol: string, fn: (trades: Trade[]) => void): () => void {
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
    },

    status() {
      return {
        venue: feed.venue,
        rooms: [...rooms.values()].map((r) => ({
          symbol: r.spec.symbol,
          tick: r.spec.tickSize,
          tfMinutes: r.spec.tfMs / 60_000,
          listeners: r.listeners.size,
          barStart: r.barStart,
        })),
        sockets: [{ url: feed.wsUrl, connected: !!sock.ws, symbols: [...sock.symbols] }],
      };
    },
  };
}
