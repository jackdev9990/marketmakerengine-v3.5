/* Fold raw-trade recordings into the warehouse as PARTIAL day files.
 *
 * One import path for every recording source - the tape journal the server writes itself, and any
 * CSV handed to the CLI. The rules that keep it honest, shared by both:
 *
 *  - An imported day is written as a FILE but never recorded in the MANIFEST. The server serves
 *    whatever files exist; the catch-up job re-fetches any day the manifest lacks, so the official
 *    archive overwrites the recording the moment the venue publishes it.
 *  - A day the manifest already marks done is never touched. The archive is complete by
 *    construction; a recording is complete only while nothing crashed.
 *  - MERGE, never blind overwrite. The recording on disk and the bars being built can each hold
 *    windows the other missed (a journal survives restarts; persistClosed wrote whatever a live
 *    room held). Per bar, the fuller one wins - measured by trade count, because volume only grows
 *    for a fixed window, so more trades is strictly more complete.
 *
 * CSV shape (also the journal's): epoch_ms,side,quantity,price - side 'b…' = buy aggressor.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { loadManifest, writeDayBars, datasetDir, type DatasetKey } from '../store/warehouse.js';
import type { FootprintBar, Trade } from '../types.js';

const tfMsOf = (label: string): number =>
  label.endsWith('h') ? Number(label.slice(0, -1)) * 3_600_000 : Number(label.slice(0, -1)) * 60_000;

/** Every grid a symbol has on disk, so a 15m chart and a 1m chart agree about today. */
export function datasetKeysFor(venue: string, symbol: string): DatasetKey[] {
  const symbolDir = join('data', 'bars', venue, symbol);
  if (!existsSync(symbolDir)) return [];
  return readdirSync(symbolDir)
    .map((d) => /^t([\d.]+)_(\d+[mh])$/.exec(d))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ venue, symbol, tickSize: Number(m[1]), tfMs: tfMsOf(m[2]!) }));
}

/**
 * Parse one recording file into trades grouped by UTC day.
 *
 * DEDUPES ON THE EXEC ID, where the file carries one. The journal is append-only and written by a
 * live socket, so a reconnect, a re-seed or - the case that actually happened - a second server
 * process on another port can put the same print in it twice. Downstream that is not a duplicate
 * line, it is doubled volume in a cluster cell, and it looks exactly like real volume.
 *
 * The id is the only honest test. Four fields describe a print and do not identify it: one taker
 * sweeping several makers at one price emits prints identical in timestamp, side, size and price -
 * 1.70% of Bybit's own BTCUSD tape - so collapsing by line content would delete real fills. An
 * exec id seen twice in one day is the same execution twice, full stop.
 *
 * Lines without an id (files written before the column existed) pass through untouched: a guess
 * about which of them are real is worth less than the duplicate it might catch.
 */
export function parseTapeCsv(path: string, venue: string, symbol: string): Map<string, Trade[]> {
  const byDay = new Map<string, Trade[]>();
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return byDay; // a file that vanished between listing and reading is simply not there
  }
  const seenIds = new Set<string>();
  for (const line of text.split('\n')) {
    if (!line) continue;
    const [tsS, side, qtyS, priceS, idS] = line.split(',');
    const ts = Number(tsS);
    const size = parseFloat(qtyS ?? '');
    const price = parseFloat(priceS ?? '');
    /* A trade has a POSITIVE price and a positive size. "Is it a number" is not the same test,
       and the difference is not theoretical: Binance's futures trade stream carries placeholder
       prints at price 0 and size 0, and one of those in a minute takes that minute's low to zero
       and the price axis with it. The journal is replayed on every fold, so a bad line would keep
       coming back until the archive lands - the guard belongs here as well as at the socket. */
    if (!Number.isFinite(ts) || !(size > 0) || !(price > 0)) continue;
    const id = idS ? idS.trim() : '';
    if (id) {
      if (seenIds.has(id)) continue;
      seenIds.add(id);
    }
    const t: Trade = {
      ts, price, size,
      side: (side ?? '').startsWith('b') ? 'buy' : 'sell',
      venue, symbol,
      ...(id ? { id } : {}),
    };
    const day = new Date(ts).toISOString().slice(0, 10);
    const list = byDay.get(day);
    if (list) list.push(t);
    else byDay.set(day, [t]);
  }
  return byDay;
}

/** What a grid already holds for a day, keyed by bar start. Exported for the gap fill, which
 *  merges into the same file under the same rule: the tape wins where it has anything. */
export function readDayFile(key: DatasetKey, date: string): Map<number, FootprintBar> {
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
    /* a corrupt file is treated as absent; the rebuild below replaces it */
  }
  return out;
}

export interface ImportResult {
  key: DatasetKey;
  date: string;
  bars: number;
  volume: number;
  skipped?: 'archive present';
}

/**
 * Rebuild the given days on every grid the symbol holds, merging with what is already on disk.
 */
export function importTrades(venue: string, symbol: string, byDay: Map<string, Trade[]>): ImportResult[] {
  const results: ImportResult[] = [];
  for (const key of datasetKeysFor(venue, symbol)) {
    const manifest = loadManifest(key);
    for (const [date, trades] of [...byDay.entries()].sort()) {
      if (manifest.days[date]?.status === 'done') {
        results.push({ key, date, bars: 0, volume: 0, skipped: 'archive present' });
        continue;
      }
      // continue the CVD from the newest completed day before this one, so Full-data views join up
      const prior = Object.entries(manifest.days)
        .filter(([d, r]) => d < date && r.status === 'done')
        .sort(([a], [b]) => (a < b ? 1 : -1))[0];
      const acc = new FootprintAccumulator(key.tickSize, key.tfMs);
      for (const t of trades) acc.add(t);
      const { bars } = acc.finish(prior ? prior[1].cvdClose : 0);

      /* The merge: the tape is AUTHORITATIVE for every bar it produced; what is already held
         survives only where the tape has nothing (bars from before the recording began, kept
         alive by room persistence). It used to keep whichever version saw more trades, which
         sounded safe and meant a corrupted day could never heal: room-persisted bars carrying
         seed-overlap duplicates were "fuller" than the deduped journal rebuild, so the fat
         version won every import. Fuller is not truer - the journal is the deduped record,
         and a bar built from it beats any accumulation that merely saw more prints. */
      const held = readDayFile(key, date);
      for (const b of bars) held.set(b.timeStart, b);
      const ordered = [...held.values()].sort((a, b) => a.timeStart - b.timeStart);
      writeDayBars(key, date, ordered);
      results.push({
        key, date,
        bars: ordered.length,
        volume: ordered.reduce((s, b) => s + b.volume, 0),
      });
    }
  }
  return results;
}
