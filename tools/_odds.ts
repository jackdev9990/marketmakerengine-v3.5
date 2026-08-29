/* Scratch: what do the two prediction-market readers actually produce right now? */
import { fetchKalshi, fetchPolymarket } from '../src/news/odds.js';

for (const [name, fn] of [['KALSHI', fetchKalshi], ['POLYMARKET', fetchPolymarket]] as const) {
  try {
    const first = await fn();
    console.log(`${name} first pass: ${first.length} row(s)`);
    for (const r of first) console.log('   ', r.title.slice(0, 110), '|', r.url.slice(0, 60));
    /* The second pass immediately after must be silent: nothing has moved in a second, and a
       reader that republishes the same price is a ticker with a sentence around it. */
    const second = await fn();
    console.log(`${name} second pass (must be 0): ${second.length}`);
  } catch (e) {
    console.log(`${name} FAILED: ${e instanceof Error ? e.message : String(e)}`);
  }
}
