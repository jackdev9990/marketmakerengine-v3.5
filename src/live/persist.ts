/* Write the live tape's CLOSED bars to the warehouse, so a restart does not lose the day.
 *
 * The problem this solves is specific and was costing real data. Exchange archives lag about a
 * day, so today's bars exist only in the live recorder's memory. Restart the server - a deploy, a
 * crash, the memory cap - and everything since midnight is gone until tomorrow's catch-up fetches
 * the authoritative archive. Twice this week a deploy left a visible hole in the current day, and
 * the day heals about twenty-four hours later, which is not much comfort to whoever is looking at
 * it now.
 *
 * WHAT THIS IS NOT. It is not a second source of truth. The nightly catch-up rewrites the day from
 * the exchange archive and that version wins, permanently - these bars are a stand-in that exists
 * only until the real ones are published. It deliberately does not touch the manifest, so the
 * catch-up still treats the day as unfetched and goes and gets it.
 *
 * ONLY CLOSED BARS. The forming bar changes every trade; writing it would mean rewriting the file
 * on every tick, and would persist a bar that is not finished - which is worse than not having it,
 * because a half-formed bar on disk looks exactly like a finished one.
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { writeDayBars, datasetDir, type DatasetKey } from '../store/warehouse.js';
import type { FootprintBar } from '../types.js';

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Bars already on disk for a day, keyed by bar start, so a merge does not duplicate. */
function readDay(key: DatasetKey, date: string): Map<number, FootprintBar> {
  const out = new Map<number, FootprintBar>();
  const path = join(datasetDir(key), `${date}.ndjson`);
  if (!existsSync(path)) return out;
  try {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line) continue;
      const b = JSON.parse(line) as FootprintBar;
      if (Number.isFinite(b.timeStart)) out.set(b.timeStart, b);
    }
  } catch {
    /* A corrupt or half-written file is treated as absent. The catch-up will replace it with the
       archive version anyway, and refusing to write on top of damage would leave the damage. */
  }
  return out;
}

/** Bar starts this process has already persisted, so an unchanged day is never rewritten. */
const seen = new Map<string, Set<number>>();

/**
 * Persist every closed bar that is not already on disk.
 *
 * @param key   which grid these bars belong to
 * @param bars  everything the accumulator holds, INCLUDING the forming bar, which is dropped here
 */
export function persistClosed(key: DatasetKey, bars: FootprintBar[]): number {
  if (bars.length < 2) return 0;                 // nothing has closed yet

  /* ONLY TOP UP A DATASET THAT ALREADY EXISTS. Never create one.
   *
   * A live room is opened at whatever tick and timeframe the client asks for, so writing
   * unconditionally invented grids: switching the tick control to 2 produced a t2_1m holding three
   * days and a t2_5m holding one, built entirely from however long the feed had been running. The
   * reader then found them, picked one, and drew a chart with one day of bars and blank space
   * where six months should have been. That is the "gap in the chart" - not missing data, a
   * fabricated dataset being chosen over a real one.
   *
   * A dataset earns its existence by being backfilled from the exchange archive. This tops up
   * today's edge on grids that have a history; it does not manufacture history. */
  const dir = datasetDir(key);
  if (!existsSync(dir)) return 0;

  const closed = bars.slice(0, -1);              // the last one is still forming

  const id = `${key.venue}:${key.symbol}:${key.tickSize}:${key.tfMs}`;
  let mine = seen.get(id);
  if (!mine) {
    mine = new Set();
    seen.set(id, mine);
  }

  /* Group by UTC day first: a window can straddle midnight, and each day is its own file. */
  const byDay = new Map<string, FootprintBar[]>();
  for (const b of closed) {
    if (mine.has(b.timeStart)) continue;
    const d = utcDay(b.timeStart);
    const list = byDay.get(d);
    if (list) list.push(b);
    else byDay.set(d, [b]);
  }
  if (!byDay.size) return 0;

  let written = 0;
  for (const [date, fresh] of byDay) {
    const held = readDay(key, date);
    let changed = false;
    for (const b of fresh) {
      const prev = held.get(b.timeStart);
      /* Only write a bar that is new or has MORE in it. A live bar rebuilt from a short seed can
         be thinner than the one already on disk - overwriting a fuller bar with a thinner one
         would be losing data to save it. */
      if (!prev || (b.trades ?? 0) >= (prev.trades ?? 0)) {
        held.set(b.timeStart, b);
        changed = true;
      }
      mine!.add(b.timeStart);
    }
    if (!changed) continue;
    const ordered = [...held.values()].sort((a, b) => a.timeStart - b.timeStart);
    writeDayBars(key, date, ordered);
    written += fresh.length;
  }
  return written;
}

/** Forget what has been written. For tests, and for a room being torn down. */
export function resetPersisted(): void {
  seen.clear();
}
