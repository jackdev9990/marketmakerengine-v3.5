/* One liquidation is ONE ORDER, and the feed has to cut them the same way the reference does.
 *
 * The fixture is a real cascade: 164 forced fills on one wallet in one coin, captured from
 * Hyperliquid, which the reference channel published as three separate rows. Grouped the way this
 * build groups them, the arithmetic has to come out at those three rows exactly - same sizes, same
 * volume-weighted prices - because that is what "the same as their feed" means when the numbers are
 * printed to six figures.
 *
 * What this pins down is the KEY. Cutting on wallet|coin|side alone merged all three into one
 * $605.65K row, and the 2.5s burst timer did not save it: a whole three-minute response is
 * processed in one tight loop, so the timer measured our own loop rather than the distance between
 * fills, and two liquidations sixty-six seconds apart merged because nothing waited in between.
 * The order id is what actually separates them - see collect() in src/live/hlLiq.ts, whose key this
 * mirrors.
 */

import { readFileSync } from 'node:fs';

/** Decimals the venue quoted, and how many to print an average at - the SHIPPING functions. */
const decimalsOf = (px) => { const d = px.indexOf('.'); return d < 0 ? 0 : px.length - d - 1; };

/* Mirrors quoteDecimals in src/live/hlLiq.ts - the greater of what the venue quoted and what six
   significant figures needs. See that function's header for why neither half suffices alone. */
const QD = (price, fillDp) => {
  if (!Number.isFinite(price) || price <= 0) return fillDp;
  const sigDp = price < 1
    ? 6 + Math.max(0, -Math.floor(Math.log10(price)) - 1)
    : Math.max(0, 6 - (Math.floor(Math.log10(price)) + 1));
  return Math.min(12, Math.max(fillDp, sigDp));
};

const fills = JSON.parse(readFileSync('tools/fixtures/hl-cascade-fills.json', 'utf8'));

/* The reference channel's own rows for this wallet, verbatim. */
const EXPECT = [
  { usd: 335_020, price: 0.191585 },
  { usd: 270_620, price: 0.193447 },
  { usd: 1_065_900, price: 0.190481 },
];

let bad = 0;
const fail = (m) => { console.error(`  ${m}`); bad++; };

/* collect()'s key: wallet, coin, side, ORDER. */
const groups = new Map();
for (const f of fills) {
  const key = `${f.liquidation.liquidatedUser}|${f.coin}|${f.dir}|${f.oid}`;
  let g = groups.get(key);
  if (!g) { g = { sz: 0, ntl: 0, t0: Infinity, t1: -Infinity, dp: 0 }; groups.set(key, g); }
  g.dp = Math.max(g.dp, decimalsOf(String(f.px)));
  const sz = Math.abs(Number(f.sz));
  g.sz += sz;
  g.ntl += sz * Number(f.px);
  g.t0 = Math.min(g.t0, f.time);
  g.t1 = Math.max(g.t1, f.time);
}

const rows = [...groups.values()].sort((a, b) => a.t0 - b.t0);
if (rows.length !== EXPECT.length) {
  fail(`cut into ${rows.length} events, the reference published ${EXPECT.length}`);
}

for (let i = 0; i < Math.min(rows.length, EXPECT.length); i++) {
  const got = rows[i];
  const want = EXPECT[i];
  const price = got.ntl / got.sz;
  /* Their published size is rounded to the cent at $1K resolution, so compare at that resolution
     rather than pretending to more precision than they printed. */
  if (Math.abs(got.ntl - want.usd) > 500) {
    fail(`event ${i + 1}: $${(got.ntl / 1000).toFixed(2)}K, reference printed $${(want.usd / 1000).toFixed(2)}K`);
  }
  if (Math.abs(price - want.price) / want.price > 1e-4) {
    fail(`event ${i + 1}: price ${price.toPrecision(6)}, reference printed ${want.price}`);
  }
  /* Every fill of one order lands together - the property that makes the order the right cut. */
  if (got.t1 - got.t0 > 1000) {
    fail(`event ${i + 1}: fills span ${((got.t1 - got.t0) / 1000).toFixed(1)}s, expected one instant`);
  }
}

/* THE PRICE MUST NOT GAIN DIGITS THE VENUE NEVER QUOTED.
 *
 * Averaging eleven fills at 0.191585 gives 0.19158514..., and printing that claims the price was
 * known to eight decimals. The reference published 0.191585 because that is Hyperliquid's own
 * quote, and the tick differs per asset - so the average is rounded back to the decimals the fills
 * carried, which reproduces their figure exactly instead of nearly. */
for (let i = 0; i < Math.min(rows.length, EXPECT.length); i++) {
  const raw = rows[i].ntl / rows[i].sz;
  const dp = QD(raw, rows[i].dp);
  const rounded = Number(raw.toFixed(dp));
  if (rounded !== EXPECT[i].price) {
    fail(`event ${i + 1}: rounded to ${dp}dp gives ${rounded}, the reference printed ${EXPECT[i].price}`);
  }
}

/* And the cut that was wrong, kept as a live counter-example: without the order id these collapse,
   which is exactly the row the owner saw that the reference did not have. */
const naive = new Set(fills.map((f) => `${f.liquidation.liquidatedUser}|${f.coin}|${f.dir}`));
if (naive.size !== 1) fail(`the pre-fix key should collapse this cascade to 1 row, got ${naive.size}`);

/* HALF AN ORDER IS A WRONG NUMBER, AND THIS IS THE ORDER THAT PROVED IT.
 *
 * 2026-08-25, #xyz:CL, wallet 0xa72dc2: the reference channel published $104.75K and this feed
 * published $46.85K. The venue's ledger for that order - captured here - is twenty fills totalling
 * 1,253.826 at a volume-weighted 83.540392, which is their number to the cent. We held nine of
 * those fills, because a websocket snapshot is the wallet's last THIRTY fills and in a cascade a
 * wallet makes thirty in seconds.
 *
 * So the fixture pins both halves: summing the whole order reproduces the reference, and the slice
 * we happened to hold does not. confirmOrder() in src/live/hlLiq.ts is what closes the gap - a row
 * over the confirm floor is measured against the venue's own ledger before it is published. */
const order = JSON.parse(readFileSync('tools/fixtures/hl-partial-order-fills.json', 'utf8'));
const sumOf = (list) => {
  let sz = 0;
  let ntl = 0;
  for (const one of list) { sz += Number(one.sz); ntl += Number(one.sz) * Number(one.px); }
  return { sz, ntl, vwap: ntl / sz };
};
const whole = sumOf(order);
if (Math.abs(whole.ntl - 104745) > 5) {
  fail(`the whole order sums to ${Math.round(whole.ntl)}, the reference published 104745`);
}
if (Number(whole.vwap.toFixed(6)) !== 83.540392) {
  fail(`the whole order's vwap is ${whole.vwap.toFixed(6)}, the reference printed 83.540392`);
}
const slice = sumOf(order.slice(0, 9));
if (!(slice.ntl < whole.ntl * 0.6)) {
  fail('the fixture no longer demonstrates a partial slice - the whole point is that a slice falls far short');
}

/* And the fix has to still be wired: a row is measured against the ledger on its way out, and the
   confirmed fills are marked seen so the remainder cannot be published as a second row. */
const liqSrc = readFileSync('src/live/hlLiq.ts', 'utf8');
if (!/async function confirmOrder\(/.test(liqSrc)) fail('confirmOrder is gone - rows can ship as slices again');
if (!/void confirmOrder\(liq, oid\)[\s\S]{0,40}releaseNow\(liq\)/.test(liqSrc)) {
  fail('release no longer measures the row against the venue before publishing it');
}
if (!/for \(const tid of tids\) seenFills\.add\(tid\)/.test(liqSrc)) {
  fail('the confirmed order\'s fills are not marked seen - the remainder would print as a second row');
}

console.log(bad
  ? `hyperliquid liquidations: ${bad} problem(s)`
  : `hyperliquid liquidations: ${fills.length} fills cut into ${rows.length} events, matching the reference;`
    + ` one partial order (${order.length} fills, ${Math.round(whole.ntl).toLocaleString()}) is confirmed before it ships`);
process.exitCode = bad ? 1 : 0;
