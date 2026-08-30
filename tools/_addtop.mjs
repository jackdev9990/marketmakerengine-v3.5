/* Add the top-N linear perps by 24h quote volume to the recorder, venue by venue.
 * Ranks live from each venue's ticker endpoint, skips symbols already recorded, then
 * backfills 30 days of 1m bars on the venue's tick x 10 grid (the same convention the
 * existing major-pair datasets use). The recorder adopts the new datasets on its next
 * sweep and subscribes the tape by itself. */
import { backfillRange } from '../src/backfill/run.js';
import { readFileSync } from 'node:fs';

const N = Number(process.argv[2] ?? 30);
const DAYS = Number(process.argv[3] ?? 30);
const TF_MS = 60_000;

/* What each venue's dataset grid was built on for the existing majors. */
const TICK_MULT = { bybit: 10, 'binance-um': 10 };

const venueTicks = JSON.parse(readFileSync('data/instrument-ticks.json', 'utf8')).ticks;
const tickFor = (venue, symbol) => {
  const key = venue === 'bybit' ? `bybit:${symbol}` : `${venue}:${symbol}`;
  const t = venueTicks[key];
  if (!t) throw new Error(`no venue tick for ${key}`);
  return +(t * TICK_MULT[venue]).toPrecision(5);
};

const already = new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT']);

async function topBybit() {
  const j = await fetch('https://api.bybit.com/v5/market/tickers?category=linear').then((r) => r.json());
  const list = j?.result?.list;
  if (!Array.isArray(list)) throw new Error(`bybit tickers unexpected shape: ${JSON.stringify(j).slice(0, 200)}`);
  return list
    .filter((t) => t.symbol?.endsWith('USDT'))
    .sort((a, b) => Number(b.turnover24h) - Number(a.turnover24h))
    .slice(0, N).map((t) => t.symbol);
}
async function topBinance() {
  const j = await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr').then((r) => r.json());
  if (!Array.isArray(j)) throw new Error(`binance tickers unexpected shape: ${JSON.stringify(j).slice(0, 200)}`);
  return j
    .filter((t) => t.symbol?.endsWith('USDT'))
    .sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume))
    .slice(0, N).map((t) => t.symbol);
}

const jobs = [
  ...['bybit', 'binance-um'].map(async (venue) => ({
    venue,
    symbols: (venue === 'bybit' ? await topBybit() : await topBinance()).filter((s) => !already.has(s)),
  })),
];
const results = [];
for (const job of await Promise.allSettled(jobs)) {
  if (job.status === 'rejected') { console.log('venue ranking failed:', job.reason?.message ?? job.reason); continue; }
  const { venue, symbols } = job.value;
  if (!Array.isArray(symbols) || !symbols.length) { console.log(`[${venue}] nothing to add`); continue; }
  for (const symbol of symbols) {
    let tick;
    try { tick = tickFor(venue, symbol); } catch (e) { console.log(`[${venue}] ${symbol}: ${e.message} - skipped`); continue; }
    const end = new Date(); end.setUTCDate(end.getUTCDate() - 1);
    const start = new Date(end); start.setUTCDate(start.getUTCDate() - (DAYS - 1));
    try {
      const r = await backfillRange({
        venueId: venue, symbol,
        from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10),
        tickSize: tick, tfMs: TF_MS,
      });
      results.push(`${venue}:${symbol} tick=${tick} days=${r.written} trades=${r.trades}`);
      console.log(`done ${venue}:${symbol} tick=${tick} days=${r.written} trades=${r.trades}`);
    } catch (e) {
      console.log(`FAIL ${venue}:${symbol}: ${e.message}`);
      results.push(`${venue}:${symbol} FAIL ${e.message}`);
    }
  }
}
console.log('ALL DONE');
for (const r of results) console.log(' ', r);
process.exit(0);
