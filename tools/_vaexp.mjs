/* Which value-area rule reproduces the reference terminal's numbers? Measure, do not guess. */
import { aggregateCells } from '../web/lib/profile.js';

const HOST = process.env.LC || 'https://liquiditycharts.xyz';

/* His numbers, read back to me level by level. */
const TARGET = {
  d: { from: '2026-08-23', to: '2026-08-23', vah: 76422.5, poc: 76099.9, val: 75510.3 },
  pd: { from: '2026-08-22', to: '2026-08-22', vah: 77414.7, val: 76617.9 },
};

async function rowsFor(from, to, tick) {
  const q = new URLSearchParams({ symbol: 'BTCUSD', venue: 'bybit', tf: '1440', tick, from, to });
  const r = await fetch(`${HOST}/api/bars?${q}`).then((x) => x.json());
  return { rows: aggregateCells(r.bars || []), tick: r.tick };
}

/** one row at a time, bigger neighbour wins - what we ship */
function single(rows, pct, field) {
  let p = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i][field] > rows[p][field]) p = i;
  const target = rows.reduce((s, r) => s + r[field], 0) * pct;
  let lo = p; let hi = p; let acc = rows[p][field];
  while (acc < target && (lo > 0 || hi < rows.length - 1)) {
    const up = lo > 0 ? rows[lo - 1][field] : -1;
    const dn = hi < rows.length - 1 ? rows[hi + 1][field] : -1;
    if (up < 0 && dn < 0) break;
    if (up >= dn) { lo--; acc += up; } else { hi++; acc += dn; }
  }
  return { poc: rows[p].price, vah: rows[lo].price, val: rows[hi].price };
}

/** the market-profile canon: compare the SUM OF TWO rows each side, take both of the bigger pair */
function pairs(rows, pct, field) {
  let p = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i][field] > rows[p][field]) p = i;
  const target = rows.reduce((s, r) => s + r[field], 0) * pct;
  const at = (i) => (i >= 0 && i < rows.length ? rows[i][field] : 0);
  let lo = p; let hi = p; let acc = rows[p][field];
  while (acc < target && (lo > 0 || hi < rows.length - 1)) {
    const upOk = lo > 0; const dnOk = hi < rows.length - 1;
    const up = upOk ? at(lo - 1) + at(lo - 2) : -1;
    const dn = dnOk ? at(hi + 1) + at(hi + 2) : -1;
    if (!upOk && !dnOk) break;
    if (upOk && (!dnOk || up >= dn)) { for (let n = 0; n < 2 && lo > 0; n++) { lo--; acc += rows[lo][field]; } }
    else { for (let n = 0; n < 2 && hi < rows.length - 1; n++) { hi++; acc += rows[hi][field]; } }
  }
  return { poc: rows[p].price, vah: rows[lo].price, val: rows[hi].price };
}

const RULES = { single, pairs };

for (const [prefix, want] of Object.entries(TARGET)) {
  console.log(`\n=== ${prefix} (${want.from})  exo VAH ${want.vah} VAL ${want.val}`);
  for (const tick of ['1', '5']) {
    const { rows, tick: served } = await rowsFor(want.from, want.to, tick);
    for (const field of ['total', 'trades']) {
      for (const [rname, rule] of Object.entries(RULES)) {
        for (const pct of [0.68, 0.7]) {
          const v = rule(rows, pct, field);
          const dv = (v.vah - want.vah).toFixed(1);
          const dl = (v.val - want.val).toFixed(1);
          const hit = Math.abs(v.vah - want.vah) < 3 && Math.abs(v.val - want.val) < 3 ? '  <<< MATCH' : '';
          console.log(`  t${served} ${field.padEnd(6)} ${rname.padEnd(6)} ${pct}  VAH ${String(v.vah).padStart(8)} (${dv.padStart(8)})  VAL ${String(v.val).padStart(8)} (${dl.padStart(8)})${hit}`);
        }
      }
    }
  }
}
