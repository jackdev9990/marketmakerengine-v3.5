/**
 * Print per-bar figures in BOTH unit systems so they can be checked against a live Exocharts
 * chart, digit for digit.
 *
 *   npm run verify:bar -- BTCUSD 2026-08-17 15 [fromHourUTC] [toHourUTC]
 *
 * Why not compare CVD directly: CVD depends on where accumulation starts, so it will never match
 * unless both sides share an origin. Volume, buys, sells and delta are origin-independent - if
 * those match, CVD follows by construction.
 *
 * Units matter as much as the arithmetic. Bybit inverse BTCUSD `size` is USD contracts (1 = $1).
 * Exocharts with synthetic volume in `Volume/Price` mode (the inverse-contract setting) displays
 * BTC instead. The conversion is per trade, not per bar - dividing a bar total by its close price
 * is subtly wrong when the bar has range - so this accumulates size/price at trade level.
 */
import { bybit } from '../venues/bybit.js';

const SYMBOL = process.argv[2] ?? 'BTCUSD';
const DATE = process.argv[3] ?? '2026-08-17';
const TF_MS = Number(process.argv[4] ?? 15) * 60_000;
const FROM_H = process.argv[5] !== undefined ? Number(process.argv[5]) : 0;
const TO_H = process.argv[6] !== undefined ? Number(process.argv[6]) : 24;

interface Bar {
  t: number;
  open: number;
  high: number;
  low: number;
  close: number;
  buyUsd: number;
  sellUsd: number;
  buyCoin: number;
  sellCoin: number;
  trades: number;
}

const n2 = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (x: number) => Math.round(x).toLocaleString('en-US');

async function main(): Promise<void> {
  const bars = new Map<number, Bar>();

  const count = await bybit.streamDay!(SYMBOL, DATE, (t) => {
    const key = Math.floor(t.ts / TF_MS) * TF_MS;
    let b = bars.get(key);
    if (!b) {
      b = {
        t: key,
        open: t.price, high: t.price, low: t.price, close: t.price,
        buyUsd: 0, sellUsd: 0, buyCoin: 0, sellCoin: 0, trades: 0,
      };
      bars.set(key, b);
    }
    // per-trade conversion: USD contracts -> base coin
    const coin = t.size / t.price;
    if (t.side === 'buy') { b.buyUsd += t.size; b.buyCoin += coin; }
    else { b.sellUsd += t.size; b.sellCoin += coin; }
    if (t.price > b.high) b.high = t.price;
    if (t.price < b.low) b.low = t.price;
    b.close = t.price;
    b.trades++;
  });

  if (count === null) {
    console.log(`${SYMBOL} ${DATE}: not published yet (Bybit publishes a day after it closes)`);
    return;
  }

  const ordered = [...bars.values()].sort((a, b) => a.t - b.t);
  console.log(`\n${SYMBOL} ${DATE} UTC | ${TF_MS / 60_000}m bars | ${count.toLocaleString()} trades\n`);
  console.log('Hover the same bar in Exocharts and compare. Vol/Buys/Sells/Delta must match.');
  console.log('If your chart shows BTC, use the COIN columns; if USD contracts, use the USD ones.\n');
  console.log(
    '  bar UTC     open      high      low       close   |    vol BTC   buys BTC  sells BTC  delta BTC |      vol USD    delta USD  trades',
  );

  for (const b of ordered) {
    const h = new Date(b.t).getUTCHours();
    if (h < FROM_H || h >= TO_H) continue;
    const hhmm = new Date(b.t).toISOString().slice(11, 16);
    const volCoin = b.buyCoin + b.sellCoin;
    const deltaCoin = b.buyCoin - b.sellCoin;
    const volUsd = b.buyUsd + b.sellUsd;
    const deltaUsd = b.buyUsd - b.sellUsd;
    console.log(
      `  ${hhmm}   ${b.open.toFixed(1).padStart(8)}  ${b.high.toFixed(1).padStart(8)}  ` +
        `${b.low.toFixed(1).padStart(8)}  ${b.close.toFixed(1).padStart(8)}  | ` +
        `${n2(volCoin).padStart(10)} ${n2(b.buyCoin).padStart(10)} ${n2(b.sellCoin).padStart(10)} ` +
        `${((deltaCoin >= 0 ? '+' : '') + n2(deltaCoin)).padStart(10)} | ` +
        `${n0(volUsd).padStart(11)} ${((deltaUsd >= 0 ? '+' : '') + n0(deltaUsd)).padStart(12)} ` +
        `${String(b.trades).padStart(7)}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
