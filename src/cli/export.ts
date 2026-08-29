import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Dump the most recent N days of bars + footprint cells from DuckDB into a single
// compact JSON, for embedding into the mobile chart prototype (self-contained artifact).
async function main(): Promise<void> {
  const days = Math.max(1, parseInt(process.argv[2] ?? '2', 10));
  const duck: any = await import('@duckdb/node-api');
  const instance = await duck.DuckDBInstance.create(join('data', 'orderflow.duckdb'));
  const conn = await instance.connect();
  const rows = async (sql: string): Promise<any[]> => (await conn.runAndReadAll(sql)).getRowObjects();
  const num = (v: any): number => (typeof v === 'bigint' ? Number(v) : v);

  const meta = (
    await rows(
      'SELECT any_value(symbol) sym, any_value(tf_ms) tf, any_value(tick_size) tick, max(bar_time) maxt FROM footprint_bars',
    )
  )[0];
  const cutoff = num(meta.maxt) - days * 86400 * 1000;

  const barRows = await rows(
    `SELECT bar_time, open, high, low, close, delta, volume, poc, cvd_close
     FROM footprint_bars WHERE bar_time >= ${cutoff} ORDER BY bar_time`,
  );
  const cellRows = await rows(
    `SELECT bar_time, price, bid_vol, ask_vol
     FROM footprint_cells WHERE bar_time >= ${cutoff} ORDER BY bar_time, price DESC`,
  );

  const cellsByBar = new Map<number, { p: number; b: number; a: number }[]>();
  for (const c of cellRows) {
    const t = num(c.bar_time);
    let arr = cellsByBar.get(t);
    if (!arr) {
      arr = [];
      cellsByBar.set(t, arr);
    }
    arr.push({ p: num(c.price), b: Math.round(num(c.bid_vol)), a: Math.round(num(c.ask_vol)) });
  }

  const bars = barRows.map((b) => ({
    t: num(b.bar_time),
    o: num(b.open),
    h: num(b.high),
    l: num(b.low),
    c: num(b.close),
    d: Math.round(num(b.delta)),
    v: Math.round(num(b.volume)),
    poc: num(b.poc),
    cvd: Math.round(num(b.cvd_close)),
    cells: cellsByBar.get(num(b.bar_time)) ?? [],
  }));

  const out = { symbol: meta.sym, tickSize: num(meta.tick), tfMs: num(meta.tf), bars };
  mkdirSync('data', { recursive: true });
  const path = join('data', 'export.json');
  writeFileSync(path, JSON.stringify(out));
  console.log(`exported ${bars.length} bars, ${cellRows.length} cells -> ${path}`);
  conn.closeSync?.();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
