/* The tape journal: every live trade, appended to disk as it arrives.
 *
 * This is the recorder the APEP box used to be. Exchange archives lag about a day, so "today"
 * exists nowhere durable until tomorrow - the live rooms aggregate in memory and die with the
 * process, and persistClosed only tops up grids somebody currently has open in a browser. The
 * recording has to be independent of viewers and independent of restarts, which means raw trades
 * on disk, one file per UTC day, append-only.
 *
 * Format is exactly the CSV the importer already reads (epoch_ms,side,quantity,price), so the
 * journal needs no importer of its own - it is fed through the same path the APEP export was.
 *
 * DEDUPE AT THE DOOR. The REST seed overlaps the WebSocket by design, and a reconnect can replay
 * prints. Rooms tolerate that (the forming bar is a stand-in); a journal must not, because the
 * importer rebuilds whole days from it and a duplicated trade becomes doubled volume that looks
 * exactly like real volume. Bybit stamps every print with an execId on both transports, so the
 * journal keeps a bounded set of recent ids and drops what it has seen. A print WITHOUT an id is
 * accepted - refusing it would drop real trades to guard against a duplicate that may not exist,
 * and the official archive overwrites the whole day within about 24 hours either way.
 */
import { appendFile, mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { closeSync, existsSync, fstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fsSymbol, symbolFromPath } from '../util/symbolPath.js';
import { tapeDayPath } from '../store/frames.js';
import { writesAllowed } from './diskGuard.js';
import type { Trade } from '../types.js';

const JOURNAL_ROOT = join('data', 'journal');
/* Thirty days, up from four: the journal stopped being only a healing buffer for the 1m
 * warehouse the day seconds timeframes started folding from it - it is now the seconds archive,
 * and its depth is exactly how far back a seconds chart can go. ~10-25MB per symbol-day. */
const RETENTION_DAYS = Number(process.env.JOURNAL_RETENTION_DAYS ?? 30);
/* A ceiling in BYTES as well as in days - see the memo on sweepJournal for why the day count on
   its own stopped being a limit once there were more than a couple of tapes. Gigabytes; 0 is off. */
const MAX_BYTES = Number(process.env.JOURNAL_MAX_GB ?? 0) * 1e9;
const FLUSH_MS = 2000;
const SEEN_MAX = 60_000;

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/* One buffer per symbol-day file, flushed on a timer. appendFile calls are chained per file so
 * two flushes can never interleave halfway through a line. */
const buffers = new Map<string, { dir: string; file: string; lines: string[]; writing: Promise<void> }>();
const seenIds = new Map<string, Set<string>>();
const madeDirs = new Set<string>();
let flushTimer: NodeJS.Timeout | null = null;

function dedupe(symbol: string, id: string | undefined): boolean {
  if (!id) return false;
  let ids = seenIds.get(symbol);
  if (!ids) {
    ids = new Set();
    seenIds.set(symbol, ids);
  }
  if (ids.has(id)) return true;
  ids.add(id);
  /* Bounded: drop the oldest half once the set grows past the cap. Insertion order is enough -
     duplicates arrive within seconds of the original, never hours. */
  if (ids.size > SEEN_MAX) {
    let n = 0;
    for (const k of ids) {
      ids.delete(k);
      if (++n >= SEEN_MAX / 2) break;
    }
  }
  return false;
}

async function flushOne(b: { dir: string; file: string; lines: string[]; writing: Promise<void> }): Promise<void> {
  if (!b.lines.length) return;
  /* THE DISK GUARD COMES BEFORE THE SWAP. The buffer's lines are only handed to the append (and
     cleared) when writing is allowed; under the guard they STAY in memory - bounded by the tape's
     own rate - so a full disk delays the record rather than corrupting it or dropping it. A
     half-appended line is the one failure no downstream reader can forgive. */
  if (!writesAllowed()) return;
  const chunk = b.lines.join('');
  b.lines = [];
  b.writing = b.writing.then(async () => {
    if (!madeDirs.has(b.dir)) {
      await mkdir(b.dir, { recursive: true });
      madeDirs.add(b.dir);
    }
    await appendFile(b.file, chunk, 'utf8');
  }).catch((e) => {
    // a disk problem must not take the feed down; the archive remains the source of record
    console.warn(`[journal] append failed: ${(e as Error).message}`);
  });
  await b.writing;
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    for (const b of buffers.values()) void flushOne(b);
  }, FLUSH_MS);
  /* Do not hold the process open for the journal alone (tests, CLIs that import the live layer). */
  flushTimer.unref?.();
}

/**
 * What the file ALREADY HOLDS, as a multiset of prints.
 *
 * The in-memory dedupe set dies with the process, so across a restart nothing in memory knows
 * what the previous process wrote. The guard used to be a single floor timestamp - the last line
 * of the file - and it was wrong in both directions at once:
 *
 *  - LEAKY, because the journal is not time-ordered. A seed appends the downtime window AFTER
 *    the newer tape the socket has already written, so "the last line" is not the newest print,
 *    and the next seed floors against a stale value and re-writes tape the file already held.
 *    Measured on 2026-08-23: our journal carried 17.6% identical prints against the venue's own
 *    1.70% baseline of genuinely-separate fills, concentrated on the days with the most restarts.
 *    A duplicated print is doubled volume in a cluster cell that looks exactly like real volume.
 *  - OVER-STRICT, because it also drops every print at or before the floor - including the ones
 *    the recorder genuinely missed while it was down, which is the tape a seed exists to recover.
 *
 * A multiset of the lines already on disk answers both exactly. A print is skipped only when the
 * file already holds that many copies of it, so the venue's own repeated fills - one taker
 * sweeping several makers at one price, same millisecond, same size, same price, different exec
 * ids - are preserved rather than collapsed, and anything genuinely absent is written.
 *
 * Reads a bounded TAIL. A seed carries a thousand prints, a few tens of kilobytes; four megabytes
 * covers that many times over on any instrument, and this runs only when a socket connects.
 */
const TAIL_BYTES = 4 << 20;

export function journalCounts(venue: string, symbol: string, day: string): Map<string, number> {
  const counts = new Map<string, number>();
  try {
    const fd = openSync(join(journalDir(venue, symbol), `${day}.csv`), 'r');
    try {
      const size = fstatSync(fd).size;
      if (!size) return counts;
      const len = Math.min(TAIL_BYTES, size);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      const text = buf.toString('utf8');
      /* The first line of a mid-file read is a fragment; dropping it can only make the guard
         more permissive, which costs at most one re-written print. */
      const lines = text.split('\n');
      for (let i = size > len ? 1 : 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        const key = printKey(line);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    } finally {
      closeSync(fd);
    }
  } catch {
    /* no file yet - the seed writes everything, which is correct for a fresh day */
  }
  return counts;
}

/**
 * The line the journal writes for a trade. One definition, so the dedupe and the writer agree.
 *
 * The fifth field is the venue's EXEC ID, and it is what makes a duplicate provable. Four fields
 * describe a print; they do not identify it, because a taker sweeping several makers at one price
 * produces prints that are identical in all four - 1.70% of Bybit's own BTCUSD tape. Without an
 * id a repair has to guess which repeats are real, and guessing about volume is how a chart
 * starts lying quietly. With one, "the same trade twice" is a fact rather than a suspicion.
 *
 * Old files have four fields and stay readable: every reader takes the first four positionally
 * and treats the id as optional.
 */
export function journalLine(t: Trade, execId?: string): string {
  const base = `${t.ts},${t.side === 'buy' ? 'b' : 's'},${t.size},${t.price}`;
  const id = execId ?? t.id;
  return id ? `${base},${id}` : base;
}

/** A line reduced to the four fields that describe the print, so files written before the exec id
 *  column existed compare equal to files written after it. */
export function printKey(line: string): string {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    if (line.charCodeAt(i) !== 44 /* , */) continue;
    if (++n === 4) return line.slice(0, i);
  }
  return line;
}

/**
 * Is this print ALREADY on disk, according to the multiset journalCounts() built?
 *
 * Consuming: each hit decrements, so three identical prints in the feed against two on disk
 * writes exactly one. That is what keeps the venue's own repeated fills - one taker sweeping
 * several makers at one price, same millisecond, same size, different exec ids - from being
 * collapsed into a single print by a guard meant to catch duplicates.
 *
 * Lives here rather than in the seed so the writer and the guard cannot drift apart on what a
 * line is, and so it can be tested without a socket.
 */
export function heldAlready(already: Map<string, number> | undefined, t: Trade): boolean {
  if (!already) return false;
  const key = printKey(journalLine(t));
  const n = already.get(key) ?? 0;
  if (n <= 0) return false;
  already.set(key, n - 1);
  return true;
}

/**
 * THE RECENT TAPE, back to `sinceMs`, read straight off the journal.
 *
 * A live room's accumulator starts EMPTY, and it can only be filled by trades that arrive after
 * it exists - so a room created twenty minutes into a thirty-minute bar reported a twentieth of
 * that bar's volume. Every client then refused it, correctly, because a partial live bar must
 * never overwrite the archive's fuller copy of the same bar; the visible result was a chart whose
 * newest candle simply stopped moving until the next period began.
 *
 * The data was never missing. The journal has had it all along - it is the recorder, running
 * independently of who is watching - so a new room reads its own history back rather than waiting
 * for the market to say it again.
 *
 * Read as a bounded TAIL, doubling until the window is covered or the cap is reached: a day is ten
 * to twenty-five megabytes, a thirty-minute window is well under one, and reading either from the
 * end costs a seek rather than a scan. Under-seeding is the failure mode when the cap is hit,
 * which is the safe direction - a partial bar is refused by the same guard that refused an empty
 * one, and nothing is ever counted twice.
 *
 * Callers must read SYNCHRONOUSLY and before the room joins the fan-out. Node runs one thing at a
 * time, so a sync read cannot interleave with a socket message, and the room therefore cannot
 * receive a print through both paths.
 */
/* THE BUDGET, and why it is shaped like this.
 *
 * The first version of this read a tail that DOUBLED to 32MB, decoded it into one JavaScript
 * string and split that into a line per print - once per room. It took liquiditycharts.xyz down
 * for six minutes with "Ineffective mark-compacts near heap limit": the box runs at about 500MB
 * against a 713MB cap, so a couple of hundred megabytes of transient strings is the whole
 * headroom. See reference_liquiditycharts_box_memory_cap.
 *
 * So it walks BACKWARDS through the file in one-megabyte windows, through ONE buffer allocated
 * once and reused for every window of every call, and stops as soon as a window reaches back past
 * the time asked for. Peak retained is that single buffer, whatever the file's size and however
 * many rooms open at once. Measured across every journalled symbol on this install: 87,164 prints
 * replayed in 144ms, 2.1MB of peak heap above base, 0.1MB retained.
 *
 * Eight windows is the ceiling, so a very busy instrument on a long timeframe is seeded partly
 * rather than fully - and a partial seed is refused by exactly the same guard that refused an
 * empty one, so running out of budget is "no worse than before" rather than "wrong".
 */
const SEED_WINDOW = 1 << 20;
const SEED_MAX_WINDOWS = 8;
const SEED_MAX_PRINTS = 60_000;
/* A sync read on a request path has to give the event loop back. */
const SEED_MAX_MS = 40;

/* Allocated once. Reads are synchronous and this is never re-entered, so one buffer serves every
   window of every call - which is the difference between a bounded seed and an OOM. */
let seedBuf: Buffer | null = null;

/**
 * Replay the recent tape back to `sinceMs`, one print at a time.
 *
 * A live room's accumulator starts EMPTY, and it can only be filled by trades that arrive after
 * it exists - so a room created twenty minutes into a thirty-minute bar reported a twentieth of
 * that bar's volume. Every client then refused it, correctly, because a partial live bar must
 * never overwrite the archive's fuller copy of the same bar; the visible result was a chart whose
 * newest candle simply stopped moving until the next period began. Measured at 2.2%.
 *
 * The data was never missing. The journal has had it all along - it is the recorder, running
 * independently of who is watching - so a new room reads its own history back rather than waiting
 * for the market to say it again.
 *
 * NEWEST FIRST, which is not a problem: FootprintAccumulator is order-independent by construction
 * (see its own header - it resolves open and close from the earliest and latest timestamp seen
 * rather than from arrival order), and reading backwards is what lets this stop early.
 *
 * STREAMING, not collecting: `onTrade` is called with a short-lived object the caller consumes
 * immediately. Nothing is accumulated here.
 *
 * Callers must read SYNCHRONOUSLY and before the room joins the fan-out. Node runs one thing at a
 * time, so a sync read cannot interleave with a socket message, and the room therefore cannot
 * receive a print through both paths.
 *
 * @returns how many prints were replayed
 */
export function journalReplay(
  venue: string,
  symbol: string,
  sinceMs: number,
  onTrade: (t: Trade) => void,
): number {
  const started = Date.now();
  const state = { n: 0, windows: 0 };
  /* Newest day first: this walks backwards, and midnight is the only time two days are within one
     window's reach. */
  const days = [...new Set([
    new Date().toISOString().slice(0, 10),
    new Date(sinceMs).toISOString().slice(0, 10),
  ])].sort().reverse();
  for (const day of days) {
    if (state.windows >= SEED_MAX_WINDOWS || state.n >= SEED_MAX_PRINTS) break;
    if (Date.now() - started > SEED_MAX_MS) break;
    replayDay(venue, symbol, day, sinceMs, onTrade, state, started);
  }
  return state.n;
}

function replayDay(
  venue: string,
  symbol: string,
  day: string,
  sinceMs: number,
  onTrade: (t: Trade) => void,
  state: { n: number; windows: number },
  started: number,
): void {
  let fd: number;
  try {
    fd = openSync(join(journalDir(venue, symbol), `${day}.csv`), 'r');
  } catch {
    return;                 // no journal for that day: nothing to seed from, and that is fine
  }
  try {
    const size = fstatSync(fd).size;
    if (!size) return;
    if (!seedBuf) seedBuf = Buffer.allocUnsafe(SEED_WINDOW);
    const buf = seedBuf;

    let end = size;
    while (end > 0) {
      if (state.windows >= SEED_MAX_WINDOWS || state.n >= SEED_MAX_PRINTS) return;
      if (Date.now() - started > SEED_MAX_MS) return;
      state.windows++;

      const len = Math.min(SEED_WINDOW, end);
      const at = end - len;
      readSync(fd, buf, 0, len, at);

      /* The window starts mid-line unless it starts at the file's own beginning. The byte after
         that first newline is where this window's first COMPLETE line begins, and it is also
         where the next window back must stop - so no line is read twice or missed. */
      let from = 0;
      if (at > 0) {
        const nl = buf.indexOf(10, 0);
        if (nl < 0 || nl >= len) { end = at; continue; }
        from = nl + 1;
      }

      let oldest = Infinity;
      let cursor = from;
      let sinceCheck = 0;
      while (cursor < len) {
        if (state.n >= SEED_MAX_PRINTS) return;
        /* The time budget was only read between WINDOWS, so one megabyte of dense tape could run
           to 76ms in a single pass - nearly twice what this is allowed to hold the event loop
           for. Checked every few thousand lines instead: often enough to bound the overrun,
           rarely enough that the clock read is not the cost. */
        if (++sinceCheck >= 4096) {
          sinceCheck = 0;
          if (Date.now() - started > SEED_MAX_MS) return;
        }
        let nl = buf.indexOf(10, cursor);
        if (nl < 0 || nl > len) nl = len;
        const t = parseLine(buf, cursor, nl, venue, symbol, sinceMs);
        if (t) {
          if (t.ts < oldest) oldest = t.ts;
          onTrade(t);
          state.n++;
        } else {
          /* Only a timestamp is needed to know how far back this window reached, and a line is
             rejected for being too old far more often than for anything else. */
          const c1 = buf.indexOf(44, cursor);
          if (c1 > cursor && c1 < nl) {
            const ts = Number(buf.toString('latin1', cursor, c1));
            if (Number.isFinite(ts) && ts < oldest) oldest = ts;
          }
        }
        cursor = nl + 1;
      }

      /* This window already reached back past what was asked for: nothing older is wanted. */
      if (Number.isFinite(oldest) && oldest <= sinceMs) return;
      end = at + from;
    }
  } catch {
    /* a read problem must not stop a subscription; an unseeded room is what shipped before */
  } finally {
    closeSync(fd);
  }
}

/** One journal line - `ts,side,size,price[,id]` - or null if it is not a print worth having. */
function parseLine(
  buf: Buffer, from: number, to: number, venue: string, symbol: string, sinceMs: number,
): Trade | null {
  const c1 = buf.indexOf(44, from);
  if (c1 < 0 || c1 >= to) return null;
  const ts = Number(buf.toString('latin1', from, c1));
  /* The cheapest test first, and the one that rejects most of a window. */
  if (!Number.isFinite(ts) || ts < sinceMs) return null;
  const c2 = buf.indexOf(44, c1 + 1);
  if (c2 < 0 || c2 >= to) return null;
  const c3 = buf.indexOf(44, c2 + 1);
  if (c3 < 0 || c3 >= to) return null;
  const c4 = buf.indexOf(44, c3 + 1);
  const priceEnd = c4 >= 0 && c4 < to ? c4 : to;
  const size = parseFloat(buf.toString('latin1', c2 + 1, c3));
  const price = parseFloat(buf.toString('latin1', c3 + 1, priceEnd));
  /* The same guard the importer keeps: a placeholder print at price 0 takes a bar's low to zero
     and the price axis with it. */
  if (!(size > 0) || !(price > 0)) return null;
  const id = priceEnd < to ? buf.toString('latin1', priceEnd + 1, to).trim() : '';
  return {
    ts,
    price,
    size,
    side: buf[c1 + 1] === 98 /* b */ ? 'buy' : 'sell',
    venue,
    symbol,
    ...(id ? { id } : {}),
  };
}

/**
 * The same tape as an array, oldest first, for tests and gates. Production streams; nothing on a
 * request path should ask for this.
 */
export function journalTail(venue: string, symbol: string, sinceMs: number): Trade[] {
  const out: Trade[] = [];
  journalReplay(venue, symbol, sinceMs, (t) => out.push(t));
  out.sort((a, b) => a.ts - b.ts);
  return out;
}

/**
 * The newest timestamp already ON DISK for a symbol-day. Kept for callers that only need a cheap
 * high-water mark; the seed path uses journalCounts() instead, for the reasons above.
 */
export function journalFloorMs(venue: string, symbol: string, day: string): number {
  try {
    const fd = openSync(join(journalDir(venue, symbol), `${day}.csv`), 'r');
    try {
      const size = fstatSync(fd).size;
      if (!size) return 0;
      const len = Math.min(65_536, size);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      const lines = buf.toString('utf8').split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (!line) continue;
        const ts = Number(line.slice(0, line.indexOf(',')));
        if (Number.isFinite(ts) && ts > 0) return ts;
      }
    } finally {
      closeSync(fd);
    }
  } catch {
    /* no file yet - nothing to floor against */
  }
  return 0;
}

/* THE WRITE GATE. Off means this process is not the recorder.
 *
 * The gate belongs here rather than in the recorder because the recorder is not the only writer:
 * every socket a VIEWER opens runs through onTrade too, so gating only the always-on recorder
 * would leave a second instance journalling whatever someone happened to have on screen. One
 * switch, at the single point where a line becomes a byte on disk. See recorderLock.ts.
 *
 * Default ON: the CLIs and the tests that drive this module directly are single processes doing
 * exactly what they were asked to. The server turns it off when it does not hold the lock. */
let recording = true;

export function setJournalRecording(on: boolean): void {
  recording = on;
}

export const journalRecording = (): boolean => recording;

/** Record one live print. Called for every trade the live layer sees, viewer or no viewer. */
export function journalTrade(t: Trade, execId?: string): void {
  if (!recording) return;
  if (dedupe(t.symbol, execId)) return;
  const day = utcDay(t.ts);
  const key = `${t.venue}|${t.symbol}|${day}`;
  let b = buffers.get(key);
  if (!b) {
    const dir = journalDir(t.venue, t.symbol);
    b = { dir, file: join(dir, `${day}.csv`), lines: [], writing: Promise.resolve() };
    buffers.set(key, b);
    /* A new day's buffer means yesterday's is done growing; keep the map from accumulating one
       entry per day forever. The file itself stays for the importer and the retention sweep. */
    for (const [k, old] of buffers) {
      if (k !== key && k.startsWith(`${t.venue}|${t.symbol}|`)) {
        void flushOne(old);
        buffers.delete(k);
      }
    }
  }
  b.lines.push(journalLine(t, execId) + '\n');
  scheduleFlush();
}

/** Flush everything now - the import path calls this so it reads a complete file. */
export async function flushJournal(): Promise<void> {
  await Promise.all([...buffers.values()].map((b) => flushOne(b)));
}

/** Journal files for one venue+symbol, newest last. */
export function journalDir(venue: string, symbol: string): string {
  return join(JOURNAL_ROOT, venue, fsSymbol(symbol));
}

/** Every journal day file on disk, with its day, its size and where it lives. */
async function journalFiles(): Promise<Array<{ day: string; path: string; bytes: number; venue: string; symbol: string; stray: boolean }>> {
  const out: Array<{ day: string; path: string; bytes: number; venue: string; symbol: string; stray: boolean }> = [];
  let venues: string[] = [];
  try {
    venues = await readdir(JOURNAL_ROOT);
  } catch {
    return out; // no journal yet
  }
  for (const venue of venues) {
    let symbols: string[] = [];
    try {
      symbols = await readdir(join(JOURNAL_ROOT, venue));
    } catch {
      continue;
    }
    for (const symbol of symbols) {
      let files: string[] = [];
      try {
        files = await readdir(join(JOURNAL_ROOT, venue, symbol));
      } catch {
        continue;
      }
      for (const f of files) {
        /* A journal day file, OR one of the staging suffixes an interrupted repair/import can
           leave behind (`.csv.local`, `.csv.new`). The strict `.csv` match left those out of the
           retention sweep forever - two 2026-08-21 strays survived a month of sweeps on exactly
           that. Same day, same cutoff. */
        const m = /^(\d{4}-\d{2}-\d{2})\.csv(\.local|\.new)?$/.exec(f);
        if (!m) continue;
        const path = join(JOURNAL_ROOT, venue, symbol, f);
        let bytes = 0;
        try {
          bytes = (await stat(path)).size;
        } catch {
          continue; // vanished between the listing and the question
        }
        out.push({ day: m[1]!, path, bytes, venue, symbol, stray: !!m[2] });
      }
    }
  }
  return out;
}

/* NO RAW DAY LEAVES THIS DISK WITHOUT A VERIFIED ARCHIVE OF ITSELF.
 *
 * The journal's retention was cut from thirty days to seven the day the tape archive landed
 * (runtime.conf), and that introduced the one race this store cannot afford: a sweep running
 * before the archive service has compacted a day would delete the only copy of it. So a journal
 * day file is deletable ONLY once its zstd archive exists on disk (built by store/frames.ts,
 * verified before rename). Staging strays carry no record and need no such protection. If the
 * archive service is down for longer than the retention window, the journal simply outgrows the
 * window - disk spent instead of data lost, which is the right way round. */
function archived(f: { day: string; venue: string; symbol: string; stray: boolean }): boolean {
  return f.stray || existsSync(tapeDayPath(f.venue, symbolFromPath(f.symbol), f.day));
}

/**
 * Delete journal days older than the retention window, and then - if a byte budget is set - the
 * oldest days still standing until the whole journal fits inside it.
 *
 * THE DAY COUNT ALONE IS NOT A LIMIT, and that only became visible when the tapes multiplied.
 * Thirty days is a promise about how far a seconds chart can look back; it says nothing about
 * disk, because the bytes are the day count times however many datasets happen to be recorded.
 * Two tapes at thirty days is a few gigabytes. The fifteen running on 2026-08-25 write about
 * 1.9 GB a day between them, which is 57 GB at thirty days on a disk with 65 free - already a
 * full disk in a month, before a single Hyperliquid market was added to it.
 *
 * A full disk is not a degraded chart. It is a journal that cannot be appended to, a fold that
 * cannot write a day file, and a service that fails in whichever of those two ways happens first.
 * So the budget is the real limit and the day count is the ceiling under it: when both are set,
 * whichever bites first wins, and what gets dropped is always the OLDEST day across every dataset
 * rather than a whole instrument. A seconds chart then reaches back as far as the disk allows and
 * says so, which is a better failure than a site that stops answering at four in the morning.
 *
 * Off by default (0), because a byte budget that is wrong in the small direction silently shortens
 * history, and the right number is a property of the machine rather than of this file.
 */
export async function sweepJournal(): Promise<void> {
  const cutoff = utcDay(Date.now() - RETENTION_DAYS * 86_400_000);
  const files = await journalFiles();
  const kept: typeof files = [];
  for (const f of files) {
    /* `archived` gates every deletion: a day whose tape archive has not landed yet is KEPT,
       however old it is - see the note on the function. */
    if (f.day < cutoff && archived(f)) {
      try {
        await unlink(f.path);
      } catch {
        /* a locked or vanished file is tomorrow's sweep's problem */
      }
    } else {
      kept.push(f);
    }
  }

  if (!MAX_BYTES) return;
  let total = kept.reduce((n, f) => n + f.bytes, 0);
  if (total <= MAX_BYTES) return;
  /* Oldest first, and TODAY is never a candidate: it is being appended to right now and the fold
     reads it every fifteen minutes. */
  const today = utcDay(Date.now());
  const candidates = kept.filter((f) => f.day < today && archived(f)).sort((a, b) => (a.day < b.day ? -1 : 1));
  let dropped = 0;
  for (const f of candidates) {
    if (total <= MAX_BYTES) break;
    try {
      await unlink(f.path);
      total -= f.bytes;
      dropped++;
    } catch {
      /* leave it for the next sweep rather than spinning on it */
    }
  }
  if (dropped) {
    console.warn(`[journal] over budget: dropped ${dropped} of the oldest day files, `
      + `now ${(total / 1e9).toFixed(1)}GB of ${(MAX_BYTES / 1e9).toFixed(1)}GB`);
  }
}
