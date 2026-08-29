/* Run the gap fill by hand and report what it found. */
import { fillGaps } from '../src/live/gapFill.js';

const symbol = process.argv[2] || 'BTCUSD';
const date = process.argv[3] || new Date().toISOString().slice(0, 10);
const r = await fillGaps('bybit', symbol, date);
console.log(JSON.stringify(r));
