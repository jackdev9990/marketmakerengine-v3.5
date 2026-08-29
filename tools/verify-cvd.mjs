/* Recompute one bar's delta straight from the venue's raw trade archive and compare it to the
 * warehouse. Internal consistency proves the sums add up; only the tape proves they are right.
 */
import { VENUES } from '../src/backfill/run.js';

const symbol = process.argv[2] ?? 'BTCUSD';
const date = process.argv[3] ?? '2026-08-17';
const tfMs = 15 * 60_000;

const venue = VENUES.bybit;
const buckets = new Map();
let trades = 0;

await venue.streamDay(symbol, date, (t) => {
  trades++;
  const k = Math.floor(t.ts / tfMs) * tfMs;
  const b = buckets.get(k) ?? { ask: 0, bid: 0 };
  // buy aggressor lifts the ask; sell aggressor hits the bid
  if (t.side === 'buy') b.ask += t.size;
  else b.bid += t.size;
  buckets.set(k, b);
});

const res = await fetch(
  `http://localhost:8080/api/bars?symbol=${symbol}&venue=bybit&tf=15&tick=10&from=${date}&to=${date}`,
).then((r) => r.json());

let checked = 0;
let worst = 0;
let worstAt = null;
for (const bar of res.bars ?? []) {
  const raw = buckets.get(bar.timeStart);
  if (!raw) continue;
  const rawDelta = raw.ask - raw.bid;
  const diff = Math.abs(rawDelta - bar.delta);
  if (diff > worst) { worst = diff; worstAt = new Date(bar.timeStart).toISOString().slice(11, 16); }
  checked++;
}

const rawCvd = [...buckets.values()].reduce((s, b) => s + b.ask - b.bid, 0);
const barCvd = (res.bars ?? []).reduce((s, b) => s + b.delta, 0);

console.log(`${symbol} ${date}: ${trades.toLocaleString()} trades from the archive`);
console.log(`bars compared:        ${checked}`);
console.log(`worst per-bar delta diff: ${Math.round(worst)}${worstAt ? ' at ' + worstAt : ''}`);
console.log(`day delta from tape:  ${Math.round(rawCvd).toLocaleString()}`);
console.log(`day delta from bars:  ${Math.round(barCvd).toLocaleString()}`);
process.exitCode = worst > 1 ? 1 : 0;
