import { gunzipSync } from 'node:zlib';
import type { Trade } from '../types.js';
import { config } from '../config.js';

const dayUrl = (symbol: string, date: string): string =>
  `${config.publicBase}/${symbol}/${symbol}${date}.csv.gz`;

/**
 * Fetch + parse one UTC day of Bybit public trades for an inverse symbol.
 * Returns [] if that day is not published (404), so the caller can skip gaps.
 */
export async function fetchDay(symbol: string, date: string): Promise<Trade[]> {
  const res = await fetch(dayUrl(symbol, date));
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Bybit dump ${symbol} ${date}: HTTP ${res.status}`);
  const gz = Buffer.from(await res.arrayBuffer());
  const csv = gunzipSync(gz).toString('utf8');
  return parseCsv(csv, symbol);
}

/** Bybit dump header: timestamp,symbol,side,size,price,tickDirection,trdMatchID,... */
function parseCsv(csv: string, symbol: string): Trade[] {
  const firstNl = csv.indexOf('\n');
  if (firstNl < 0) return [];
  const header = csv.slice(0, firstNl).trim().split(',');
  const iTs = header.indexOf('timestamp');
  const iSide = header.indexOf('side');
  const iSize = header.indexOf('size');
  const iPrice = header.indexOf('price');
  if (iTs < 0 || iSide < 0 || iSize < 0 || iPrice < 0) {
    throw new Error(`Unexpected Bybit CSV header: ${header.join(',')}`);
  }
  const maxIdx = Math.max(iTs, iSide, iSize, iPrice);

  const trades: Trade[] = [];
  const lines = csv.split('\n');
  for (let r = 1; r < lines.length; r++) {
    const line = lines[r];
    if (!line) continue;
    const c = line.split(',');
    if (c.length <= maxIdx) continue;
    trades.push({
      ts: Math.round(parseFloat(c[iTs]!) * 1000),
      price: parseFloat(c[iPrice]!),
      size: parseFloat(c[iSize]!),
      side: c[iSide] === 'Buy' ? 'buy' : 'sell',
      venue: config.venue,
      symbol,
    });
  }
  return trades;
}
