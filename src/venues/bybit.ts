import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { politeFetch } from '../util/http.js';
import type { Trade } from '../types.js';
import type { Venue } from './types.js';

const BASE = 'https://public.bybit.com/trading';

/**
 * Bybit public trade archive.
 *
 * Files are one gzip CSV per UTC day per symbol, published since 2019-10-01 for BTCUSD.
 * Header: timestamp,symbol,side,size,price,tickDirection,trdMatchID,grossValue,homeNotional,
 *         foreignNotional,RPI
 * `side` is the AGGRESSOR (Buy = taker bought). `timestamp` is float seconds.
 * `size` on inverse contracts is USD contracts (1 = $1); on linear it is base units.
 *
 * Day sizes vary by more than two orders of magnitude - 3 MB in 2026, 416 MB in late 2025 - so
 * this streams line by line and never materialises the file.
 */
export const bybit: Venue = {
  id: 'bybit',
  markets: ['inverse', 'linear'],
  archiveStart: '2019-10-01',

  async streamDay(symbol, date, onTrade) {
    const url = `${BASE}/${symbol}/${symbol}${date}.csv.gz`;
    const res = await politeFetch(url);
    if (res === null) return null; // definitely not published
    if (!res.body) throw new Error(`no response body for ${url}`);

    const lines = createInterface({
      input: Readable.fromWeb(res.body as any).pipe(createGunzip()),
      crlfDelay: Infinity,
    });

    let cols: Record<string, number> | null = null;
    let count = 0;

    for await (const line of lines) {
      if (!line) continue;
      if (cols === null) {
        cols = indexHeader(line);
        continue;
      }
      const t = parseRow(line, cols, symbol);
      if (t) {
        onTrade(t);
        count++;
      }
    }
    return count;
  },
};

function indexHeader(line: string): Record<string, number> {
  const header = line.trim().split(',');
  const idx: Record<string, number> = {};
  for (const key of ['timestamp', 'side', 'size', 'price']) {
    const i = header.indexOf(key);
    if (i < 0) throw new Error(`Bybit CSV missing column "${key}": ${header.join(',')}`);
    idx[key] = i;
  }
  return idx;
}

function parseRow(line: string, cols: Record<string, number>, symbol: string): Trade | null {
  const c = line.split(',');
  const tsRaw = c[cols.timestamp!];
  const priceRaw = c[cols.price!];
  const sizeRaw = c[cols.size!];
  const sideRaw = c[cols.side!];
  if (tsRaw === undefined || priceRaw === undefined || sizeRaw === undefined || sideRaw === undefined) {
    return null; // truncated final line
  }

  const ts = Math.round(parseFloat(tsRaw) * 1000);
  const price = parseFloat(priceRaw);
  const size = parseFloat(sizeRaw);
  if (!Number.isFinite(ts) || !Number.isFinite(price) || !Number.isFinite(size)) return null;

  return { ts, price, size, side: sideRaw === 'Buy' ? 'buy' : 'sell', venue: 'bybit', symbol };
}
