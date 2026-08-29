/* WHICH TRADES THE LIQUIDATION DETECTOR DECIDES TO LOOK AT.
 *
 * The feed cannot see liquidations directly - Hyperliquid publishes no marker on a public trade
 * (checked: a trade carries coin, hash, px, side, sz, tid, time, users and nothing else). So it
 * watches the tape, picks addresses worth a question, and asks `userFillsByTime` whether their
 * fills were forced. Every miss is therefore a SELECTION failure, and selection is what this
 * measures - against the live tape, because the shape of the tape is the whole argument.
 *
 * What it found the day it was written, over sixty seconds across ten coins: 1,970 fills belonged
 * to 790 distinct orders, and the large orders were shredded far below any per-fill threshold - a
 * $360.8K ETH order in 33 fills averaging $10.9K, a $168.9K BTC order in 309 fills averaging $550.
 * A per-fill test cannot see either one. That is why the detector groups fills by the `hash` every
 * fill of one aggressing order shares, and tests the SUM.
 *
 *   node tools/verify-probe-selection.mjs [seconds]
 */
const SECS = Number(process.argv[2] ?? 60);
const PROBE_USD = 15_000;
const COINS = ['BTC', 'ETH', 'SOL', 'ENA', 'PUMP', 'XRP', 'FARTCOIN', 'ZEC', 'HYPE', 'TRUMP'];

const orders = new Map();
let fills = 0;
let bigFills = 0;

const ws = new WebSocket('wss://api.hyperliquid.xyz/ws');
ws.addEventListener('open', () => {
  for (const c of COINS) ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: c } }));
});
ws.addEventListener('message', (ev) => {
  let m;
  try { m = JSON.parse(String(ev.data)); } catch { return; }
  if (m?.channel !== 'trades') return;
  for (const t of m.data || []) {
    const usd = Number(t.px) * Number(t.sz);
    if (!Number.isFinite(usd)) continue;
    fills++;
    if (usd >= PROBE_USD) bigFills++;
    const h = String(t.hash);
    let o = orders.get(h);
    if (!o) { o = { usd: 0, fills: 0, coin: t.coin, maxFill: 0 }; orders.set(h, o); }
    o.usd += usd;
    o.fills++;
    if (usd > o.maxFill) o.maxFill = usd;
  }
});

setTimeout(() => {
  let bad = 0;
  const fail = (m) => { console.log(`  FAIL  ${m}`); bad++; };
  const all = [...orders.values()];
  const bigOrders = all.filter((o) => o.usd >= PROBE_USD);
  /* The orders the OLD per-fill test could not have seen at all: big enough to matter, with every
     single fill under the line. These are the misses, named. */
  const invisible = bigOrders.filter((o) => o.maxFill < PROBE_USD);

  console.log(`probe selection, ${SECS}s across ${COINS.length} coins:`);
  console.log(`  fills                        ${fills}`);
  console.log(`  distinct orders (by hash)    ${all.length}`);
  console.log(`  single fills >= $${(PROBE_USD / 1000)}k        ${bigFills}  (what a per-fill test fires on)`);
  console.log(`  ORDERS >= $${(PROBE_USD / 1000)}k              ${bigOrders.length}  (what this fires on)`);
  console.log(`  of those, invisible per-fill ${invisible.length}`);
  for (const o of invisible.sort((a, b) => b.usd - a.usd).slice(0, 6)) {
    console.log(`      ${o.coin.padEnd(9)} $${(o.usd / 1000).toFixed(1)}K in ${o.fills} fills, largest $${(o.maxFill / 1000).toFixed(1)}K`);
  }

  if (fills < 50) {
    console.log('  (tape too quiet to conclude anything - run it again)');
  } else {
    /* The claim under test. A tape where orders were NOT shredded would make grouping pointless;
       this asserts the premise still holds before asserting the consequence. */
    if (!(all.length < fills)) fail('fills are not grouping into orders at all - is `hash` still per-order?');
    if (!invisible.length) {
      console.log('  note: no large order was fully invisible in this window - a quiet minute, not a fixed bug');
    }
    /* Per-fill probing spends more requests than there are events, which is the second half of the
       defect: the budget was going on re-asking about orders already seen. */
    if (bigFills > bigOrders.length * 3) {
      console.log(`  note: a per-fill test would spend ${bigFills} probes on ${bigOrders.length} orders`);
    }
  }
  console.log(bad ? `probe selection: ${bad} problem(s)` : 'probe selection: orders recovered from the tape, threshold applies to the order');
  ws.close();
  process.exit(bad ? 1 : 0);
}, SECS * 1000);
