/* Open interest, recorded live, so an OI candle has a range instead of being a dash.
 *
 * WHY THIS EXISTS. The OI store was fed entirely by a catch-up job reading Bybit's
 * `open-interest` history endpoint, and the finest series that endpoint publishes is FIVE MINUTES.
 * Every consequence the owner has been looking at follows from that one number:
 *
 *   - on a 5m chart each bucket holds exactly one reading, so high === low === close on 100% of
 *     bars. A candle with no range is a dash. "It's not candles, not fully candles."
 *   - on 1m, four bars in five have no reading at all and draw as the carried hairline.
 *   - the forming bar never moves, because the tail only advances when the poller next runs.
 *
 * No amount of drawing fixes that. A candle cannot show a high the data does not contain.
 *
 * WHAT THE SOCKET ACTUALLY GIVES, probed rather than remembered (60s on tickers.BTCUSD, 2026-08-23):
 *   - `tickers.{symbol}` carries `openInterest` on the snapshot and on any delta where it changed.
 *   - 118 ticker messages in that minute, 2 of which carried openInterest: the field is omitted
 *     from a delta when it has not moved, so listening costs one write per actual change.
 *   - changes arrived about once a minute - five times finer than the archive, which is the
 *     difference between "no range" and a real intrabar high and low.
 *
 * WHERE IT WRITES, AND WHY THAT IS SAFE. Straight into the same day file the catch-up job uses, so
 * nothing downstream needs to know two writers exist: `oiBars` buckets by timestamp and takes the
 * high, low and close of whatever samples land in each bucket. The catch-up merges BY TIMESTAMP and
 * keeps rows it already has, so it adds its five-minute points around ours and never overwrites
 * them. A live sample that happens to land on an exact five-minute boundary is nudged one
 * millisecond, because that is the single timestamp the two writers could ever collide on.
 *
 * And it writes only under the recorder lock. The tape journal was found doubled on 2026-08-23
 * because a forgotten second server on port 8099 was recording the same feed; open interest is a
 * LEVEL rather than a count, so a duplicate row is less destructive there - but a duplicate is
 * still a second opinion about a number that has one value, and the lock already exists.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { recorderLockStatus } from './recorderLock.js';

const WS_URL = 'wss://stream.bybit.com/v5/public/inverse';
const LINEAR_WS_URL = 'wss://stream.bybit.com/v5/public/linear';

/** Bybit's own split: USDT-quoted is linear, everything else on this venue is inverse. */
const isLinear = (symbol: string) => symbol.endsWith('USDT');
const categoryOf = (symbol: string) => (isLinear(symbol) ? 'linear' : 'inverse');
const dayOf = (ts: number) => new Date(ts).toISOString().slice(0, 10);

const filePath = (symbol: string, date: string, root = 'data') =>
  join(root, 'oi', 'bybit', categoryOf(symbol), symbol, `${date}.ndjson`);

interface OiRow {
  ts: number;
  openInterest: number;
  openInterestValue: number;
  topTraderAccountRatio: number | null;
  topTraderPositionRatio: number | null;
  globalAccountRatio: number | null;
  takerBuySellRatio: number | null;
}

interface Room {
  symbol: string;
  /** the last value WRITTEN, so an unchanged reading costs nothing */
  last: number | null;
  /** when it was written - /api/oi/live serves this reading with its time */
  ts: number | null;
  written: number;
}

const rooms = new Map<string, Room>();
const sockets = new Map<string, { ws: any; symbols: Set<string>; retry: number }>();

/* The last value on disk for today, read once at startup. Without it a restart writes a duplicate
   of the reading it already has - harmless in a bucket, but it makes the record lie about how
   often the number moved. */
function lastOnDisk(symbol: string, root: string): number | null {
  const p = filePath(symbol, dayOf(Date.now()), root);
  if (!existsSync(p)) return null;
  const lines = readFileSync(p, 'utf8').trimEnd().split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    try {
      const r = JSON.parse(line) as OiRow;
      if (Number.isFinite(r.openInterest)) return r.openInterest;
    } catch {
      /* a torn last line is skipped rather than failing the boot */
    }
  }
  return null;
}

function record(room: Room, oi: number, oiValue: number, root: string, evtTs?: number): void {
  if (room.last !== null && oi === room.last) return;
  const status = recorderLockStatus();
  if (!status.held) return;

  /* THE VENUE'S OWN CLOCK, where it named one. The ticker delta carries `ts` - the event time of
     the reading - and that is what a row should be stamped with, so a later replay can say when
     the number ACTUALLY moved rather than when this process happened to hear about it. The local
     clock is the fallback for a message that names none (2026-10-03 audit: every row used to be
     receive-stamped). */
  let ts = Number.isFinite(evtTs) && (evtTs as number) > 0 ? (evtTs as number) : Date.now();
  /* The one timestamp the two writers could collide on. The catch-up's points are exactly on the
     five-minute boundary; nudging ours by a millisecond keeps both, in the right order, in the
     right bucket. */
  if (ts % 300_000 === 0) ts += 1;
  /* The live reading is served as well as written - /api/oi/live hands it to the chart the second
     the socket does, so the forming OI bar moves in realtime like the reference's. */
  room.ts = ts;

  const row: OiRow = {
    ts,
    openInterest: oi,
    /* THE TWO WRITERS MUST AGREE ON WHAT THIS FIELD MEANS.
       On an inverse contract the ticker's own `openInterestValue` is the position in COIN - the
       first live row recorded 479,257,806 contracts against a "value" of 6193.43 BTC - while every
       row the archive writer has ever put in this file carries the USD figure in both columns. Two
       units under one name in one file is a trap for whoever reads it next, so inverse takes the
       contract count for both, exactly as the backfill does, and only linear uses the ticker's
       value (there `openInterest` is the coin count and the value is its notional). */
    openInterestValue: isLinear(room.symbol) && Number.isFinite(oiValue) ? oiValue : oi,
    /* The ticker carries no long/short ratios. Null, not zero: a zero ratio plots. */
    topTraderAccountRatio: null,
    topTraderPositionRatio: null,
    globalAccountRatio: null,
    takerBuySellRatio: null,
  };

  const p = filePath(room.symbol, dayOf(ts), root);
  mkdirSync(dirname(p), { recursive: true });
  appendFileSync(p, JSON.stringify(row) + '\n');
  room.last = oi;
  room.written++;
}

function connect(url: string, root: string): void {
  const entry = sockets.get(url);
  if (!entry || !entry.symbols.size) return;

  /* The platform WebSocket, the same one every other feed in this directory uses. */
  const ws = new WebSocket(url);
  entry.ws = ws;

  ws.addEventListener('open', () => {
    entry.retry = 0;
    ws.send(JSON.stringify({
      op: 'subscribe',
      args: [...entry.symbols].map((s) => `tickers.${s}`),
    }));
  });

  ws.addEventListener('message', (ev: MessageEvent) => {
    let msg: any;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (msg.success === false) {
      console.log(`[oi-live] subscribe refused: ${msg.ret_msg}`);
      /* A REFUSED TOPIC POISONS THE WHOLE SUBSCRIBE. Bybit rejects the op when even one topic is
         unknown, and every OTHER symbol in the same args array goes unsubscribed with it - which
         is exactly how live open interest went silent: one dead legacy symbol (BTCPERP) in the
         list refused the op, and tickers.BTCUSD quietly never subscribed. So the dead symbol is
         evicted and the socket re-subscribes with the survivors. */
      /* The name may carry punctuation: Bybit lists a perpetual literally called --HELP, and a
         topic of tickers.--HELP matched nothing here, so the dead symbol was never evicted and
         the refusal repeated forever. Anything that is not whitespace is a name. */
        const dead = /handler not found,topic:tickers\.(\S+)/.exec(String(msg.ret_msg ?? ''))?.[1];
      if (dead) {
        entry.symbols.delete(dead);
        rooms.delete(dead);
        console.log(`[oi-live] dropped dead symbol ${dead}, resubscribing ${[...entry.symbols].join(', ')}`);
        try { ws.close(); } catch { /* already gone */ }
      }
      return;
    }
    if (typeof msg.topic !== 'string' || !msg.topic.startsWith('tickers.')) return;
    const symbol = msg.topic.slice('tickers.'.length);
    const room = rooms.get(symbol);
    if (!room) return;
    /* A delta omits every field that did not change, so an absent openInterest is "no news"
       rather than "zero". */
    const oi = parseFloat(msg.data?.openInterest);
    if (!Number.isFinite(oi) || oi <= 0) return;
    record(room, oi, parseFloat(msg.data?.openInterestValue), root, Number(msg.ts));
  });

  ws.addEventListener('close', () => {
    if (entry.ws !== ws) return;           // a newer socket already owns this url
    entry.retry = Math.min(entry.retry + 1, 6);
    const wait = Math.min(30_000, 1000 * 2 ** entry.retry);
    setTimeout(() => connect(url, root), wait);
  });
  ws.addEventListener('error', () => { try { ws.close(); } catch { /* already gone */ } });
}

/**
 * Start recording live open interest for these Bybit symbols.
 *
 * Serving is unaffected by the lock - a process that does not hold it simply does not write, the
 * same contract the tape recorder has.
 */
export function startBybitOiLive(symbols: string[], root = 'data'): void {
  const wanted = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];
  if (!wanted.length) return;

  for (const symbol of wanted) {
    if (rooms.has(symbol)) continue;
    rooms.set(symbol, { symbol, last: lastOnDisk(symbol, root), ts: null, written: 0 });
    const url = isLinear(symbol) ? LINEAR_WS_URL : WS_URL;
    const entry = sockets.get(url) ?? { ws: null, symbols: new Set<string>(), retry: 0 };
    entry.symbols.add(symbol);
    sockets.set(url, entry);
  }

  for (const url of sockets.keys()) if (!sockets.get(url)!.ws) connect(url, root);
  console.log(`[oi-live] recording open interest for ${wanted.join(', ')}`);
}

/** What has been written this run, for the diagnostics panel. */
export function bybitOiLiveStatus(): Array<{ symbol: string; last: number | null; written: number }> {
  return [...rooms.values()].map((r) => ({ symbol: r.symbol, last: r.last, written: r.written }));
}

/** The newest live reading per symbol, straight from memory - no disk, no archive. /api/oi/live
 *  serves it, and the chart patches its forming OI bar with it the second the socket does. */
export function bybitOiLiveLatest(): Array<{ symbol: string; category: string; oi: number; ts: number }> {
  return [...rooms.values()]
    .filter((r) => r.last != null && r.ts != null)
    .map((r) => ({ symbol: r.symbol, category: categoryOf(r.symbol), oi: r.last as number, ts: r.ts as number }));
}
