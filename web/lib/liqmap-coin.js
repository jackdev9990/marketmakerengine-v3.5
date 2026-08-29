/* WHICH COIN THE LIQUIDATION MAP IS ON, in a module of its own.
 *
 * Two lines of state that exist so a map tab dragged into the shell's grid arrives on the market
 * it was showing rather than on the default. app.js reads it, liqmap-view.js sets it.
 *
 * It lived in liqmap-view.js, which is 113 KB and pulls the heat field and the snapshot writer in
 * behind it - 131 KB in all. One `import { liqmapCoin }` for a getter that returns a string put
 * every byte of that on the critical path of a chart that has never opened the map, on a phone,
 * before the first bar could be drawn. A value that two modules share belongs to neither of them.
 */

let coin = null;

/** The market the open map is on, or null when no map is open. */
export function liqmapCoin() {
  return coin;
}

/** Set by the view as it opens, mounts a new market, or closes. */
export function setLiqmapCoin(next) {
  coin = next || null;
}
