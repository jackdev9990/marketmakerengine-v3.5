/* Two questions, measured on the day whose data is COMPLETE (2026-08-22):
 *   1. what percentage would reproduce the reference's edges under each rule?
 *   2. does a real TPO count - time-at-price, the market-profile basis - hit them?
 */
import { aggregateCells } from '../web/lib/profile.js';

const HOST = process.env.LC || 'https://liquiditycharts.xyz';
const WANT = { vah: 77414.7, val: 76617.9 };          // his previous-day numbers
const DAY = '2026-08-22';

async function bars(tf, tick) {
  const q = new URLSearchParams({ symbol: 'BTCUSD', venue: 'bybit', tf, tick, from: DAY, to: DAY });
  const r = await fetch(`${HOST}/api/bars?${q}`).then((x) => x.json());
  return r.bars || [];
}

/** TPO: how many time brackets traded at each price, which is not how much traded there. */
function tpoRows(list) {
  const map = new Map();
  for (const b of list) {
    for (const c of b.cells) {
      if (!(c.bidVol + c.askVol)) continue;
      const e = map.get(c.price) || { price: c.price, total: 0 };
      e.total += 1;                       // one bracket, one count - the whole point of a TPO
      map.set(c.price, e);
    }
  }
  return [...map.values()].sort((a, b) => b.price - a.price);
}

function walk(rows, pct, field, paired) {
  let p = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i][field] > rows[p][field]) p = i;
  const target = rows.reduce((s, r) => s + r[field], 0) * pct;
  const at = (i) => (i >= 0 && i < rows.length ? rows[i][field] : 0);
  let lo = p; let hi = p; let acc = rows[p][field];
  const step = paired ? 2 : 1;
  while (acc < target && (lo > 0 || hi < rows.length - 1)) {
    const upOk = lo > 0; const dnOk = hi < rows.length - 1;
    let up = -1; let dn = -1;
    if (upOk) { up = 0; for (let n = 1; n <= step; n++) up += at(lo - n); }
    if (dnOk) { dn = 0; for (let n = 1; n <= step; n++) dn += at(hi + n); }
    if (!upOk && !dnOk) break;
    if (upOk && (!dnOk || up >= dn)) { for (let n = 0; n < step && lo > 0; n++) { lo--; acc += rows[lo][field]; } }
    else { for (let n = 0; n < step && hi < rows.length - 1; n++) { hi++; acc += rows[hi][field]; } }
  }
  return { poc: rows[p].price, vah: rows[lo].price, val: rows[hi].price };
}

const volRows = aggregateCells(await bars('1440', '1'));
const tpo30 = tpoRows(await bars('30', '1'));
const tpo60 = tpoRows(await bars('60', '1'));

console.log(`reference: VAH ${WANT.vah}  VAL ${WANT.val}   (span ${(WANT.vah - WANT.val).toFixed(1)})`);
console.log(`rows: volume ${volRows.length}, TPO30 ${tpo30.length}, TPO60 ${tpo60.length}\n`);

const SETS = [['volume', volRows, 'total'], ['tpo-30m', tpo30, 'total'], ['tpo-60m', tpo60, 'total']];

/* 1. the percentage that best reproduces his band, per rule */
for (const [name, rows, field] of SETS) {
  for (const paired of [false, true]) {
    let best = null;
    for (let pct = 0.30; pct <= 0.95; pct += 0.005) {
      const v = walk(rows, pct, field, paired);
      const err = Math.abs(v.vah - WANT.vah) + Math.abs(v.val - WANT.val);
      if (!best || err < best.err) best = { err, pct, v };
    }
    console.log(`${name.padEnd(8)} ${paired ? 'pairs' : 'single'}  best at ${(best.pct * 100).toFixed(1)}%`
      + `  VAH ${String(best.v.vah).padStart(8)} (${(best.v.vah - WANT.vah).toFixed(1).padStart(7)})`
      + `  VAL ${String(best.v.val).padStart(8)} (${(best.v.val - WANT.val).toFixed(1).padStart(7)})`
      + `  total err ${best.err.toFixed(1)}`);
  }
}

/* 2. and what each basis gives at the settings we actually ship */
console.log('');
for (const [name, rows, field] of SETS) {
  for (const paired of [false, true]) {
    const v = walk(rows, 0.68, field, paired);
    console.log(`${name.padEnd(8)} ${paired ? 'pairs' : 'single'} @68%  POC ${String(v.poc).padStart(8)}`
      + `  VAH ${String(v.vah).padStart(8)}  VAL ${String(v.val).padStart(8)}`);
  }
}
