/* ONE RECORDER PER MACHINE. The lock that makes that true.
 *
 * The journal is append-only and every process that boots this server opens its own Bybit socket
 * and writes what it hears. Two processes on one machine - a second `npm run serve` on another
 * port, a leftover dev server nobody killed - therefore write every print TWICE, and the second
 * copy is indistinguishable from a real fill: same millisecond, same size, same price, same side.
 * The cluster cells then read exactly double the venue's figure, which is the worst kind of wrong
 * because it looks like volume.
 *
 * Measured on 2026-08-23: a second instance on port 8099 had been running since 12:26 UTC, and
 * from that minute on every trade in the BTCUSD journal appears twice. The integrity check caught
 * the ratio (1.465 by 12:00) and logged it, which is not the same as stopping it.
 *
 * So the right to journal is a LOCK, not an assumption. It lives in the file system because that
 * is the only thing the two processes share; it carries a heartbeat because a machine that was
 * hard-killed must not be locked out forever; and it is re-verified on every beat because the
 * holder that goes stale and comes back must not resume writing behind whoever took over.
 *
 * A process that does not hold it still SERVES normally - sockets, rooms, charts, folds. It just
 * does not write to the record.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const LOCK_DIR = join('data', 'journal');
const LOCK_FILE = join(LOCK_DIR, '.recorder.lock');

/* Beat every 30s, call it dead after 90s. Three missed beats is a process that is gone or wedged;
   one missed beat is a garbage collection or a busy disk, and stealing the lock over that would
   hand the journal to two writers again - the exact thing this exists to prevent. */
const BEAT_MS = 30_000;
const STALE_MS = 90_000;

export interface LockRecord {
  pid: number;
  port: number | null;
  startedAt: number;
  beatAt: number;
}

export interface RecorderLock {
  held: boolean;
  /** Why not, when not - so the status endpoint can say it rather than the operator guessing. */
  reason: string;
  holder: LockRecord | null;
}

let state: RecorderLock = { held: false, reason: 'not attempted', holder: null };
let beat: NodeJS.Timeout | null = null;
let onLost: (() => void) | null = null;

function readLock(): LockRecord | null {
  try {
    const r = JSON.parse(readFileSync(LOCK_FILE, 'utf8')) as LockRecord;
    return Number.isFinite(r?.pid) ? r : null;
  } catch {
    /* absent, half-written or corrupt - all of which mean "nobody demonstrably holds it" */
    return null;
  }
}

/** Is that pid still a live process on this machine? EPERM means alive and not ours to signal. */
function pidAlive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function writeLock(rec: LockRecord): void {
  mkdirSync(LOCK_DIR, { recursive: true });
  const tmp = `${LOCK_FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(rec));
  renameSync(tmp, LOCK_FILE);
}

/**
 * Try to become the recorder.
 *
 * The write-then-verify is deliberate. Two processes booting in the same second both read an
 * absent or stale lock and both write; rename is atomic, so exactly one of the two records
 * survives, and reading the file back is what tells each of them which one it was. Without the
 * re-read both would believe they hold it and the duplication would be exactly as bad as no lock
 * at all - so the loser here is the whole point of the exercise, not an edge case.
 */
export function acquireRecorderLock(port: number | null, lost?: () => void): RecorderLock {
  onLost = lost ?? null;
  const now = Date.now();
  const current = readLock();

  if (current && current.pid !== process.pid) {
    const fresh = now - current.beatAt < STALE_MS;
    if (fresh && pidAlive(current.pid)) {
      state = {
        held: false,
        reason: `pid ${current.pid}${current.port ? ` on port ${current.port}` : ''} is recording`,
        holder: current,
      };
      return state;
    }
  }

  const mine: LockRecord = { pid: process.pid, port, startedAt: now, beatAt: now };
  try {
    writeLock(mine);
  } catch (e) {
    state = { held: false, reason: `cannot write lock: ${(e as Error).message}`, holder: current };
    return state;
  }

  const settled = readLock();
  if (!settled || settled.pid !== process.pid) {
    state = { held: false, reason: `pid ${settled?.pid ?? '?'} won the same-moment race`, holder: settled };
    return state;
  }

  state = { held: true, reason: 'holder', holder: mine };
  startBeating(port);
  return state;
}

/**
 * Keep the claim alive, and CHECK IT.
 *
 * A holder that was declared stale (a long stop-the-world pause, a laptop suspended with the
 * process still resident) must not carry on writing next to whoever replaced it. So every beat
 * reads the file back, and a holder that finds someone else's pid there gives the record up
 * rather than argue with it.
 */
function startBeating(port: number | null): void {
  if (beat) return;
  beat = setInterval(() => {
    const current = readLock();
    if (current && current.pid !== process.pid) {
      state = { held: false, reason: `lost the lock to pid ${current.pid}`, holder: current };
      stopBeating();
      onLost?.();
      return;
    }
    try {
      writeLock({
        pid: process.pid,
        port,
        startedAt: state.holder?.startedAt ?? Date.now(),
        beatAt: Date.now(),
      });
    } catch {
      /* a failed beat is not a lost lock: the next one may land, and the staleness window is
         three beats wide precisely so a single write error does not hand the journal over */
    }
  }, BEAT_MS);
  beat.unref?.();
}

function stopBeating(): void {
  if (beat) clearInterval(beat);
  beat = null;
}

/** Release on a clean exit, so a restart does not wait out the staleness window. */
export function releaseRecorderLock(): void {
  stopBeating();
  if (!state.held) return;
  state = { held: false, reason: 'released', holder: null };
  try {
    const current = readLock();
    if (current?.pid === process.pid) unlinkSync(LOCK_FILE);
  } catch {
    /* a lock file we cannot remove goes stale in ninety seconds on its own */
  }
}

export const recorderLockStatus = (): RecorderLock => state;

/**
 * IS ANOTHER SERVER ALREADY RUNNING ON THIS MACHINE? Answered by PEEKING at the lock, without
 * claiming it, so it can be asked before the port is won.
 *
 * This exists because the lock's original scope turned out to be too narrow. It was written to
 * stop a second process WRITING to the journal, and the header above says plainly that a process
 * without it "still SERVES normally - sockets, rooms, charts, folds". That was true and it was
 * expensive: the always-on workers - the liquidation watcher, the liquidation-map sweep, the news
 * poller, live open interest - open their upstream connections whether or not anybody is looking.
 *
 * Measured on 2026-08-25: SIX dev servers had accumulated on the development machine over four
 * hours, and between them they held 99 of the 113 open connections to Hyperliquid from that
 * address. Hyperliquid rate limits per IP and caps websockets near a hundred of them, so the
 * owner's own browser was starved - app.hyperliquid.xyz, hyperdash and hypurrscan all hung while
 * every other site on the internet was fine, and the exchange spammed rate-limit errors at him.
 * Nothing was banned and nothing was broken; the machine had simply eaten its own budget.
 *
 * A fresh beat from a live pid that is not us is a rival. Anything else - no file, a stale beat, a
 * dead pid, an unreadable lock - is NOT a rival: a guard that cannot read the disk must fail
 * towards the site working, because the cost of being wrong that way is a stale dev server and the
 * cost of being wrong the other way is production with no live data.
 */
export function rivalRecorder(): LockRecord | null {
  const current = readLock();
  if (!current || current.pid === process.pid) return null;
  const fresh = Date.now() - current.beatAt < STALE_MS;
  return fresh && pidAlive(current.pid) ? current : null;
}

/** For the status endpoint: who holds it, whoever that is. */
export function recorderLockFile(): LockRecord | null {
  return existsSync(LOCK_FILE) ? readLock() : null;
}
