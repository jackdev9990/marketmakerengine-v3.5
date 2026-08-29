/* Does our Binance tape put the aggressor on the right side?
 *
 * The venue's own kline carries `takerBuyBaseVolume` - how much of a minute was BOUGHT by the
 * taker - which is the one number that can check the flag without going back to the same tape it
 * came from. Getting it backwards inverts delta, CVD and every imbalance while leaving volume
 * exactly right, so it is worth an independent witness.
 */
import { readFileSync } from 'node:fs';
const SYMBOL = process.argv[2] ?? 'BTCUSDT';
const day = new Date().toISOString().slice(0, 10);
const rows = readFileSync(`data/journal/binance-um/${SYMBOL}/${day}.csv`, 'utf8').split('\n');
const mine = new Map();
for (const l of rows) {
  if (!l) continue;
  const [ts, side, qty] = l.split(',');
  const k = Math.floor(Number(ts) / 60_000) * 60_000;
  let m = mine.get(k);
  if (!m) { m = { buy: 0, sell: 0 }; mine.set(k, m); }
  if (side === 'b') m.buy += Number(qty); else m.sell += Number(qty);
}
const minutes = [...mine.keys()].sort((a, b) => a - b);
/* Drop the first and last: the first is where recording started mid-minute, the last is forming. */
const usable = minutes.slice(1, -1);
if (!usable.length) { console.log('not enough recorded minutes yet'); process.exit(0); }
const from = usable[0], to = usable[usable.length - 1];
const kl = await (await fetch(
  `https://fapi.binance.com/fapi/v1/klines?symbol=${SYMBOL}&interval=1m&startTime=${from}&endTime=${to}&limit=1500`,
)).json();
let worst = 0, worstAt = '';
let n = 0;
for (const r of kl) {
  const m = mine.get(Number(r[0]));
  if (!m) continue;
  const vol = Number(r[5]);
  const takerBuy = Number(r[9]);
  const ourVol = m.buy + m.sell;
  const volPct = vol ? (ourVol - vol) / vol : 0;
  const pct = vol ? Math.abs(m.buy - takerBuy) / vol : 0;
  n++;
  /* A minute the recorder only half-heard says nothing about which side it put the trades on,
     so the verdict is taken over the minutes where the TOTAL agrees. Restarts and reconnects
     leave exactly such minutes, and judging the flag on them would report a bug that is not one. */
  const complete = Math.abs(volPct) < 0.01;
  console.log(`  ${new Date(Number(r[0])).toISOString().slice(11, 16)}  vol ours ${ourVol.toFixed(3)} venue ${vol.toFixed(3)} (${(100 * volPct).toFixed(2)}%)   buy ours ${m.buy.toFixed(3)} venue ${takerBuy.toFixed(3)} (${(100 * pct).toFixed(2)}%)${complete ? '' : '   [partial minute - not judged]'}`);
  if (complete && pct > worst) { worst = pct; worstAt = `${new Date(Number(r[0])).toISOString().slice(11, 16)} ours ${m.buy.toFixed(3)} venue ${takerBuy.toFixed(3)} of ${vol.toFixed(3)}`; }
}
console.log(`${n} minute(s) read, worst buy-side gap on a complete minute ${(100 * worst).toFixed(3)}%`);
if (worstAt) console.log(`  ${worstAt}`);
console.log(worst < 0.001
  ? "AGGRESSOR SIDE AGREES with the venue's own taker-buy volume."
  : 'AGGRESSOR SIDE DISAGREES - the maker flag is being read backwards.');
