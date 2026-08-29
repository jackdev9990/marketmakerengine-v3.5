/* Scratch: do the venue-priced quotes answer for every kind of asset? */
import { quotes } from '../src/news/quotes.js';
const syms = ['BTC', 'HYPE', 'ZEC', 'NVDA', 'AAPL', 'SMSN', 'GOLD', 'CL', 'BRENTOIL', 'JPY', 'SP500', 'VIX', 'EWY', 'SMH'];
const q = await quotes(syms);
for (const s of syms) {
  const r = q[s];
  console.log(s.padEnd(10), r ? `${r.last} ${r.changePct?.toFixed(2)}%` : 'MISSING');
}
