/* The always-on recorder: what the APEP box used to be, running inside this server.
 *
 * The live layer only connects a symbol's WebSocket when a browser asks for it, which is right
 * for fan-out and wrong for the archive: a night with no viewers was a night of tape lost, and
 * the day only healed when the exchange published its archive - or never, for the venues that
 * publish none. Recording cannot depend on an audience.
 *
 * So: every symbol that has local datasets gets its socket opened at boot and kept open, every
 * print is journalled to disk (tapeJournal.ts, wired inside the live layer), and every fifteen
 * minutes the journal is folded into the warehouse day files through the same import path a
 * hand-exported CSV takes. Restart-proof, viewer-independent, and the official archive still
 * overwrites all of it when it lands.
 */
import { statSync, readdirSync, existsSync } from 'node:fs';
import { getHeapStatistics } from 'node:v8';
import { join } from 'node:path';
import { startRecording as startBybit } from './bybitLive.js';
import { tapeFeedFor, TAPE_FEED_VENUES } from './feeds.js';
import { flushJournal, sweepJournal, journalDir, setJournalRecording } from './tapeJournal.js';
import { recordDepth, setDepthRecording, sweepDepthJournal } from './depthJournal.js';
import { parseTapeCsv, parseTapeCsvChunked, importTrades, journalOffsetFor, tailWindow } from '../ingest/importTape.js';
import { startIntegrity } from './integrity.js';
import { acquireRecorderLock, releaseRecorderLock, recorderLockStatus } from './recorderLock.js';
import { hyperliquidSeeds, ensureGrid } from './recordScope.js';
import { symbolFromPath } from '../util/symbolPath.js';

const IMPORT_EVERY_MS = 15 * 60_000;
/* How often a process that is not the recorder asks again. Comfortably shorter than the lock's
   ninety-second staleness window, so the gap between one recorder dying and the next taking over
   is bounded by the window rather than by this. */
const CLAIM_RETRY_MS = 30_000;
/* Every venue with a live socket, and the call that opens one. Bybit was the only entry for a
   long time, and the cost of that was a Binance chart that stopped at whatever the daily archive
   had last published while the tool beside it was live. */
const FEEDS: Array<{ venue: string; start: (symbol: string) => void }> = [
  { venue: 'bybit', start: startBybit },
  ...TAPE_FEED_VENUES.map((venue) => ({
    venue,
    start: (symbol: string) => tapeFeedFor(venue)!.startRecording(symbol),
  })),
];

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Symbols worth recording on one venue: the ones this install actually stores bars for. */
function recordedSymbols(venue: string): string[] {
  const dir = join('data', 'bars', venue);
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir).filter((s) => existsSync(join(dir, s))).map(symbolFromPath);
  } catch {
    return [];
  }
}

/** Every venue+symbol pair this install records, flattened. */
function recordedPairs(): Array<{ venue: string; symbol: string; start: (s: string) => void }> {
  const out: Array<{ venue: string; symbol: string; start: (s: string) => void }> = [];
  for (const feed of FEEDS) {
    for (const symbol of recordedSymbols(feed.venue)) out.push({ venue: feed.venue, symbol, start: feed.start });
  }
  return out;
}

/* WILL THIS FOLD FIT IN THE HEAP THAT IS LEFT?
 *
 * Folding a journal costs about five and a half times the file in heap - measured on the box:
 * 56MB in, 307MB peak, and that is AFTER the parse was streamed. The journals grow all day, and
 * they grow fast: 586MB across fifteen datasets by half past six in the morning, climbing about
 * ninety a hour. An evening file is several hundred megabytes, and several hundred times five and
 * a half does not fit in any ceiling this box can be given.
 *
 * What happens then is not a slow chart. It is FATAL ERROR: JavaScript heap out of memory, systemd
 * restarting into the same fold, and the site answering 502 until somebody wakes up - which is
 * exactly what happened at 05:47 on 2026-08-24.
 *
 * So the fold asks first, and declines rather than dies. A fold skipped costs bars that lag until
 * the next cycle or until the archive lands; nothing is lost, because the journal is still on disk
 * and is still the record. It is loud about it, because a dataset quietly falling behind is its own
 * kind of failure and somebody has to know it is happening.
 *
 * IT IS A BACKSTOP NOW RATHER THAN THE PLAN. Folding only the tail (see tailWindow) means an
 * ordinary fold reads an hour of journal instead of a day, so this should never fire again. It
 * stays because the day it does fire is the day something else went wrong - a tail window that
 * cannot be worked out, a journal out of order, a grid with nothing on disk - and every one of
 * those falls back to folding the whole file. That is the path that used to kill the process. */
const HEAP_PER_BYTE = 5.5;
/* Room the SERVER needs while a fold is running - its own steady heap plus what serving requests
   costs on top. Measured at 30-80MB idle; this is generous on purpose, because being wrong in this
   direction only lags a fold and being wrong the other way kills the process.

   It is measured against the CEILING rather than against free heap on the day. Free heap is the
   wrong number: it is whatever the previous file left behind before V8 got round to collecting it,
   so it reads pessimistically exactly when several folds run back to back, and a guard that says
   no because the last fold has not been swept up yet would stall a dataset for no reason. Ceiling
   minus floor is the question actually being asked - can a fold this size EVER fit here. */
const HEAP_FLOOR = 150 * 1048576;
const declined = new Set<string>();

function foldFits(file: string, venue: string, symbol: string, day: string, fromOffset = 0): boolean {
  let size = 0;
  try {
    size = Math.max(0, statSync(file).size - fromOffset);
  } catch {
    return true;                    // unknown size: behave exactly as before
  }
  const heap = getHeapStatistics();
  const free = heap.heap_size_limit - HEAP_FLOOR;
  const need = size * HEAP_PER_BYTE;
  const key = `${venue}:${symbol}:${day}`;
  if (need <= free) {
    if (declined.delete(key)) {
      console.log(`[recorder] ${key}: folding again, there is room now`);
    }
    return true;
  }
  /* Said once per file until it fits again: this runs every fifteen minutes and a line every time
     would bury the log it is trying to be found in. */
  if (!declined.has(key)) {
    declined.add(key);
    console.warn(`[recorder] ${key}: FOLD DECLINED - ${Math.round(size / 1048576)}MB of journal `
      + `needs about ${Math.round(need / 1048576)}MB of heap and this process can spare `
      + `${Math.round(free / 1048576)}MB. Its bars lag until the archive lands. Folding it would `
      + 'take the whole site down instead. This is the tail-fold problem: see the note above '
      + 'foldFits.');
  }
  return false;
}

/** Fold the journal's recent days into the warehouse. Boot + every 15 minutes.
 *
 * IT YIELDS BETWEEN DATASETS, AND AGAIN INSIDE EACH ONE, and that is the difference between one
 * long outage and a pause nobody can feel. A yield between files does not make the work cheaper,
 * it makes the worst wait one file long - and one file was still long. Measured on the box, this
 * fold costs about seven seconds of CPU across the fifteen datasets, and it landed as fifteen
 * separate holds of 400ms to 1.7s: at boot, and then again every fifteen minutes for as long as
 * the process is up. On a one-core box that is the whole of the "slow for a while after a restart"
 * complaint, and the every-quarter-hour half of it never got reported because nobody connects a
 * chart that hitched at 11:15 with a deploy at 09:00.
 *
 * The parse is ninety per cent of it - 1078ms of the 1184ms the worst dataset spends here - so
 * parseTapeCsvChunked hands the loop back every twenty thousand lines and the same work arrives as
 * sixty-millisecond slices. The total CPU is unchanged. What changes is that a request landing in
 * the middle of a fold waits for a slice instead of for a file.
 *
 * The between-files yield stays and still earns its place: a dataset with nothing on disk yet, or
 * a journal the seek cannot trust, falls back to folding the whole file. */
export async function runJournalImport(): Promise<void> {
  await flushJournal();
  const now = Date.now();
  const recent = new Set([utcDay(now), utcDay(now - 86_400_000)]); // today + the midnight straddle
  const breathe = (): Promise<void> => new Promise((r) => { setImmediate(r); });
  for (const { venue, symbol } of recordedPairs()) {
    await breathe();
    const dir = journalDir(venue, symbol);
    if (!existsSync(dir)) continue;
    let files: string[] = [];
    try {
      files = readdirSync(dir);
    } catch {
      continue;
    }
    for (const f of files) {
      const day = f.replace(/\.csv$/, '');
      if (!recent.has(day)) continue;
      /* Per FILE, not just per symbol: today and yesterday are both folded, and yesterday's is a
         complete day - the largest single piece of work in here. */
      await breathe();
      const file = join(dir, f);
      const from = tailWindow(venue, symbol, day);
      const offset = from === undefined ? 0 : journalOffsetFor(file, from);
      /* The guard measures what will actually be READ, not the file: a tail fold of a 200MB
         journal costs what its last hour costs, which is the point of it. */
      if (!foldFits(file, venue, symbol, day, offset)) continue;
      const byDay = await parseTapeCsvChunked(file, venue, symbol, offset, breathe);
      /* Not chunked, and measured rather than assumed: accumulate, merge and write come to about
         a hundred milliseconds for the largest dataset here, against a second for the parse. */
      const results = importTrades(venue, symbol, byDay, from);
      const written = results.filter((r) => !r.skipped);
      if (written.length) {
        const total = written.reduce((s, r) => s + r.bars, 0);
        console.log(`[recorder] ${venue} ${symbol} ${day}: journal -> ${written.length} grid(s), ${total} bars`);
      }
    }
  }
  await sweepJournal();
  await sweepDepthJournal();
}

/* On-demand fold, synchronous, for the request path: a viewer asking for TODAY must not see the
 * lag between two scheduled imports - that lag is exactly the "gap ten minutes back" a 1-minute
 * chart shows when the last fold ran at :00 and it is :12 now. The in-memory append buffer (a
 * second or two of tape) is deliberately not flushed here - the live room already carries the
 * forming edge.
 *
 * "A few megabytes of sync IO at worst" was true when that was written and is not true now. This
 * is the same fold as the scheduled one, on the same file, at the same cost: by half past nine in
 * the morning today's binance-um ETHUSDT journal was 89MB, which is about 490MB of heap and eight
 * seconds of blocked event loop. On the REQUEST path. Debounced to once per ten seconds per
 * symbol, which bounds how often but not how much.
 *
 * So it takes the same guard as the scheduled fold, and for a sharper reason: the scheduled one
 * dying is a restart nobody asked for, while this one dying is a viewer opening a chart and taking
 * the site down with them. It declines the same way, and the live room still carries the edge. */
const lastFold = new Map<string, number>();
const FOLD_DEBOUNCE_MS = 10_000;

export function foldTodaySync(venue: string, symbol: string): void {
  const key = `${venue}:${symbol}`;
  const now = Date.now();
  if (now - (lastFold.get(key) ?? 0) < FOLD_DEBOUNCE_MS) return;
  lastFold.set(key, now);
  const day = utcDay(now);
  const file = join(journalDir(venue, symbol), `${day}.csv`);
  if (!existsSync(file)) return;
  const from = tailWindow(venue, symbol, day);
  const offset = from === undefined ? 0 : journalOffsetFor(file, from);
  if (!foldFits(file, venue, symbol, day, offset)) return;
  importTrades(venue, symbol, parseTapeCsv(file, venue, symbol, offset), from);
}

/* DECLARED DATASETS, for the venues that publish nothing to download.
 *
 * recordedPairs() reads what is on disk, and what is on disk arrives because an archive was
 * downloaded into it. Hyperliquid has no archive, so the folder it would be adopted from never
 * appears - and until it does, the one venue whose HIP-3 books put equities and metals on a
 * public tape records nothing at all.
 *
 * So the venue is asked what is worth recording (live/recordScope.ts) and the empty grid is
 * created ahead of the tape. From there it is an ordinary dataset: the same socket loop, the same
 * journal, the same fifteen-minute fold, adopted by the same sweep that picks up a backfill.
 *
 * Deliberately not awaited by the caller. The four archive venues must start recording on time
 * whatever Hyperliquid's API is doing, and adopt() runs every fifteen minutes anyway - so a slow
 * answer here costs a few minutes of one venue's tape rather than the boot of all five. */
function seedDeclaredDatasets(): void {
  if (process.env.HL_TAPE === '0') return;
  void hyperliquidSeeds().then((seeds) => {
    const made = seeds.filter(ensureGrid);
    if (made.length) {
      console.log(`[recorder] declared ${made.length} hyperliquid datasets: `
        + made.map((s) => `${s.symbol}@${s.tick}`).join(', '));
    }
  }).catch((e) => console.warn(`[recorder] hyperliquid seeding failed: ${(e as Error).message}`));
}

/** Start recording every stored symbol and keep the warehouse topped up. */
export function startRecorder(port: number | null = null): void {
  seedDeclaredDatasets();
  const pairs = recordedPairs();
  if (!pairs.length) {
    console.log('[recorder] no local datasets - nothing to record');
    return;
  }

  /* Sockets open either way. A viewer on a non-recording instance still gets a live chart; the
     only thing the lock decides is whether what those sockets hear reaches the disk. */
  for (const p of pairs) p.start(p.symbol);
  process.once('exit', releaseRecorderLock);
  /* FLUSH BEFORE THE EXIT, not just the lock release. The journal buffers two seconds of prints
     in memory (FLUSH_MS) and the old handlers exited straight away - so every deploy's SIGTERM
     silently dropped whatever sat in the buffer, up to two seconds of tape, and the reseed after
     restart could only cover prints the venue still serves. The flush is awaited, then the exit. */
  const stop = (sig: string) => {
    void flushJournal()
      .catch(() => { /* a failing flush must still let the process stop */ })
      .then(() => { releaseRecorderLock(); process.exit(0); });
    /* A second signal means "now": the flush had its chance. */
    const again = () => { releaseRecorderLock(); process.exit(0); };
    process.once(sig, again);
    setTimeout(again, 5_000).unref?.();
  };
  process.once('SIGINT', () => stop('SIGINT'));
  process.once('SIGTERM', () => stop('SIGTERM'));

  /* Silent until this process has EARNED the right to write. The default is on, for the CLIs that
     drive this module directly, so a server has to say otherwise before its sockets connect. */
  setJournalRecording(false);

  let claimed = false;
  let running = false;
  /* Everything that belongs to the RECORDER rather than to the server. Idempotent, because the
     lock can be won late - and lost, and won again. */
  const becomeRecorder = () => {
    setJournalRecording(true);
    if (running) return;
    running = true;
    console.log(`[recorder] recording ${pairs.map((p) => `${p.venue}:${p.symbol}`).join(', ')}`);
    /* The hourly truth check rides the recorder: same symbols, same lifetime. It compares the
       journal against the venue's own kline, and that comparison is written for Bybit, so it is
       still handed only Bybit's symbols. A Binance equivalent is the obvious next piece. */
    startIntegrity(() => recordedSymbols('bybit'));
    /* THE ORDER BOOK GOES TO DISK TOO, and it is deliberately a short list.
     *
     * The tape is recorded for every dataset on the box because a trade is a few bytes and the
     * archive eventually covers it anyway. Depth is neither: no venue publishes an archive of
     * resting orders, so what is not written here never existed, and a symbol-day costs about
     * twenty megabytes. Recording all fifteen datasets would be three hundred a day for books
     * nobody has ever opened the heatmap on. So it is an explicit list, defaulting to the
     * instrument this chart opens on. DEPTH_SYMBOLS widens it. */
    setDepthRecording(true);
    const depthWanted = (process.env.DEPTH_SYMBOLS ?? 'BTCUSD').split(',').map((s) => s.trim()).filter(Boolean);
    const bybitHave = new Set(recordedSymbols('bybit'));
    const depthOn = depthWanted.filter((s) => bybitHave.has(s));
    for (const s of depthOn) recordDepth('bybit', s);
    if (depthOn.length) console.log(`[depth] recording book for ${depthOn.join(', ')}`);
    /* NEW DATASETS ARRIVE WHILE THIS IS RUNNING. A backfill - the CLI, or the picker's fetch-on-
       demand when somebody opens an instrument nobody held - creates a folder under data/bars,
       and until this re-scanned, that instrument was recorded only from the next restart. Which
       is to say: the day you first open a symbol is the day its tape does not get recorded.
       Sockets are joined, never re-opened, so starting one that is already running is free. */
    const seen = new Set(pairs.map((p) => `${p.venue}:${p.symbol}`));
    const adopt = () => {
      for (const p of recordedPairs()) {
        const key = `${p.venue}:${p.symbol}`;
        if (seen.has(key)) continue;
        seen.add(key);
        console.log(`[recorder] adopting ${key}`);
        p.start(p.symbol);
      }
    };
    const run = () => {
      adopt();
      runJournalImport().catch((e) => console.warn(`[recorder] import failed: ${(e as Error).message}`));
    };
    /* First import shortly after boot - the REST seed needs a moment to land in the journal - then
       on the quarter-hour cadence the APEP sync used to run at. */
    setTimeout(run, 20_000).unref?.();
    setInterval(run, IMPORT_EVERY_MS).unref?.();
  };

  /* ONE writer, whatever else is running on this machine. A second instance - another port, a dev
     server someone left up - would otherwise open its own socket and append its own copy of every
     print, and two copies of a trade are indistinguishable from one trade that happened twice. */
  const onLost = () => {
    setJournalRecording(false);
    /* The book journal follows the same switch. Two processes appending to one depth file
       interleave whole snapshots, and a reader that meets a second header mid-file skips
       everything before it - so the loser of the lock stops writing, exactly as it does for the
       tape. */
    setDepthRecording(false);
    console.warn('[recorder] lock lost - this process has STOPPED writing to the journal');
  };

  /* AND KEEP TRYING. The first version of this asked once, at boot, which traded one failure for
     another: the holder was stopped at 13:57 and nothing recorded for the next six minutes,
     because the only other process on the machine had decided at ITS boot that somebody else had
     the job. A recording that stops when a different process exits is not a recording.

     So the claim is re-attempted on a timer for as long as it is not held. The holder's lock goes
     stale ninety seconds after its last heartbeat, and the next tick picks it up - one writer at
     any moment, and a writer at every moment there is a process able to be one. */
  const tryClaim = () => {
    if (recorderLockStatus().held) return;
    const lock = acquireRecorderLock(port, onLost);
    if (lock.held) becomeRecorder();
    else if (!claimed) {
      claimed = true;
      console.warn(
        `[recorder] NOT recording: ${lock.reason}. This process serves charts only; the journal, ` +
          'the fold and the integrity check belong to the lock holder - it will take them over if ' +
          'that process goes away.',
      );
    }
  };
  tryClaim();
  setInterval(tryClaim, CLAIM_RETRY_MS).unref?.();
}
