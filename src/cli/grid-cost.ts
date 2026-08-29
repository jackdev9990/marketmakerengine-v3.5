/**
 * Decide the storage layout: materialise a menu of (tf, tick) grids, or keep ONE fine base grid
 * and roll it up at query time?
 *
 * Rollup is exact for footprint - cells are sums, high/low are max/min, open/close come from the
 * first/last sub-bar - PROVIDED the coarse timeframe is an integer multiple of the base and the
 * coarse tick is an integer multiple of the base tick. So the only real question is cost: is one
 * 1m/$1 base cheaper than the 9 grids it can serve?
 *
 * This streams a day ONCE and accumulates every candidate grid in parallel, so the comparison is
 * on identical data with no extra downloads.
 *
 *   npm run grid:cost -- BTCUSD 2026-08-17 2025-11-15
 */
import { bybit } from '../venues/bybit.js';
import { FootprintAccumulator } from '../aggregate/accumulator.js';

const DATES = process.argv.slice(3);
const SYMBOL = process.argv[2] ?? 'BTCUSD';

/** The base grid under test, plus the menu it would have to replace. */
const BASE: [number, number] = [1, 60_000]; // $1 tick, 1m
const MENU: Array<[number, number]> = [];
for (const tick of [5, 10, 25]) {
  for (const tfMin of [5, 15, 60]) MENU.push([tick, tfMin * 60_000]);
}

const BYTES_PER_CELL = 54; // measured from DuckDB in src/cli/measure.ts
const label = ([tick, tf]: [number, number]) => `$${tick}/${tf / 60_000}m`;
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

async function main(): Promise<void> {
  if (!DATES.length) {
    console.error('usage: npm run grid:cost -- SYMBOL DATE [DATE...]');
    process.exit(1);
  }

  for (const date of DATES) {
    const grids = new Map<string, FootprintAccumulator>();
    grids.set(label(BASE), new FootprintAccumulator(BASE[0], BASE[1]));
    for (const m of MENU) grids.set(label(m), new FootprintAccumulator(m[0], m[1]));

    const t0 = Date.now();
    const trades = await bybit.streamDay!(SYMBOL, date, (t) => {
      for (const acc of grids.values()) acc.add(t);
    });
    if (trades === null) {
      console.log(`${date}: not published`);
      continue;
    }

    console.log(
      `\n=== ${date}: ${trades.toLocaleString()} trades, ${((Date.now() - t0) / 1000).toFixed(1)}s ===`,
    );
    console.log('  grid        bars    cells   cells/bar     on disk');

    let menuTotal = 0;
    let baseBytes = 0;
    for (const [name, acc] of grids) {
      const { bars } = acc.finish(0);
      const cells = bars.reduce((s, b) => s + b.cells.length, 0);
      const bytes = cells * BYTES_PER_CELL;
      const isBase = name === label(BASE);
      if (isBase) baseBytes = bytes;
      else menuTotal += bytes;
      console.log(
        `  ${name.padEnd(9)} ${String(bars.length).padStart(6)} ${cells
          .toLocaleString()
          .padStart(9)} ${(cells / (bars.length || 1)).toFixed(1).padStart(10)} ${mb(bytes).padStart(11)}` +
          (isBase ? '   <- base' : ''),
      );
    }

    console.log(
      `\n  base alone:            ${mb(baseBytes)}\n` +
        `  all ${MENU.length} menu grids:      ${mb(menuTotal)}\n` +
        `  base / menu ratio:     ${(baseBytes / menuTotal).toFixed(2)}x`,
    );
    console.log(
      baseBytes < menuTotal
        ? '  => BASE WINS: store one fine grid, roll up at query time.'
        : '  => MENU WINS: the fine base costs more than the grids it replaces.',
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
