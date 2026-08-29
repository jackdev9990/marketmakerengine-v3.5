import { join } from 'node:path';

// Verifies the DuckDB warehouse and prints a quick summary. Also doubles as a
// worked example of querying the footprint tables.
async function main(): Promise<void> {
  const duck: any = await import('@duckdb/node-api');
  const instance = await duck.DuckDBInstance.create(join('data', 'orderflow.duckdb'));
  const conn = await instance.connect();

  const rows = async (sql: string): Promise<any[]> => {
    const r = await conn.runAndReadAll(sql);
    return typeof r.getRowObjects === 'function' ? r.getRowObjects() : r.getRows();
  };
  // DuckDB returns BIGINT as JS BigInt, which JSON.stringify can't handle.
  const j = (v: unknown): string => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? Number(x) : x));

  const bars = await rows('SELECT count(*) AS n, min(bar_time) AS first, max(bar_time) AS last FROM footprint_bars');
  const cells = await rows('SELECT count(*) AS n FROM footprint_cells');
  console.log('footprint_bars :', j(bars[0]));
  console.log('footprint_cells:', j(cells[0]));

  const top = await rows(`
    SELECT strftime(make_timestamp(bar_time * 1000), '%Y-%m-%d %H:%M') AS bar,
           round(delta) AS delta, round(volume) AS volume, poc, round(cvd_close) AS cvd
    FROM footprint_bars ORDER BY abs(delta) DESC LIMIT 5`);
  console.log('\ntop 5 |delta| bars:');
  for (const r of top) console.log('  ', j(r));

  conn.closeSync?.();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
