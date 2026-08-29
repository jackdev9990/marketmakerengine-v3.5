/* Tick multiplier arithmetic.
 *
 * The owner stated the contract from his own screen: on Bybit BTCUSD, whose exchange tick is 0.1,
 * "Tick * 10" must be a 1.00 row and "Tick * 20" must be a 2.00 row. This was previously wrong by
 * a factor of ten - the control was read as an absolute price - and every cluster aggregated over
 * the wrong band as a result. That is invisible in a screenshot and fatal to the numbers, so it is
 * pinned here rather than left to a careful reader.
 *
 *   node tools/verify-tick.mjs
 */

import { readFileSync } from 'node:fs';

/** Row height in quote currency for a multiplier, clamped to the finest grid actually stored. */
function rowHeight(mult, exchangeTick, finestGrid) {
  const want = mult * exchangeTick;
  if (!(finestGrid > 0)) return +want.toFixed(8);
  return +Math.max(finestGrid, Math.round(want / finestGrid) * finestGrid).toFixed(8);
}

/** What the readout should report back, which is what is DRAWN, not what was asked for. */
const effectiveMult = (mult, exchangeTick, finestGrid) =>
  Math.round(rowHeight(mult, exchangeTick, finestGrid) / exchangeTick);

const BYBIT_BTCUSD_TICK = 0.1;

let failed = 0;

/* The OFFERED multipliers have to be ones the stored grid can actually produce.
 *
 * With a 1.00 grid and a 0.1 exchange tick only multiples of 10 are representable. The first
 * ladder here was a fixed list, so x25 asked for a 2.50 row, the grid rounded it to 3.00, and the
 * readout came back x30; stepping down from x30 asked for x25 again and got x30 again. That loop
 * made x20 unreachable no matter how many times the button was pressed - which is exactly what
 * was reported. The rungs are now generated from the grid, so every rung is exact. */
const NICE = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200];
const ladderFor = (exchangeTick, finestGrid) => {
  const step = Math.max(1, Math.round(finestGrid / exchangeTick) || 1);
  return NICE.map((n) => n * step);
};

{
  const ladder = ladderFor(BYBIT_BTCUSD_TICK, 1);
  const exact = ladder.every((m) => effectiveMult(m, BYBIT_BTCUSD_TICK, 1) === m);
  console.log(`${exact ? '  ok  ' : ' FAIL '}every offered multiplier is exactly representable`);
  if (!exact) failed++;

  const has20 = ladder.includes(20);
  console.log(`${has20 ? '  ok  ' : ' FAIL '}x20 is reachable on a $1 grid`);
  if (!has20) failed++;

  // walk the whole ladder down and back up; a rung that maps off-ladder is a trap
  let stuck = false;
  for (let i = ladder.length - 1; i > 0; i--) {
    const asked = ladder[i - 1];
    if (effectiveMult(asked, BYBIT_BTCUSD_TICK, 1) !== asked) stuck = true;
  }
  console.log(`${!stuck ? '  ok  ' : ' FAIL '}stepping down never lands between rungs`);
  if (stuck) failed++;

  // a finer grid must offer the fine multipliers rather than the coarse ones
  const fine = ladderFor(BYBIT_BTCUSD_TICK, 0.1);
  const fineOk = fine[0] === 1 && fine.includes(5);
  console.log(`${fineOk ? '  ok  ' : ' FAIL '}a 0.1 grid offers x1 and x5`);
  if (!fineOk) failed++;
}

const cases = [
  // [multiplier, exchangeTick, finestGrid, expectedRow, expectedEffectiveMult, note]
  [10, BYBIT_BTCUSD_TICK, 1, 1, 10, 'owner: tick 10 is a 1.00 row'],
  [20, BYBIT_BTCUSD_TICK, 1, 2, 20, 'owner: tick 20 is a 2.00 row'],
  [100, BYBIT_BTCUSD_TICK, 1, 10, 100, 'tick 100 is a 10.00 row'],
  [50, BYBIT_BTCUSD_TICK, 1, 5, 50, 'tick 50 is a 5.00 row'],
  [25, BYBIT_BTCUSD_TICK, 1, 3, 30, 'x25 wants 2.50 but the $1 grid cannot split it: clamps to 3'],
  [1, BYBIT_BTCUSD_TICK, 1, 1, 10, 'x1 wants 0.10; finest stored is 1, so the readout must say 10'],
  [5, BYBIT_BTCUSD_TICK, 1, 1, 10, 'x5 wants 0.50; same clamp'],
  // with a 0.1 grid backfilled, the fine multipliers land exactly
  [1, BYBIT_BTCUSD_TICK, 0.1, 0.1, 1, 'x1 on a 0.1 grid is exact'],
  [5, BYBIT_BTCUSD_TICK, 0.1, 0.5, 5, 'x5 on a 0.1 grid is exact'],
  // a linear pair quoted in USDT with a 0.01 tick
  [10, 0.01, 0.01, 0.1, 10, 'USDT pair, 0.01 tick, x10 is a 0.10 row'],
];

for (const [mult, tick, grid, wantRow, wantMult, note] of cases) {
  const row = rowHeight(mult, tick, grid);
  const eff = effectiveMult(mult, tick, grid);
  const ok = Math.abs(row - wantRow) < 1e-9 && eff === wantMult;
  if (!ok) failed++;
  console.log(
    `${ok ? '  ok  ' : ' FAIL '}x${String(mult).padEnd(5)}tick ${String(tick).padEnd(6)}` +
    `grid ${String(grid).padEnd(5)}-> row ${String(row).padEnd(6)}(x${eff})   ${note}`,
  );
  if (!ok) console.log(`        expected row ${wantRow} (x${wantMult})`);
}

/* ------------------------------------------------------ and who chose it survives a reload
 *
 * The arithmetic above was never the bug that reached the owner. This was: the tick is saved on
 * the tab, the "a person picked this" flag was not, so a reload restored a chosen tick with the
 * flag cleared and the readable-tick guard raised it on the very next autofit. Set x20 to match
 * another tool, reload, and the chart sits on x100 with nobody having touched it - and the
 * control still says what happened, which is what makes it so hard to chase.
 *
 * A source check rather than a behavioural one, because the state it guards lives in a browser
 * tab: the two facts have to be written together and read together, and this fails the moment one
 * of them is moved without the other. */
const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const contract = [
  ["the tab saves who chose the tick, beside the tick",
    app.includes("t.tick = cfg('chart.tickSize');") && app.includes('t.userTick = S.userTick === true;')],
  ['and reads it back on the way in, rather than clearing it',
    app.includes('S.userTick = t.userTick === true;')],
  ['and the readable-tick guard still stands down for a hand-picked one',
    app.includes('if (S.userTick) return false;')],
];
for (const [label, ok] of contract) {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : ' FAIL '}${label}`);
}

console.log(`\n${cases.length + contract.length} tick cases, ${failed} failing`);
process.exitCode = failed ? 1 : 0;
