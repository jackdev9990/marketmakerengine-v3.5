/* Bybit's own open interest.
 *
 * The OI pane has been showing BINANCE's open interest under a BYBIT chart. It was labelled as
 * such, which is honest, but it is still the wrong number: the owner compared it against his own
 * terminal and they disagree, and they always will - two venues have two different books.
 *
 * The repo's notes say Bybit publishes no OI archive, and that is true of their BULK dumps. Their
 * REST endpoint is a different story: /v5/market/open-interest accepts a start and end time and
 * pages backwards, so history is reachable after all - it just has to be walked rather than
 * downloaded. Verified against the live endpoint: 5-minute granularity, 200 rows a page, and the
 * current value lands where the owner's own axis says it should.
 *
 * Output is the same NDJSON shape the Binance metrics writer produces, so everything downstream -
 * the rollup, the API, the pane - treats them identically. Long/short ratios stay null: Bybit
 * publishes those on a separate endpoint with a shorter history, and a null plots as a gap while
 * a zero plots as a line at zero.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { politeFetch } from '../util/http.js';

const BASE = 'https://api.bybit.com/v5/market/open-interest';
const PAGE = 200;

export type BybitOiInterval = '5min' | '15min' | '30min' | '1h' | '4h' | '1d';

export interface OiPoint {
  ts: number;
  openInterest: number;
  openInterestValue: number;
  topTraderAccountRatio: number | null;
  topTraderPositionRatio: number | null;
  globalAccountRatio: number | null;
  takerBuySellRatio: number | null;
}

const dayOf = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const categoryOf = (symbol: string) => (symbol.endsWith('USDT') ? 'linear' : 'inverse');

/**
 * Walk the endpoint backwards from `to` until `from` is covered.
 *
 * Bybit returns newest-first and caps a page at 200, so each request asks for the window ending
 * where the previous page started. Pagination that trusts a cursor would be neater; this is what
 * the endpoint actually supports.
 */
export async function fetchBybitOi(
  symbol: string,
  from: number,
  to: number,
  interval: BybitOiInterval = '5min',
): Promise<OiPoint[]> {
  const out: OiPoint[] = [];
  const seen = new Set<number>();
  let cursorEnd = to;

  // a hard page cap: a runaway loop against someone else's API is worse than missing history
  for (let page = 0; page < 400 && cursorEnd > from; page++) {
    const url = new URL(BASE);
    url.searchParams.set('category', categoryOf(symbol));
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('intervalTime', interval);
    url.searchParams.set('limit', String(PAGE));
    url.searchParams.set('startTime', String(from));
    url.searchParams.set('endTime', String(cursorEnd));

    const res = await politeFetch(url.toString());
    if (res === null) break;
    const body = (await res.json()) as {
      retCode: number;
      result?: { list?: Array<{ openInterest: string; timestamp: string }> };
    };
    if (body.retCode !== 0 || !body.result?.list?.length) break;

    let oldest = cursorEnd;
    for (const row of body.result.list) {
      const ts = Number(row.timestamp);
      const oi = parseFloat(row.openInterest);
      if (!Number.isFinite(ts) || !Number.isFinite(oi) || seen.has(ts)) continue;
      seen.add(ts);
      out.push({
        ts,
        openInterest: oi,
        // inverse quotes OI in USD contracts already; there is no separate notional to report
        openInterestValue: oi,
        topTraderAccountRatio: null,
        topTraderPositionRatio: null,
        globalAccountRatio: null,
        takerBuySellRatio: null,
      });
      if (ts < oldest) oldest = ts;
    }
    if (oldest >= cursorEnd) break;      // no progress: stop rather than spin
    cursorEnd = oldest - 1;
  }

  return out.sort((a, b) => a.ts - b.ts);
}

/** Merge points into the daily NDJSON files, same layout and format as the Binance writer. */
export function writeBybitOi(symbol: string, points: OiPoint[], root = 'data'): number {
  const byDay = new Map<string, OiPoint[]>();
  for (const p of points) {
    const d = dayOf(p.ts);
    const list = byDay.get(d);
    if (list) list.push(p);
    else byDay.set(d, [p]);
  }

  let written = 0;
  for (const [date, rows] of byDay) {
    const path = join(root, 'oi', 'bybit', categoryOf(symbol), symbol, `${date}.ndjson`);
    const existing = new Map<number, OiPoint>();
    if (existsSync(path)) {
      for (const line of readFileSync(path, 'utf8').split('\n')) {
        if (!line) continue;
        try {
          const r = JSON.parse(line) as OiPoint;
          existing.set(r.ts, r);
        } catch {
          /* a torn line is skipped rather than failing the merge */
        }
      }
    }
    let added = 0;
    for (const r of rows) {
      if (existing.has(r.ts)) continue;
      existing.set(r.ts, r);
      added++;
    }
    if (!added) continue;
    const merged = [...existing.values()].sort((a, b) => a.ts - b.ts);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, merged.map((r) => JSON.stringify(r)).join('\n') + '\n');
    written += added;
  }
  return written;
}

/**
 * Keep a symbol's OI current, and fill backwards on first run.
 *
 * `days` is how deep to reach on a cold start. Bybit serves 5-minute OI for roughly the last six
 * months; asking for more just returns nothing rather than failing.
 */
export async function catchUpBybitOi(symbol: string, days = 30, root = 'data'): Promise<number> {
  const to = Date.now();
  const from = to - days * 86_400_000;
  const points = await fetchBybitOi(symbol, from, to);
  if (!points.length) return 0;
  return writeBybitOi(symbol, points, root);
}
