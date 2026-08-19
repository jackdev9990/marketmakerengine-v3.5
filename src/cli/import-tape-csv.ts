/* Import a CSV of raw trades into the warehouse as PARTIAL day files.
 *
 * Why this exists: Bybit publishes each day's archive about a day late, so "today" is a hole until
 * tomorrow. But the APEP box has been recording the same Bybit inverse tape into Postgres around
 * the clock (raw_trades, 4-day retention) - the missing window already exists on machines we own.
 * This takes that export and builds the same day files the archive backfill would.
 *
 * The one rule that keeps it honest: the imported day is written as a FILE but never recorded in
 * the MANIFEST. The server serves whatever files exist, while the catch-up job re-fetches any day
 * the manifest lacks - so the moment the venue publishes the official archive, it overwrites this
 * import. A recorded tape is a good stand-in and a worse source of record: the archive is complete
 * by construction, a live recorder is complete only while nothing crashed.
 *
 * CSV shape (from APEP's raw_trades): epoch_ms,side,quantity,price - side 'b…' = buy aggressor.
 *
 *   npx tsx src/cli/import-tape-csv.ts <csv> <symbol> [venue]
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { FootprintAccumulator } from '../aggregate/accumulator.js';
import { loadManifest, writeDayBars, type DatasetKey } from '../store/warehouse.js';
import type { Trade } from '../types.js';

const [csvPath, symbol = 'BTCUSD', venue = 'bybit'] = process.argv.slice(2);
if (!csvPath) {
  console.error('usage: import-tape-csv <csv> <symbol> [venue]');
  process.exit(1);
}

const tfMsOf = (label: string): number =>
  label.endsWith('h') ? Number(label.slice(0, -1)) * 3_600_000 : Number(label.slice(0, -1)) * 60_000;

/* Every grid this symbol already has on disk gets the same import, so a 15m chart and a 1m chart
 * agree with each other about today. */
const symbolDir = join('data', 'bars', venue, symbol);
if (!existsSync(symbolDir)) {
  console.error(`no datasets on disk under ${symbolDir}`);
  process.exit(1);
}
const keys: DatasetKey[] = readdirSync(symbolDir)
  .map((d) => /^t([\d.]+)_(\d+[mh])$/.exec(d))
  .filter((m): m is RegExpExecArray => !!m)
  .map((m) => ({ venue, symbol, tickSize: Number(m[1]), tfMs: tfMsOf(m[2]!) }));

/* Parse once, group by UTC day. */
const byDay = new Map<string, Trade[]>();
let rows = 0;
for (const line of readFileSync(csvPath, 'utf8').split('\n')) {
  if (!line) continue;
  const [tsS, side, qtyS, priceS] = line.split(',');
  const ts = Number(tsS);
  const size = parseFloat(qtyS ?? '');
  const price = parseFloat(priceS ?? '');
  if (!Number.isFinite(ts) || !Number.isFinite(size) || !Number.isFinite(price)) continue;
  rows++;
  const t: Trade = {
    ts, price, size,
    side: (side ?? '').startsWith('b') ? 'buy' : 'sell',
    venue, symbol,
  };
  const day = new Date(ts).toISOString().slice(0, 10);
  const list = byDay.get(day);
  if (list) list.push(t);
  else byDay.set(day, [t]);
}
console.log(`${csvPath}: ${rows.toLocaleString()} trades across ${byDay.size} day(s)`);

for (const key of keys) {
  const manifest = loadManifest(key);
  for (const [date, trades] of [...byDay.entries()].sort()) {
    if (manifest.days[date]?.status === 'done') {
      // the official archive already covers this day; a recording never overrides it
      console.log(`  t${key.tickSize}_${key.tfMs / 60_000}m ${date}: archive present, skipped`);
      continue;
    }
    // continue the CVD from the newest completed day before this one, so Full-data views join up
    const prior = Object.entries(manifest.days)
      .filter(([d, r]) => d < date && r.status === 'done')
      .sort(([a], [b]) => (a < b ? 1 : -1))[0];
    const acc = new FootprintAccumulator(key.tickSize, key.tfMs);
    for (const t of trades) acc.add(t);
    const { bars } = acc.finish(prior ? prior[1].cvdClose : 0);
    writeDayBars(key, date, bars);
    const vol = bars.reduce((s, b) => s + b.volume, 0);
    console.log(`  t${key.tickSize}_${key.tfMs / 60_000}m ${date}: ${bars.length} bars, vol ${Math.round(vol).toLocaleString()} (partial - manifest untouched)`);
  }
}
