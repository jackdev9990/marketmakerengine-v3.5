/* Import a CSV of raw trades into the warehouse as PARTIAL day files.
 *
 * The parsing, the manifest rules and the merge live in src/ingest/importTape.ts, shared with the
 * server's own tape journal - this is the same import the recorder runs every fifteen minutes,
 * exposed for a file someone exported by hand.
 *
 *   npx tsx src/cli/import-tape-csv.ts <csv> <symbol> [venue]
 */
import { parseTapeCsv, importTrades, datasetKeysFor } from '../ingest/importTape.js';

const [csvPath, symbol = 'BTCUSD', venue = 'bybit'] = process.argv.slice(2);
if (!csvPath) {
  console.error('usage: import-tape-csv <csv> <symbol> [venue]');
  process.exit(1);
}

if (!datasetKeysFor(venue, symbol).length) {
  console.error(`no datasets on disk under data/bars/${venue}/${symbol}`);
  process.exit(1);
}

const byDay = parseTapeCsv(csvPath, venue, symbol);
const rows = [...byDay.values()].reduce((s, l) => s + l.length, 0);
console.log(`${csvPath}: ${rows.toLocaleString()} trades across ${byDay.size} day(s)`);

for (const r of importTrades(venue, symbol, byDay)) {
  const grid = `t${r.key.tickSize}_${r.key.tfMs / 60_000}m`;
  if (r.skipped) console.log(`  ${grid} ${r.date}: archive present, skipped`);
  else console.log(`  ${grid} ${r.date}: ${r.bars} bars, vol ${Math.round(r.volume).toLocaleString()} (partial - manifest untouched)`);
}
