/* Hyperliquid's own open interest, recorded forward.
 *
 * The OI pane under a Hyperliquid chart used to fall back to whichever venue's book was on disk -
 * Bybit's or Binance's - which is a different exchange's open interest wearing an honest label,
 * and it never agreed with the reference's HL number. Hyperliquid publishes no bulk OI archive and
 * no history endpoint, so there is nothing to backfill: the series starts when this recorder does
 * and grows one snapshot per poll.
 *
 * The reading comes from hlCtx's `metaAndAssetCtxs` snapshot - `openInterest` in coins, which is
 * what the reference's axis shows for HL - and the file is the same NDJSON OiPoint shape the
 * Bybit/Binance writers produce, so oiBars, listOiSets and the pane treat it identically. Long /
 * short ratios stay null: HL publishes no such ratios, and a null plots as a gap while a zero
 * plots as a line at zero.
 */

import { existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hlCtxFor } from './hlCtx.js';
import { hyperliquidSeeds } from './recordScope.js';

const POLL_MS = Number(process.env.HL_OI_POLL_MS ?? 20_000);
const OI_ROOT = join('data', 'oi');

/* WHICH MARKETS GET AN OI SERIES.
 *
 * It used to be `BTC`, typed, and that was the whole list: every Hyperliquid stock,
 * commodity and alt on the site - xyz:TSLA, xyz:GOLD, the HIP-3 books - had no open
 * interest of its own and the pane had nothing honest to show. The default is now the
 * recorder's own catalogue: every HL market the venue declares is worth recording gets
 * an OI series too. The cost is one `metaAndAssetCtxs` request per refresh (hlCtxFor
 * serves the whole universe from one cached snapshot) plus ~200 bytes per coin per
 * poll - a few hundred MB a day at the whole-catalogue cadence, against a tape that
 * already costs more than that. An explicit HL_OI_COINS still wins, and the poll
 * stays at the fast cadence for a hand-picked list; the full catalogue writes at
 * 60s, which is finer than the 1m bars the pane buckets into. */
const ENV_COINS = String(process.env.HL_OI_COINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const FAST_MS = POLL_MS;
const BROAD_MS = Math.max(POLL_MS, 60_000);
let coins: string[] | null = ENV_COINS.length ? ENV_COINS : null;
let pollMs = ENV_COINS.length ? FAST_MS : BROAD_MS;
async function coinsForPoll(): Promise<string[]> {
  if (coins) return coins;
  try {
    coins = (await hyperliquidSeeds()).map((s) => s.symbol);
  } catch {
    coins = ['BTC']; // the old default, until the catalogue answers
  }
  return coins;
}

export interface HlOiPoint {
  ts: number;
  openInterest: number;
  openInterestValue: number;
  topTraderAccountRatio: null;
  topTraderPositionRatio: null;
  globalAccountRatio: null;
  takerBuySellRatio: null;
}

const latest = new Map<string, HlOiPoint>();
let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;

function fileFor(coin: string, ts: number): string {
  const date = new Date(ts).toISOString().slice(0, 10);
  return join(OI_ROOT, 'hyperliquid', 'linear', coin, `${date}.ndjson`);
}

async function pollOnce(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    for (const coin of await coinsForPoll()) {
      const ctx = await hlCtxFor(coin);
      if (!ctx || !Number.isFinite(ctx.openInterest)) continue;
      const point: HlOiPoint = {
        ts: Date.now(),
        openInterest: ctx.openInterest,
        openInterestValue: Number.isFinite(ctx.openInterestUsd) ? ctx.openInterestUsd : ctx.openInterest * ctx.mark,
        topTraderAccountRatio: null,
        topTraderPositionRatio: null,
        globalAccountRatio: null,
        takerBuySellRatio: null,
      };
      const path = fileFor(coin, point.ts);
      if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
      appendFileSync(path, JSON.stringify(point) + '\n');
      latest.set(coin, point);
    }
  } catch {
    /* A failed poll is a missing sample, not an error worth crashing the server over; the pane
       buckets on ts, so a gap just means the next reading carries the level forward. */
  } finally {
    polling = false;
  }
}

/** Start recording once per process; safe to call again. */
export function startHlOiRecorder(): void {
  if (timer) return;
  void pollOnce();
  timer = setInterval(() => void pollOnce(), pollMs);
}

/** The newest in-memory reading for a coin, for the chart's fast forming-bar poll. */
export function hlOiLatest(coin: string): HlOiPoint | null {
  return latest.get(coin) ?? null;
}
