import { inflateRawSync } from 'node:zlib';
import { politeFetch } from '../util/http.js';

/**
 * Binance's free bulk "metrics" archive - the only source found that gives multi-year OPEN
 * INTEREST history without an API key or a subscription.
 *
 *   https://data.binance.vision/data/futures/{cm|um}/daily/metrics/{SYMBOL}/{SYMBOL}-metrics-{DATE}.zip
 *
 *   cm = COIN-M inverse  (BTCUSD_PERP)  - the closest analogue to Bybit's inverse BTCUSD
 *   um = USD-M linear    (BTCUSDT)
 *
 * Columns (verified 2026-08-19 against a real file):
 *   create_time, symbol, sum_open_interest, sum_open_interest_value,
 *   count_toptrader_long_short_ratio, sum_toptrader_long_short_ratio,
 *   count_long_short_ratio, sum_taker_long_short_vol_ratio
 *
 * 288 rows per day = one sample every 5 minutes. Coverage starts around 2022 and has occasional
 * missing days, so the caller must tolerate gaps rather than assume contiguity.
 *
 * IMPORTANT: this is BINANCE's open interest. It is not Bybit's, and it must be labelled as such
 * in any UI. Bybit's own OI has short REST retention and no bulk archive.
 */

export type Market = 'cm' | 'um';

export interface OiPoint {
  ts: number;
  openInterest: number;       // contracts (cm) or base units (um)
  openInterestValue: number;  // notional
  topTraderAccountRatio: number;
  topTraderPositionRatio: number;
  globalAccountRatio: number;
  takerBuySellRatio: number;
}

const url = (market: Market, symbol: string, date: string) =>
  `https://data.binance.vision/data/futures/${market}/daily/metrics/${symbol}/${symbol}-metrics-${date}.zip`;

/**
 * Minimal single-entry ZIP reader. Binance metrics files hold exactly one CSV and are a few KB, so
 * a full unzip dependency is not worth carrying. Reads the End Of Central Directory record to
 * locate the entry rather than trusting the local header's sizes, which can be zeroed when the
 * archive was written with a streaming data descriptor.
 */
function unzipSingle(buf: Buffer): string {
  const EOCD = 0x06054b50;
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i > buf.length - 22 - 0xffff; i--) {
    if (buf.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip: no end-of-central-directory record');

  const centralOffset = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(centralOffset) !== 0x02014b50) throw new Error('bad central directory signature');

  const method = buf.readUInt16LE(centralOffset + 10);
  const compSize = buf.readUInt32LE(centralOffset + 20);
  const nameLen = buf.readUInt16LE(centralOffset + 28);
  const extraLen = buf.readUInt16LE(centralOffset + 30);
  const commentLen = buf.readUInt16LE(centralOffset + 32);
  const localOffset = buf.readUInt32LE(centralOffset + 42);
  void nameLen;
  void extraLen;
  void commentLen;

  if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('bad local header signature');
  const lNameLen = buf.readUInt16LE(localOffset + 26);
  const lExtraLen = buf.readUInt16LE(localOffset + 28);
  const dataStart = localOffset + 30 + lNameLen + lExtraLen;
  const data = buf.subarray(dataStart, dataStart + compSize);

  if (method === 0) return data.toString('utf8');
  if (method === 8) return inflateRawSync(data).toString('utf8');
  throw new Error(`unsupported zip compression method ${method}`);
}

/** Fetch one UTC day of metrics. Resolves to null when Binance does not publish that day. */
export async function fetchOiDay(market: Market, symbol: string, date: string): Promise<OiPoint[] | null> {
  const res = await politeFetch(url(market, symbol, date));
  if (res === null) return null;
  const csv = unzipSingle(Buffer.from(await res.arrayBuffer()));

  const lines = csv.split('\n');
  const header = lines[0]!.trim().split(',');
  const idx = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`metrics CSV missing column "${name}": ${header.join(',')}`);
    return i;
  };
  const iTime = idx('create_time');
  const iOi = idx('sum_open_interest');
  const iOiV = idx('sum_open_interest_value');
  const iTtAcc = idx('count_toptrader_long_short_ratio');
  const iTtPos = idx('sum_toptrader_long_short_ratio');
  const iGlobal = idx('count_long_short_ratio');
  const iTaker = idx('sum_taker_long_short_vol_ratio');

  const out: OiPoint[] = [];
  for (let r = 1; r < lines.length; r++) {
    const line = lines[r];
    if (!line || !line.trim()) continue;
    const c = line.split(',');
    if (c.length <= iTaker) continue;
    // "2026-08-16 00:05:00" is UTC with no zone marker, so make it explicit
    const ts = Date.parse(c[iTime]!.trim().replace(' ', 'T') + 'Z');
    if (!Number.isFinite(ts)) continue;
    out.push({
      ts,
      openInterest: parseFloat(c[iOi]!),
      openInterestValue: parseFloat(c[iOiV]!),
      topTraderAccountRatio: parseFloat(c[iTtAcc]!),
      topTraderPositionRatio: parseFloat(c[iTtPos]!),
      globalAccountRatio: parseFloat(c[iGlobal]!),
      takerBuySellRatio: parseFloat(c[iTaker]!),
    });
  }
  out.sort((a, b) => a.ts - b.ts);
  return out;
}

/**
 * Net longs / net shorts, Exocharts' published rule applied to OI change against price direction:
 *   price up   + OI up   -> New Longs
 *   price down + OI up   -> New Shorts
 *   price down + OI down -> Long Covering
 *   price up   + OI down -> Short Covering
 * Requires OI, which is exactly why NL/NS cannot be derived from trades alone.
 */
export type FlowKind = 'newLongs' | 'newShorts' | 'longCovering' | 'shortCovering' | 'flat';

export function classifyFlow(priceChange: number, oiChange: number): FlowKind {
  if (oiChange === 0 || priceChange === 0) return 'flat';
  if (priceChange > 0 && oiChange > 0) return 'newLongs';
  if (priceChange < 0 && oiChange > 0) return 'newShorts';
  if (priceChange < 0 && oiChange < 0) return 'longCovering';
  return 'shortCovering';
}
