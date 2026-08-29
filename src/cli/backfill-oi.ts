/**
 * Backfill open interest + long/short ratios from Binance's free metrics archive.
 *
 *   npm run backfill:oi -- cm BTCUSD_PERP 2022-01-01 2026-08-17
 *   npm run backfill:oi -- um BTCUSDT    2022-01-01 2026-08-17
 *
 * Resumable in the same way as the trade backfill: one atomic file per UTC day plus a manifest.
 * Days Binance does not publish are recorded as absent so they are not retried forever.
 */
import { mkdirSync, writeFileSync, renameSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchOiDay, type Market } from '../venues/binanceMetrics.js';
import { dateRange } from '../venues/types.js';
import { HttpGaveUp } from '../util/http.js';

const MARKET = (process.argv[2] ?? 'cm') as Market;
const SYMBOL = process.argv[3] ?? 'BTCUSD_PERP';
const START = process.argv[4] ?? '2022-01-01';
const END = process.argv[5] ?? yesterday();

function yesterday(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const dir = join('data', 'oi', 'binance', MARKET, SYMBOL);
const manifestPath = join(dir, '_manifest.json');

interface Manifest {
  days: Record<string, { status: 'done' | 'absent'; points: number }>;
}

function load(): Manifest {
  if (existsSync(manifestPath)) {
    try {
      return JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
    } catch {
      /* rebuild rather than lose the run */
    }
  }
  return { days: {} };
}

function writeAtomic(path: string, body: string): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, body);
  renameSync(tmp, path);
}

async function main(): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const manifest = load();
  const all = dateRange(START, END);
  const todo = all.filter((d) => !manifest.days[d]);

  console.log(`[oi] binance ${MARKET}:${SYMBOL}  ${START} -> ${END}`);
  console.log(`[oi] ${all.length} days, ${todo.length} to do  ->  ${dir}`);
  if (!todo.length) {
    console.log('[oi] nothing to do');
    return;
  }

  let done = 0;
  let absent = 0;
  let points = 0;
  const t0 = Date.now();

  for (const date of todo) {
    let rows;
    try {
      rows = await fetchOiDay(MARKET, SYMBOL, date);
    } catch (e) {
      if (e instanceof HttpGaveUp) {
        console.error(`\n[oi] STOPPING at ${date}: ${e.message}`);
        console.error('[oi] progress saved; re-run to continue.');
        break;
      }
      throw e;
    }

    if (rows === null) {
      manifest.days[date] = { status: 'absent', points: 0 };
      absent++;
    } else {
      writeAtomic(join(dir, `${date}.ndjson`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
      manifest.days[date] = { status: 'done', points: rows.length };
      done++;
      points += rows.length;
    }
    writeAtomic(manifestPath, JSON.stringify(manifest, null, 1));
    if ((done + absent) % 50 === 0) {
      console.log(`  ${date}  ${done} done, ${absent} absent, ${points.toLocaleString()} points`);
    }
  }

  console.log(
    `\n[oi] ${done} days written, ${absent} absent, ${points.toLocaleString()} points, ` +
      `${((Date.now() - t0) / 60_000).toFixed(1)} min`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
