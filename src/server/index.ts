/**
 * Local preview server.
 *
 *   npm run serve            -> http://localhost:8080
 *
 * Serves the footprint viewer plus a small JSON API over whatever the backfill has written.
 * The API never computes from raw trades: it slices the day files, rolls the base grid up to the
 * requested (timeframe, tick), and returns only the window asked for. That is the same shape the
 * VPS will run - the client only ever receives what it can draw.
 */
import { createServer } from 'node:http';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { rollup, canRollup, applyCvd } from '../aggregate/rollup.js';
import type { FootprintBar } from '../types.js';

const PORT = Number(process.env.PORT ?? 8080);
const ROOT = 'data/bars';
const WEB = 'web';

interface Dataset {
  venue: string;
  symbol: string;
  tick: number;
  tfMs: number;
  dir: string;
  dates: string[];
}

/** Directory names look like `t10_15m` / `t1_1m`. */
function parseDatasetDir(name: string): { tick: number; tfMs: number } | null {
  const m = /^t([0-9.]+)_(\d+)([mh])$/.exec(name);
  if (!m) return null;
  const tick = Number(m[1]);
  const n = Number(m[2]);
  const tfMs = m[3] === 'h' ? n * 3_600_000 : n * 60_000;
  return Number.isFinite(tick) && Number.isFinite(tfMs) ? { tick, tfMs } : null;
}

function scanDatasets(): Dataset[] {
  const out: Dataset[] = [];
  if (!existsSync(ROOT)) return out;
  for (const venue of readdirSync(ROOT)) {
    const vDir = join(ROOT, venue);
    if (!statSync(vDir).isDirectory()) continue;
    for (const symbol of readdirSync(vDir)) {
      const sDir = join(vDir, symbol);
      if (!statSync(sDir).isDirectory()) continue;
      for (const dsName of readdirSync(sDir)) {
        const parsed = parseDatasetDir(dsName);
        if (!parsed) continue;
        const dir = join(sDir, dsName);
        const dates = readdirSync(dir)
          .filter((f) => f.endsWith('.ndjson'))
          .map((f) => f.slice(0, -7))
          .sort();
        if (dates.length) out.push({ venue, symbol, ...parsed, dir, dates });
      }
    }
  }
  return out;
}

function loadDay(ds: Dataset, date: string): FootprintBar[] {
  const p = join(ds.dir, `${date}.ndjson`);
  if (!existsSync(p)) return [];
  const txt = readFileSync(p, 'utf8');
  const bars: FootprintBar[] = [];
  for (const line of txt.split('\n')) {
    if (line) bars.push(JSON.parse(line) as FootprintBar);
  }
  return bars;
}

function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const stop = new Date(`${to}T00:00:00Z`);
  while (d <= stop) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const send = (code: number, body: string | Buffer, type: string) => {
    res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(body);
  };
  const json = (code: number, obj: unknown) => send(code, JSON.stringify(obj), 'application/json');

  try {
    if (url.pathname === '/api/meta') {
      const datasets = scanDatasets();
      return json(200, {
        datasets: datasets.map((d) => ({
          venue: d.venue,
          symbol: d.symbol,
          tick: d.tick,
          tfMinutes: d.tfMs / 60_000,
          days: d.dates.length,
          first: d.dates[0],
          last: d.dates[d.dates.length - 1],
        })),
      });
    }

    if (url.pathname === '/api/bars') {
      const symbol = url.searchParams.get('symbol') ?? 'BTCUSD';
      const tick = Number(url.searchParams.get('tick') ?? 10);
      const tfMs = Number(url.searchParams.get('tf') ?? 15) * 60_000;
      const to = url.searchParams.get('to') ?? '';
      const from = url.searchParams.get('from') ?? to;
      if (!to) return json(400, { error: 'from/to required as YYYY-MM-DD' });

      const all = scanDatasets().filter((d) => d.symbol === symbol);
      // finest base first, so the most flexible source is preferred
      const usable = all
        .filter((d) => canRollup({ baseTfMs: d.tfMs, baseTick: d.tick, targetTfMs: tfMs, targetTick: tick }))
        .sort((a, b) => a.tfMs - b.tfMs || a.tick - b.tick);
      const wanted = datesBetween(from, to);
      const ds = usable.find((d) => wanted.some((w) => d.dates.includes(w)));
      if (!ds) {
        return json(404, {
          error: `no data for ${symbol} covering ${from}..${to} that can roll up to tick ${tick} / ${tfMs / 60_000}m`,
          available: all.map((d) => ({ tick: d.tick, tfMinutes: d.tfMs / 60_000, first: d.dates[0], last: d.dates.at(-1) })),
        });
      }

      const base: FootprintBar[] = [];
      for (const d of wanted) base.push(...loadDay(ds, d));
      base.sort((a, b) => a.timeStart - b.timeStart);

      const bars = applyCvd(
        rollup(base, { baseTfMs: ds.tfMs, baseTick: ds.tick, targetTfMs: tfMs, targetTick: tick }),
        0,
      );
      return json(200, {
        symbol,
        venue: ds.venue,
        tick,
        tfMinutes: tfMs / 60_000,
        source: { tick: ds.tick, tfMinutes: ds.tfMs / 60_000 },
        bars,
      });
    }

    // static files
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    p = normalize(p).replace(/^(\.\.[/\\])+/, '');
    const file = join(WEB, p);
    if (existsSync(file) && statSync(file).isFile()) {
      return send(200, readFileSync(file), MIME[extname(file)] ?? 'application/octet-stream');
    }
    return send(404, 'not found', 'text/plain');
  } catch (e) {
    return json(500, { error: (e as Error).message });
  }
});

server.listen(PORT, () => {
  const ds = scanDatasets();
  console.log(`\n  Orderflow preview running:  http://localhost:${PORT}\n`);
  if (!ds.length) {
    console.log('  No data yet - run the backfill first.\n');
  } else {
    for (const d of ds) {
      console.log(
        `  ${d.venue}:${d.symbol}  tick $${d.tick}  ${d.tfMs / 60_000}m  ` +
          `${d.dates.length} days  ${d.dates[0]} -> ${d.dates[d.dates.length - 1]}`,
      );
    }
    console.log('');
  }
});
