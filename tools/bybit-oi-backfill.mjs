/* Backfill Bybit's own open interest, so the OI pane matches the venue the chart is showing. */
import { catchUpBybitOi } from '../src/venues/bybitOi.js';

const symbol = process.argv[2] ?? 'BTCUSD';
const days = Number(process.argv[3] ?? 14);
const n = await catchUpBybitOi(symbol, days);
console.log(`${symbol}: ${n} open-interest points written`);
