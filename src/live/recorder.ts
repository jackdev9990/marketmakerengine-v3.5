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
import { flushJournal, sweepJournal, journalDir } from './tapeJournal.js';
import { parseTapeCsv, importTrades } from '../ingest/importTape.js';

const IMPORT_EVERY_MS = 15 * 60_000;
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

/** Start recording every stored symbol and keep the warehouse topped up. */
export function startRecorder(): void {
  const symbols = recordedSymbols();
  if (!symbols.length) {
    console.log('[recorder] no local datasets - nothing to record');
    return;
  }
  for (const s of symbols) startRecording(s);
  console.log(`[recorder] recording ${symbols.join(', ')}`);

  const run = () => {
    runJournalImport().catch((e) => console.warn(`[recorder] import failed: ${(e as Error).message}`));
  };
  /* First import shortly after boot - the REST seed needs a moment to land in the journal - then
     on the quarter-hour cadence the APEP sync used to run at. */
  setTimeout(run, 20_000).unref?.();
  setInterval(run, IMPORT_EVERY_MS).unref?.();
}
