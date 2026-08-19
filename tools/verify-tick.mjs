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

let failed = 0;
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

console.log(`\n${cases.length} tick cases, ${failed} failing`);
process.exitCode = failed ? 1 : 0;
