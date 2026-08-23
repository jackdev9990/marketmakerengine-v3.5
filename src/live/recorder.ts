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
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { startRecording } from './bybitLive.js';
import { flushJournal, sweepJournal, journalDir, setJournalRecording } from './tapeJournal.js';
import { parseTapeCsv, importTrades } from '../ingest/importTape.js';
import { startIntegrity } from './integrity.js';
import { acquireRecorderLock, releaseRecorderLock, recorderLockStatus } from './recorderLock.js';

const IMPORT_EVERY_MS = 15 * 60_000;
/* How often a process that is not the recorder asks again. Comfortably shorter than the lock's
   ninety-second staleness window, so the gap between one recorder dying and the next taking over
   is bounded by the window rather than by this. */
const CLAIM_RETRY_MS = 30_000;
const VENUE = 'bybit'; // the one venue with a live feed today; extend the list as feeds land

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Symbols worth recording: the ones this install actually stores bars for. */
function recordedSymbols(): string[] {
  const dir = join('data', 'bars', VENUE);
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir).filter((s) => existsSync(join(dir, s)));
  } catch {
    return [];
  }
}

/** Fold the journal's recent days into the warehouse. Boot + every 15 minutes. */
export async function runJournalImport(): Promise<void> {
  await flushJournal();
  const now = Date.now();
  const recent = new Set([utcDay(now), utcDay(now - 86_400_000)]); // today + the midnight straddle
  for (const symbol of recordedSymbols()) {
    const dir = journalDir(VENUE, symbol);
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
      const byDay = parseTapeCsv(join(dir, f), VENUE, symbol);
      const results = importTrades(VENUE, symbol, byDay);
      const written = results.filter((r) => !r.skipped);
      if (written.length) {
        const total = written.reduce((s, r) => s + r.bars, 0);
        console.log(`[recorder] ${symbol} ${day}: journal -> ${written.length} grid(s), ${total} bars`);
      }
    }
  }
  await sweepJournal();
}

/* On-demand fold, synchronous, for the request path: a viewer asking for TODAY must not see the
 * lag between two scheduled imports - that lag is exactly the "gap ten minutes back" a 1-minute
 * chart shows when the last fold ran at :00 and it is :12 now. Reading today's journal for one
 * symbol is a few megabytes of sync IO at worst, debounced so a busy chart pays it at most once
 * per interval. The in-memory append buffer (a second or two of tape) is deliberately not
 * flushed here - the live room already carries the forming edge. */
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
  const byDay = parseTapeCsv(file, venue, symbol);
  importTrades(venue, symbol, byDay);
}

/** Start recording every stored symbol and keep the warehouse topped up. */
export function startRecorder(port: number | null = null): void {
  const symbols = recordedSymbols();
  if (!symbols.length) {
    console.log('[recorder] no local datasets - nothing to record');
    return;
  }

  /* Sockets open either way. A viewer on a non-recording instance still gets a live chart; the
     only thing the lock decides is whether what those sockets hear reaches the disk. */
  for (const s of symbols) startRecording(s);
  process.once('exit', releaseRecorderLock);
  process.once('SIGINT', () => { releaseRecorderLock(); process.exit(0); });
  process.once('SIGTERM', () => { releaseRecorderLock(); process.exit(0); });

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
    console.log(`[recorder] recording ${symbols.join(', ')}`);
    /* The hourly truth check rides the recorder: same symbols, same lifetime. */
    startIntegrity(recordedSymbols);
    const run = () => {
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
