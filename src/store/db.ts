import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FootprintBar } from '../types.js';

export interface BarMeta {
  symbol: string;
  tickSize: number;
  tfMs: number;
}

export interface Store {
  kind: string;
  writeBars(bars: FootprintBar[], meta: BarMeta): Promise<void>;
  close(): Promise<void>;
}

/**
 * Persistence. NDJSON is always written (guaranteed, zero deps). If DuckDB is
 * installed and healthy it ALSO lands a columnar copy for fast querying later.
 * DuckDB failures degrade to NDJSON-only rather than crashing the backfill.
 */
export async function createStore(dir = 'data'): Promise<Store> {
  mkdirSync(dir, { recursive: true });
  const ndjsonPath = join(dir, 'footprint_bars.ndjson');
  writeFileSync(ndjsonPath, ''); // fresh run

  let duck: DuckHandle | null = null;
  try {
    duck = await initDuck(dir);
    // eslint-disable-next-line no-console
    console.log('[store] DuckDB warehouse active');
  } catch (e) {
    console.warn(
      `[store] DuckDB unavailable (${String((e as Error).message).split('\n')[0]}); NDJSON only`,
    );
  }

  return {
    kind: duck ? 'ndjson+duckdb' : 'ndjson',
    async writeBars(bars, meta) {
      const lines = bars.map((b) => JSON.stringify({ ...b, ...meta })).join('\n');
      if (lines) appendFileSync(ndjsonPath, lines + '\n');
      if (duck) {
        try {
          await duck.insert(bars, meta);
        } catch (e) {
          console.warn(`[store] DuckDB insert failed, continuing NDJSON-only: ${(e as Error).message}`);
          duck = null;
        }
      }
    },
    async close() {
      if (duck) await duck.close();
    },
  };
}

interface DuckHandle {
  insert(bars: FootprintBar[], meta: BarMeta): Promise<void>;
  close(): Promise<void>;
}

async function initDuck(dir: string): Promise<DuckHandle> {
  const duckMod: any = await import('@duckdb/node-api');
  const instance = await duckMod.DuckDBInstance.create(join(dir, 'orderflow.duckdb'));
  const conn = await instance.connect();

  // backfill rebuilds from scratch; the live-tail path (later) will switch to upsert-on-close.
  await conn.run(`CREATE OR REPLACE TABLE footprint_bars (
    symbol VARCHAR, tf_ms BIGINT, tick_size DOUBLE,
    bar_time BIGINT, bar_end BIGINT,
    open DOUBLE, high DOUBLE, low DOUBLE, close DOUBLE,
    total_bid DOUBLE, total_ask DOUBLE, delta DOUBLE, volume DOUBLE,
    trades INTEGER, poc DOUBLE, cvd_close DOUBLE
  )`);
  await conn.run(`CREATE OR REPLACE TABLE footprint_cells (
    symbol VARCHAR, tf_ms BIGINT, tick_size DOUBLE,
    bar_time BIGINT, price DOUBLE,
    bid_vol DOUBLE, ask_vol DOUBLE, delta DOUBLE, trades INTEGER
  )`);
  // self-test so a broken API is caught here (-> NDJSON fallback), not mid-backfill
  await conn.run('SELECT 42');

  const n = (x: number) => (Number.isFinite(x) ? String(x) : 'NULL');
  const chunked = async (rows: string[], sql: (vals: string) => string, size = 2000) => {
    for (let i = 0; i < rows.length; i += size) {
      await conn.run(sql(rows.slice(i, i + size).join(',')));
    }
  };

  return {
    async insert(bars, meta) {
      const m = `'${meta.symbol}',${meta.tfMs},${n(meta.tickSize)}`;
      const barRows = bars.map(
        (b) =>
          `(${m},${b.timeStart},${b.timeEnd},${n(b.open)},${n(b.high)},${n(b.low)},${n(b.close)},` +
          `${n(b.totalBid)},${n(b.totalAsk)},${n(b.delta)},${n(b.volume)},${b.trades},${n(b.poc)},${n(b.cvdClose)})`,
      );
      await chunked(barRows, (v) => `INSERT INTO footprint_bars VALUES ${v}`);

      const cellRows: string[] = [];
      for (const b of bars) {
        for (const c of b.cells) {
          cellRows.push(
            `(${m},${b.timeStart},${n(c.price)},${n(c.bidVol)},${n(c.askVol)},${n(c.delta)},${c.trades})`,
          );
        }
      }
      await chunked(cellRows, (v) => `INSERT INTO footprint_cells VALUES ${v}`);
    },
    async close() {
      conn.closeSync?.();
    },
  };
}
