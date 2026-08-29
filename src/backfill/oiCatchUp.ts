/* Close the open-interest gap between the bulk archive and now.
 *
 * Binance publishes open interest as daily bulk metrics files, and those land a day or two late.
 * That is invisible until you look at a chart of today and find the OI pane empty - which reads as
 * a broken indicator rather than as "the archive has not caught up", and is exactly how the owner
 * found it.
 *
 * Their REST endpoint serves the same 5-minute series for the last 30 days, so the tail can be
 * filled from it. Same file format as the bulk writer, same directory, so the two are
 * indistinguishable downstream and tomorrow's bulk file simply overwrites this one with the
 * authoritative copy.
 *
 * The REST rows carry open interest only - no long/short ratios - so those stay null until the
 * bulk file lands. Writing zeros there would be worse than writing nothing: a zero ratio plots.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { politeFetch } from '../util/http.js';
import { catchUpBybitOi } from '../venues/bybitOi.js';

const UM = 'https://fapi.binance.com/futures/data/openInterestHist';
const DM = 'https://dapi.binance.com/futures/data/openInterestHist';

interface OiRow {
  ts: number;
  openInterest: number;
  openInterestValue: number;
  topTraderAccountRatio: number | null;
  topTraderPositionRatio: number | null;
  globalAccountRatio: number | null;
  takerBuySellRatio: number | null;
}

const dayOf = (ts: number) => new Date(ts).toISOString().slice(0, 10);

/**
 * @param market 'cm' (coin-margined) or 'um' (USD-margined)
 * @param symbol e.g. BTCUSD_PERP for cm, BTCUSDT for um
 */
export async function catchUpOi(market: 'cm' | 'um', symbol: string, root = 'data'): Promise<number> {
  const url = new URL(market === 'um' ? UM : DM);
  url.searchParams.set('period', '5m');
  url.searchParams.set('limit', '500');
  if (market === 'um') {
    url.searchParams.set('symbol', symbol);
  } else {
    // coin-margined asks for the PAIR plus a contract type, not the contract symbol
    url.searchParams.set('pair', symbol.replace(/_PERP$/, ''));
    url.searchParams.set('contractType', 'PERPETUAL');
  }

  const res = await politeFetch(url.toString());
  if (res === null) return 0;
  const raw = (await res.json()) as Array<Record<string, string>>;
  if (!Array.isArray(raw) || !raw.length) return 0;

  const rows: OiRow[] = raw
    .map((r) => ({
      ts: Number(r.timestamp),
      openInterest: parseFloat(r.sumOpenInterest ?? '0'),
      openInterestValue: parseFloat(r.sumOpenInterestValue ?? '0'),
      topTraderAccountRatio: null,
      topTraderPositionRatio: null,
      globalAccountRatio: null,
      takerBuySellRatio: null,
    }))
    .filter((r) => Number.isFinite(r.ts) && Number.isFinite(r.openInterest));

  const byDay = new Map<string, OiRow[]>();
  for (const r of rows) {
    const d = dayOf(r.ts);
    const list = byDay.get(d);
    if (list) list.push(r);
    else byDay.set(d, [r]);
  }

  let written = 0;
  for (const [date, dayRows] of byDay) {
    const path = join(root, 'oi', 'binance', market, symbol, `${date}.ndjson`);

    /* Merge rather than replace. A day that already holds the bulk file keeps its long/short
       ratios; only timestamps it does not have get appended. */
    const existing = new Map<number, OiRow>();
    if (existsSync(path)) {
      for (const line of readFileSync(path, 'utf8').split('\n')) {
        if (!line) continue;
        try {
          const r = JSON.parse(line) as OiRow;
          existing.set(r.ts, r);
        } catch {
          /* a torn line is skipped rather than failing the merge */
        }
      }
    }

    let added = 0;
    for (const r of dayRows) {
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
 * Fill the tail for every OI set the warehouse carries, then keep it fresh.
 *
 * Bybit's series is the one a Bybit chart shows, so it is refreshed on a much shorter cycle than
 * Binance's: Binance publishes bulk files a day or two late and its REST tail only has to bridge
 * that gap, while Bybit's is the LIVE number the user is comparing against their own terminal. A
 * backfill that runs once and never again reads as an indicator that lags - which is exactly how
 * it was found, sitting 45 minutes and 14M behind.
 */
export function scheduleOiCatchUp(
  binanceSets: Array<{ market: 'cm' | 'um'; symbol: string }>,
  bybitSymbols: string[] = [],
): void {
  const runBinance = async () => {
    for (const s of binanceSets) {
      try {
        const n = await catchUpOi(s.market, s.symbol);
        if (n) console.log(`[oi] binance ${s.market}:${s.symbol} +${n} recent points`);
      } catch (e) {
        console.log(`[oi] binance ${s.market}:${s.symbol} catch-up failed: ${(e as Error).message}`);
      }
    }
  };

  const runBybit = async () => {
    for (const symbol of bybitSymbols) {
      try {
        // one day is plenty to close a gap; the deep history is a separate backfill
        const n = await catchUpBybitOi(symbol, 1);
        if (n) console.log(`[oi] bybit ${symbol} +${n} recent points`);
      } catch (e) {
        console.log(`[oi] bybit ${symbol} catch-up failed: ${(e as Error).message}`);
      }
    }
  };

  void runBinance();
  void runBybit();
  setInterval(runBinance, 10 * 60_000);
  setInterval(runBybit, 2 * 60_000);
}
