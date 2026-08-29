/* Fold the staged backfill into the liquidation archive the feed actually reads.
 *
 *   node tools/hyperdash-backfill-merge.mjs [--in DIR] [--archive DIR] [--dry]
 *
 * Staging is flat (one file per day, every record naming its own coin); the archive is
 * data/rekt/hyperliquid/<COIN>/<date>.ndjson, which is what /api/flows/history reads. Merging is
 * therefore a fan-out plus a dedupe, and the dedupe is the whole point: the recorder has been
 * writing the same days live, so a row this install already measured must not arrive a second time
 * from the backfill. The key is the one the live path treats as identity - wallet, coin and the
 * fill's own millisecond.
 *
 * --dry says what it would do and writes nothing.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, appendFileSync } from 'node:fs';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const IN = arg('--in', 'data/backfill/flows');
const ARCHIVE = arg('--archive', 'data/rekt/hyperliquid');
const DRY = process.argv.includes('--dry');

if (!existsSync(IN)) { console.error(`nothing staged at ${IN}`); process.exit(1); }

const staged = [];
for (const f of readdirSync(IN)) {
  if (!f.endsWith('.ndjson')) continue;
  for (const line of readFileSync(`${IN}/${f}`, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { staged.push(JSON.parse(line)); } catch { /* a truncated last line of an interrupted run */ }
  }
}
console.log(`${staged.length} staged rows`);

const key = (r) => `${r.address}|${r.coin}|${r.ts}`;
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/* What the archive already holds, per file, so a row is only read once however many staged rows
   land in the same day. */
const existing = new Map();
const load = (path) => {
  if (existing.has(path)) return existing.get(path);
  const set = new Set();
  if (existsSync(path)) {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { set.add(key(JSON.parse(line))); } catch { /* ignore */ }
    }
  }
  existing.set(path, set);
  return set;
};

const byPath = new Map();
let dupes = 0;
for (const r of staged) {
  if (!r || !r.coin || !r.ts || !r.address) continue;
  const path = `${ARCHIVE}/${r.coin}/${dayOf(r.ts)}.ndjson`;
  const have = load(path);
  const k = key(r);
  if (have.has(k)) { dupes++; continue; }
  have.add(k);
  if (!byPath.has(path)) byPath.set(path, []);
  byPath.get(path).push(r);
}

let added = 0;
let skipped = 0;
for (const [path, rows] of [...byPath].sort()) {
  rows.sort((a, b) => a.ts - b.ts);
  if (DRY) { added += rows.length; console.log(`  ${String(rows.length).padStart(5)}  ${path}`); continue; }
  try {
    mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true });
    /* One append per file, so a recorder writing the same day from the other side of the box
       interleaves between files rather than inside one. */
    appendFileSync(path, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    added += rows.length;
    console.log(`  ${String(rows.length).padStart(5)}  ${path}`);
  } catch (e) {
    /* A HIP-3 asset's id carries a colon, which is a legal directory name on the box that serves
       this archive and an illegal one on Windows. Report and carry on rather than abandoning the
       merge two hundred coins in - the run is meant to be repeatable, and a partial merge on a
       developer's machine is not a reason to lose the rest. */
    skipped += rows.length;
    console.log(`  SKIP ${String(rows.length).padStart(4)}  ${path}  (${e.code || e.message})`);
  }
}
console.log(`\n${added} rows ${DRY ? 'would be added' : 'added'}, ${dupes} already present`
  + (skipped ? `, ${skipped} unwritable here` : ''));
/* The archive is read by date and served in time order, but a day's file is appended to as events
   arrive - so a backfill appending older rows to a day the recorder also wrote leaves that file out
   of order. Nothing downstream depends on file order (the server sorts), and rewriting a file the
   recorder may be appending to is the one thing worth avoiding on a live box. */
if (!DRY && added) console.log('note: appended rows are older than the recorder\'s own; the server sorts on read.');
void writeFileSync;
