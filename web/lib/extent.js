/* Extremes over an array, without spreading it onto the call stack.
 *
 * Math.max(...bars.map(b => b.high)) reads fine and works on every array you test with. It passes
 * each argument as a stack slot, so somewhere north of ~100k elements it stops being a maximum and
 * becomes "RangeError: Maximum call stack size exceeded" - and the whole frame dies, which on a
 * canvas is a black screen with no chart at all. That is precisely what happened here: the auto
 * markers group bars into a YEAR, and a year of one-minute bars is half a million of them.
 *
 * The array being small today is not a defence - the grid, the timeframe and the loaded window are
 * all things the user changes at will.
 */

export function maxOf(arr, fn) {
  let m = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = fn ? fn(arr[i], i) : arr[i];
    if (v > m) m = v;
  }
  return m;
}

export function minOf(arr, fn) {
  let m = Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = fn ? fn(arr[i], i) : arr[i];
    if (v < m) m = v;
  }
  return m;
}
