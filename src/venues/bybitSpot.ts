import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { politeFetch } from '../util/http.js';
import type { Trade } from '../types.js';
import type { Venue } from './types.js';

const BASE = 'https://public.bybit.com/spot';

/**
 * Bybit's SPOT trade archive, which is a different publication from its derivatives one and had
 * to be a separate venue rather than another market on the existing adapter.
 *
 * Same host, different tree, different columns, different types:
 *
 *   derivatives  /trading/{SYM}/{SYM}{YYYY-MM-DD}.csv.gz
 *                timestamp,symbol,side,size,price,...        timestamp is FLOAT SECONDS
 *   spot         /spot/{SYM}/{SYM}_{YYYY-MM-DD}.csv.gz
 *                id,timestamp,price,volume,side,rpi          timestamp is INTEGER MILLISECONDS
 *
 * Reading the spot file with the derivatives parser puts every trade in 1970, and reading it with
 * the derivatives column names finds no `size` at all - so the two share the row parser's shape
 * and nothing else.
 *
 * The id is the venue's own, which the journal and the seed dedupe on. `side` is the AGGRESSOR,
 * checked against the exchange's own tape rather than assumed - see tools/verify-exo.mjs.
 *
 * Published from 2022-11-10 for BTCUSDT. A spot pair also has no contract size to reason about:
 * `volume` is the base asset, always, which is the unit the chart then prints.
 */
export const bybitSpot: Venue = {
  id: 'bybit-spot',
  markets: ['spot'],
  archiveStart: '2022-11-10',

  async streamDay(symbol, date, onTrade) {
    const url = `${BASE}/${symbol}/${symbol}_${date}.csv.gz`;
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
  for (const key of ['timestamp', 'side', 'volume', 'price']) {
    const i = header.indexOf(key);
    if (i < 0) throw new Error(`Bybit spot CSV missing column "${key}": ${header.join(',')}`);
    idx[key] = i;
  }
  const id = header.indexOf('id');
  if (id >= 0) idx.id = id;
  return idx;
}

function parseRow(line: string, cols: Record<string, number>, symbol: string): Trade | null {
  const c = line.split(',');
  const ts = Number(c[cols.timestamp!]);
  const price = parseFloat(c[cols.price!] ?? '');
  const size = parseFloat(c[cols.volume!] ?? '');
  /* A trade has a positive price and a positive size, and the archive does carry the occasional
     row that has neither - one of those takes a minute's low to zero and the price axis with it. */
  if (!Number.isFinite(ts) || !(price > 0) || !(size > 0)) return null;
  const side = (c[cols.side!] ?? '').trim().toLowerCase();
  const id = cols.id !== undefined ? (c[cols.id]?.trim() ?? '') : '';
  return {
    ts,
    price,
    size,
    side: side.startsWith('b') ? 'buy' : 'sell',
    venue: 'bybit-spot',
    symbol,
    ...(id ? { id } : {}),
  };
}
