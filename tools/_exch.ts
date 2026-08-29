/* Scratch: what do the exchange boards give us right now? */
import { fetchBinanceListings, fetchUpbitListings } from '../src/news/exchange.js';
for (const [name, fn] of [['BINANCE', fetchBinanceListings], ['UPBIT', fetchUpbitListings]] as const) {
  try {
    const rows = await fn();
    console.log(`${name}: ${rows.length} rows`);
    for (const r of rows.slice(0, 6)) {
      console.log('   ', new Date(r.ts).toISOString().slice(5, 16), '|', JSON.stringify(r.title));
    }
  } catch (e) { console.log(`${name} FAILED:`, e instanceof Error ? e.message : e); }
}
