/* Is every instrument in the news dictionary still listed on a venue this audience trades?
 *
 *   npx tsx tools/news-universe.mjs
 *
 * The dictionary carries a market per asset - `BTC`, `xyz:AAPL`, `ICPUSDT` - because the owner's
 * rule is that a pill has to be something you can take: "only assets that are available on Bybit,
 * Binance and Hyperliquid". That rule decays silently. A HIP-3 market is delisted, a coin is
 * retired, and the feed keeps printing a pill for a market that no longer exists - which looks
 * exactly like a working pill until someone taps it.
 *
 * So this asks the venues. It is NOT part of `npm run check`, because it needs the network and a
 * gate that fails when an exchange is down is a gate people learn to ignore. Run it when adding
 * instruments, and read it when a pill looks wrong.
 *
 * It also prints what the venues list that the dictionary does NOT know, which is where the next
 * batch of names comes from - the HIP-3 dex adds markets most weeks.
 */
import { ASSETS } from '../src/news/assets.js';

const post = (body) => fetch('https://api.hyperliquid.xyz/info', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
}).then((r) => r.json());

const [main, xyz, bybit] = await Promise.all([
  post({ type: 'meta' }),
  post({ type: 'meta', dex: 'xyz' }),
  fetch('https://api.bybit.com/v5/market/tickers?category=linear').then((r) => r.json()),
]);

const hl = new Set((main.universe ?? []).map((u) => u.name));
const hip3 = new Set((xyz.universe ?? []).map((u) => u.name));
const cex = new Set((bybit?.result?.list ?? []).map((r) => r.symbol));

console.log(`venues: ${hl.size} Hyperliquid perps, ${hip3.size} HIP-3 markets, ${cex.size} Bybit linear`);

const gone = [];
for (const a of ASSETS) {
  const known = a.venue === 'hl' ? hl.has(a.market)
    : a.venue === 'xyz' ? hip3.has(a.market)
      : cex.has(a.market);
  if (!known) gone.push(`${a.sym} -> ${a.market} (${a.venue})`);
}

if (gone.length) {
  console.log(`\nDELISTED OR MISNAMED (${gone.length}) - these pills point at nothing:`);
  for (const g of gone) console.log('  ' + g);
} else {
  console.log('\nevery instrument in the dictionary is listed on its venue');
}

const known = new Set(ASSETS.map((a) => a.market));
const spare = [...hip3].filter((m) => !known.has(m));
if (spare.length) {
  console.log(`\nHIP-3 markets the dictionary does not know (${spare.length}):`);
  console.log('  ' + spare.map((m) => m.replace(/^xyz:/, '')).join(' '));
}

process.exitCode = gone.length ? 1 : 0;
