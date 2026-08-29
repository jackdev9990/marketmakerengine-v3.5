/* WHERE A SWEEP TICK'S TIME GOES.
 *
 * The boot log says every stall on this box happens after startLiqmap, up to 15.6 seconds, with
 * the heap swinging between 99 and 621 MB. That is a rebuild-and-discard signature, and the tick
 * has exactly one: it walks all six thousand cached accounts and re-derives every coin's map,
 * every ten seconds, whatever it actually read. This times the phases against the real cache so
 * the fix is aimed rather than guessed.
 */
import { readFileSync } from 'node:fs';

const raw = JSON.parse(readFileSync('data/liqmap/positions-cache.json', 'utf8'));
const entries = raw.entries || [];
console.log(`cache: ${entries.length} accounts, ${(readFileSync('data/liqmap/positions-cache.json').length / 1048576).toFixed(1)} MB on disk`);

const posByAddr = new Map();
for (const [addr, at, positions, stops] of entries) posByAddr.set(addr, { at, positions, stops });

let pos = 0; let stopN = 0;
for (const e of posByAddr.values()) { pos += e.positions.length; stopN += (e.stops || []).length; }
console.log(`         ${pos} positions, ${stopN} stops`);

const ms = (fn, n = 5) => {
  const t = [];
  for (let i = 0; i < n; i++) { const a = process.hrtime.bigint(); fn(); t.push(Number(process.hrtime.bigint() - a) / 1e6); }
  t.sort((x, y) => x - y);
  return t[Math.floor(n / 2)];
};

/* Phase 1: the walk that rebuilds byCoin and stopsByCoin from every account. */
let coins = 0;
const walk = () => {
  const byCoin = new Map();
  const stopsByCoin = new Map();
  for (const e of posByAddr.values()) {
    for (const p of e.positions) {
      const arr = byCoin.get(p.coin);
      if (arr) arr.push(p); else byCoin.set(p.coin, [p]);
    }
    if (e.stops?.length) {
      const szByCoin = new Map();
      for (const p of e.positions) szByCoin.set(p.coin, (szByCoin.get(p.coin) ?? 0) + p.szi);
      const byCoinForWallet = new Map();
      for (const s of e.stops) {
        const row = { ...s, notional: s.sz * s.triggerPx };
        const arr = byCoinForWallet.get(s.coin);
        if (arr) arr.push(row); else byCoinForWallet.set(s.coin, [row]);
      }
      for (const [coin, rows] of byCoinForWallet) {
        for (const row of rows) {
          const arr = stopsByCoin.get(coin);
          if (arr) arr.push(row); else stopsByCoin.set(coin, [row]);
        }
      }
    }
  }
  coins = byCoin.size;
  return byCoin;
};
console.log(`walk (rebuild byCoin + stopsByCoin): ${ms(walk).toFixed(1)}ms   ${coins} coins`);

/* Phase 2: the aggregation, through the real module - run under tsx so the TypeScript imports. */
const { aggregateCoin, aggregateStops } = await import('../src/liqmap/aggregate.ts');
const byCoin2 = walk();
const now = Date.now();
console.log(`aggregateCoin over ${byCoin2.size} coins: ${ms(() => { for (const [c, p] of byCoin2) aggregateCoin(c, null, p, now); }, 3).toFixed(1)}ms`);
const stopsByCoin = new Map();
for (const e of posByAddr.values()) for (const s of (e.stops || [])) {
  const row = { ...s, notional: s.sz * s.triggerPx };
  const arr = stopsByCoin.get(s.coin);
  if (arr) arr.push(row); else stopsByCoin.set(s.coin, [row]);
}
console.log(`aggregateStops over ${stopsByCoin.size} coins: ${ms(() => { for (const [c, o] of stopsByCoin) aggregateStops(c, null, o, now); }, 3).toFixed(1)}ms`);
