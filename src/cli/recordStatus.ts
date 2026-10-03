/* `npm run record:status` - what the recorder holds, in one page.
 *
 * Reads the snapshot the archive service publishes (data/frames/_status.json) plus the live
 * journal, and prints per venue+dataset: how deep the frames and the tape reach, how many bytes
 * each holds, any explicit gap markers, Binance's id-continuity finding, the newest journal
 * timestamp, and the disk position the write guard is watching.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fsSymbol } from '../util/symbolPath.js';

const mb = (n: number) => `${(n / 1048576).toFixed(1)}MB`;
const gb = (n: number) => `${(n / 1e9).toFixed(2)}GB`;

interface SymStat {
  venue: string; symbol: string;
  framesDays: number; framesBytes: number;
  tapeDays: number; tapeBytes: number;
  newestFrame: string | null; gaps: number; idMissing: number | null;
}

function journalLastMs(venue: string, symbol: string): number | null {
  /* The cheapest honest answer: the newest day file's mtime is when the recorder last wrote it,
     and the file's own tail carries the newest print - read the last 4KB only. */
  try {
    const dir = join('data', 'journal', venue, fsSymbol(symbol));
    const days = readdirSync(dir).filter((f) => f.endsWith('.csv')).sort();
    if (!days.length) return null;
    const file = join(dir, days[days.length - 1]!);
    const fd = statSync(file);
    const len = Math.min(4096, fd.size);
    const buf = Buffer.alloc(len);
    const fh = openSync(file, 'r');
    try { readSync(fh, buf, 0, len, fd.size - len); } finally { closeSync(fh); }
    const lines = buf.toString('utf8').split('\n').filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      const ts = Number(lines[i]!.slice(0, lines[i]!.indexOf(',')));
      if (Number.isFinite(ts)) return ts;
    }
  } catch { /* nothing readable */ }
  return null;
}

function main(): void {
  let snap: { at: number; disk?: { totalBytes: number; freeBytes: number; freePct: number; stop: boolean }; totals?: Record<string, number>; symbols?: SymStat[] } | null = null;
  try {
    snap = JSON.parse(readFileSync(join('data', 'frames', '_status.json'), 'utf8'));
  } catch {
    console.log('no status snapshot (data/frames/_status.json) - the archive service has not run yet');
  }

  const rows: string[] = [];
  const venues = new Map<string, { n: number; frames: number; tape: number; gaps: number }>();
  for (const s of snap?.symbols ?? []) {
    const last = journalLastMs(s.venue, s.symbol);
    const lastTxt = last ? new Date(last).toISOString().replace('T', ' ').slice(0, 19) : '-';
    rows.push(
      `${s.venue}:${s.symbol.padEnd(14)} frames ${String(s.framesDays).padStart(3)}d ${mb(s.framesBytes).padStart(9)}`
      + `  tape ${String(s.tapeDays).padStart(3)}d ${mb(s.tapeBytes).padStart(9)}`
      + `  gaps ${s.gaps}${s.idMissing != null ? `  id-missing ${s.idMissing}` : ''}`
      + `  last ${lastTxt}`,
    );
    const v = venues.get(s.venue) ?? { n: 0, frames: 0, tape: 0, gaps: 0 };
    v.n++; v.frames += s.framesBytes; v.tape += s.tapeBytes; v.gaps += s.gaps;
    venues.set(s.venue, v);
  }
  if (snap) {
    console.log(`snapshot ${new Date(snap.at).toISOString()}  (retention frames ${snap.totals?.framesDays ?? '?'}d / tape ${snap.totals?.tapeDays ?? '?'}d)`);
    if (snap.disk) {
      console.log(`disk: ${gb(snap.disk.freeBytes)} free of ${gb(snap.disk.totalBytes)} (${snap.disk.freePct}%)${snap.disk.stop ? '  ** WRITE GUARD ACTIVE **' : ''}`);
    }
    const t = snap.totals;
    if (t) console.log(`totals: ${t.symbols} datasets, ${t.framesDays ?? 0} frame days (${mb(t.framesBytes ?? 0)}), ${t.tapeDays ?? 0} tape days (${mb(t.tapeBytes ?? 0)}), ${t.gaps ?? 0} gap markers`);
  }
  for (const [venue, v] of venues) {
    console.log(`${venue.padEnd(14)} ${v.n} datasets, frames ${mb(v.frames)}, tape ${mb(v.tape)}, ${v.gaps} gap markers`);
  }
  console.log('');
  console.log(rows.join('\n'));
  if (!existsSync(join('data', 'frames'))) {
    console.log('\n(no data/frames yet - the archive service builds it; see deploy/liquiditycharts-recorder.service)');
  }
}

main();
