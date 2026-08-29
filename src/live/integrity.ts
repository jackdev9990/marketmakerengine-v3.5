/* The integrity tripwire: our last completed hour against the venue's own kline.
 *
 * The journal-inflation bug lived for a day and was only found by hand-comparing an hour of our
 * volume to Bybit's kline - the number was 4x and nothing in the system knew. Silent data
 * corruption in a market-data product is the worst kind of broken, so the comparison that
 * caught it now runs on a clock: once per cycle, for every symbol the recorder covers, sum the
 * last COMPLETED hour straight from the journal (the same lines every bar is built from) and
 * ask the venue what it saw. The pair is published on the status endpoint and a drift beyond
 * five per cent is logged where an operator will actually meet it.
 *
 * The journal is summed directly rather than through the warehouse, so this checks the RECORD -
 * a fold bug on top of a clean record is caught by the archive comparison the next day, but a
 * corrupt record poisons everything downstream and has to be caught the hour it happens.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { journalDir } from './tapeJournal.js';
import { csvLines, journalOffsetFor } from '../ingest/importTape.js';

export interface IntegrityCheck {
  symbol: string;
  hourStart: number;   // epoch ms of the hour compared
  ours: number;        // journal volume for that hour, venue units
  venue: number;       // the venue kline's volume
  ratio: number;       // ours / venue; 1.0 is truth
  at: number;          // when the check ran
}

const results = new Map<string, IntegrityCheck>();
const CHECK_EVERY_MS = 15 * 60_000;
let timer: NodeJS.Timeout | null = null;

/* ONE HOUR OUT OF THE MIDDLE OF THE FILE, rather than the file.
 *
 * This used to be readFileSync(file, 'utf8').split on the whole day journal - up to 108MB, and 2.8
 * million substrings of it, to add up SIXTY MINUTES of volume. Per symbol, seven of them, every
 * fifteen minutes and again at boot. A cpu profile of a boot put checkSymbol at 28.8% of the
 * window the last stalls were in, 1531ms of it inside readFileUtf8, and those stalls were the
 * 1121ms and 1476ms holds a viewer felt on a restart.
 *
 * The journal is sorted by time and there is already a binary search over it, so both ends of the
 * hour can be found by seeking: read from where the hour starts to where the next one does, which
 * is a few megabytes instead of all of them, and does not grow as the day does.
 *
 * The far offset is only used when the seek actually moved forward. journalOffsetFor answers 0
 * when it cannot trust the file's order, and reading that as "the hour ends at byte zero" would
 * return nothing at all and quietly switch the integrity check off - so a 0 there falls back to
 * reading to the end, which is what this did before. */
export function journalHourVolume(symbol: string, hourStart: number): number | null {
  const day = new Date(hourStart).toISOString().slice(0, 10);
  const file = join(journalDir('bybit', symbol), `${day}.csv`);
  if (!existsSync(file)) return null;
  const end = hourStart + 3_600_000;
  const from = journalOffsetFor(file, hourStart);
  const stop = journalOffsetFor(file, end);
  const to = stop > from ? stop : Infinity;
  let sum = 0;
  let any = false;
  for (const line of csvLines(file, from, to)) {
    if (!line) continue;
    const c1 = line.indexOf(',');
    const ts = Number(line.slice(0, c1));
    if (!(ts >= hourStart && ts < end)) continue;
    const c2 = line.indexOf(',', c1 + 1);
    const c3 = line.indexOf(',', c2 + 1);
    const qty = Number(line.slice(c2 + 1, c3));
    if (Number.isFinite(qty)) { sum += qty; any = true; }
  }
  return any ? sum : null;
}

async function venueHourVolume(symbol: string, hourStart: number): Promise<number | null> {
  const category = symbol.endsWith('USDT') ? 'linear' : 'inverse';
  const url = `https://api.bybit.com/v5/market/kline?category=${category}&symbol=${symbol}`
    + `&interval=60&start=${hourStart}&end=${hourStart + 3_599_999}&limit=2`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: { list?: string[][] } };
    const row = (j.result?.list ?? []).find((r) => Number(r[0]) === hourStart);
    return row ? Number(row[5]) : null;
  } catch {
    return null;
  }
}

async function checkSymbol(symbol: string, now: number): Promise<void> {
  const hourStart = Math.floor(now / 3_600_000) * 3_600_000 - 3_600_000;
  const ours = journalHourVolume(symbol, hourStart);
  if (ours === null) return; // recording had not reached that hour; nothing to compare
  const venue = await venueHourVolume(symbol, hourStart);
  if (venue === null || venue <= 0) return;
  const ratio = ours / venue;
  results.set(symbol, { symbol, hourStart, ours, venue, ratio, at: now });
  if (Math.abs(ratio - 1) > 0.05) {
    const day = new Date(hourStart).toISOString().slice(0, 10);
    console.warn(`[integrity] ${symbol} ${new Date(hourStart).toISOString().slice(11, 16)} `
      + `journal=${Math.round(ours)} venue=${Math.round(venue)} ratio=${ratio.toFixed(3)} - `
      + 'the record disagrees with the venue');
    /* Say what to DO about it. This warning fired for hours on 2026-08-23 while a second server
       process doubled the journal, and being right in a log file changed nothing - a tripwire
       that names neither the cause nor the fix is a tripwire nobody acts on. */
    if (ratio > 1.05) {
      console.warn(`[integrity] ${symbol}: MORE than the venue means the journal was written twice. `
        + 'Check for a second server process (the recorder lock is on /api/live/status), then: '
        + `npm run repair:journal -- ${symbol} ${day} --apply`);
    } else {
      console.warn(`[integrity] ${symbol}: LESS than the venue means the recorder missed tape. `
        + "The venue's daily archive overwrites that day within about 24 hours and the catch-up "
        + 'job takes it; nothing to do unless it persists.');
    }
  }
}

/** Start the cycle. Idempotent; never holds the process open. */
export function startIntegrity(symbols: () => string[]): void {
  if (timer) return;
  const run = async () => {
    const now = Date.now();
    for (const s of symbols()) {
      await checkSymbol(s, now).catch(() => { /* one symbol failing is not a cycle failing */ });
    }
  };
  setTimeout(run, 45_000).unref?.(); // first pass after boot has settled and the seed landed
  timer = setInterval(run, CHECK_EVERY_MS);
  timer.unref?.();
}

export const integrityStatus = (): IntegrityCheck[] =>
  [...results.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
