import { config } from '../config.js';
import { fetchDay } from '../ingest/bybitBackfill.js';
import { aggregate } from '../aggregate/footprint.js';
import { createStore } from '../store/db.js';
import type { FootprintBar } from '../types.js';

const utcDate = (d: Date): string => d.toISOString().slice(0, 10);

async function main(): Promise<void> {
  const days = Math.max(1, parseInt(process.argv[2] ?? '3', 10));
  const { symbol, tickSize, timeframeMs } = config;

  console.log(
    `[backfill] ${symbol} inverse | ${days} day(s) back | tick=$${tickSize} | tf=${timeframeMs / 60_000}m`,
  );

  // Yesterday backwards `days` days (today's file may be partial/absent), chronological order.
  const base = new Date();
  base.setUTCHours(0, 0, 0, 0);
  const dates: string[] = [];
  for (let i = days; i >= 1; i--) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() - i);
    dates.push(utcDate(d));
  }

  const store = await createStore();
  console.log(`[store] mode=${store.kind}`);

  let cvd = 0;
  let totalTrades = 0;
  let totalBars = 0;
  let lastBar: FootprintBar | undefined;

  for (const date of dates) {
    const t0 = Date.now();
    const trades = await fetchDay(symbol, date);
    if (trades.length === 0) {
      console.log(`  ${date}: no data published`);
      continue;
    }
    const { bars, cvdClose } = aggregate(trades, tickSize, timeframeMs, cvd);
    cvd = cvdClose;
    await store.writeBars(bars, { symbol, tickSize, tfMs: timeframeMs });
    if (bars.length) lastBar = bars[bars.length - 1];
    totalTrades += trades.length;
    totalBars += bars.length;
    console.log(
      `  ${date}: ${trades.length.toLocaleString()} trades -> ${bars.length} bars` +
        ` | CVD ${Math.round(cvd).toLocaleString()} | ${Date.now() - t0}ms`,
    );
  }

  await store.close();
  console.log(
    `[done] ${totalTrades.toLocaleString()} trades, ${totalBars} bars, CVD close ${Math.round(
      cvd,
    ).toLocaleString()}. Output in data/ (${store.kind}).`,
  );

  if (lastBar) printLadder(lastBar, tickSize);
}

/** Sanity print: the most recent bar's footprint ladder, POC marked, like Exocharts. */
function printLadder(bar: FootprintBar, tickSize: number): void {
  const when = new Date(bar.timeStart).toISOString().slice(11, 16);
  console.log(`\n[sample] last bar ${when}Z  O ${bar.open} H ${bar.high} L ${bar.low} C ${bar.close}`);
  console.log(`         delta ${Math.round(bar.delta).toLocaleString()}  vol ${Math.round(bar.volume).toLocaleString()}  POC ${bar.poc}`);
  console.log('  price        bid  x  ask     delta');
  const top = bar.cells.slice(0, 14); // top of ladder
  for (const c of top) {
    const mark = c.price === bar.poc ? ' <POC' : '';
    const bid = String(Math.round(c.bidVol)).padStart(8);
    const ask = String(Math.round(c.askVol)).padEnd(8);
    const d = Math.round(c.delta);
    const ds = (d >= 0 ? '+' : '') + d.toLocaleString();
    console.log(`  ${String(c.price).padStart(8)}  ${bid} x ${ask} ${ds.padStart(9)}${mark}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
