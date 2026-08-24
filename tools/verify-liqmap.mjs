/* THE LIQUIDATION MAP'S OWN INVARIANTS.
 *
 * Every rule here is one that broke once, silently, in a way no other check in this repo could
 * see: the picture still drew, the numbers were finite, the module graph loaded, and the thing on
 * screen was wrong or unusable. They are asserted against the SOURCE because the geometry they
 * describe lives inside a mount closure - there is nothing to import and call.
 *
 *   node tools/verify-liqmap.mjs
 */

import { readFileSync } from 'node:fs';

const view = readFileSync('web/lib/liqmap-view.js', 'utf8');
const css = readFileSync('web/windows.css', 'utf8');

let bad = 0;
const fail = (m) => { console.error(`  ${m}`); bad++; };
const ok = (m) => console.log(`  ok  ${m}`);

/* 1. THE TARGET IS THE BAND, NOT THE INK.
 *
 * Bars are capped at a few pixels so a level reads as a line rather than a slab. The hit test used
 * the bar's height, so capping the ink also capped the target: a level needed a three-pixel-
 * accurate pointer, and the readout card simply stopped appearing. Nothing threw, and the picture
 * looked better than it had. */
if (/bestD = g\.barH \/ 2/.test(view)) {
  fail('bandAt() is testing against the drawn bar again - thinner bars would mean an unhittable level');
} else if (!/bandPx.*: g\.barH\) \/ 2/.test(view.replace(/\n/g, ' '))) {
  fail('bandAt() no longer measures the bucket band - the hit test and the click rule can disagree');
} else ok('the hover target is the bucket band, not the bar drawn inside it');

/* 2. A BAR NEVER OUTGROWS ITS BAND. The cap makes it a line; the band is what the bucket actually
   covers, so a bar wider than its band would overlap its neighbour and invent a wall. */
const cap = Number(/const MAX_BAR_PX = (\d+);/.exec(view)?.[1]);
if (!(cap > 0 && cap <= 6)) fail(`MAX_BAR_PX is ${cap} - back to slabs`);
else if (!/Math\.min\(bandPx, MAX_BAR_PX\)/.test(view)) fail('the bar is no longer clamped to its band');
else ok(`a level draws at most ${cap}px and never wider than its own band`);

/* 3. THE SHARE CROP IS THE BAND'S HEIGHT.
 *
 * The controls and the readout are DOM, so the canvas underneath them is blank; the crop has to be
 * the band or every posted image carries a strip of nothing along its top. It was a stale constant
 * for as long as the chrome had been different. */
if (!/cropTop: WALL_HEAD/.test(view)) {
  fail('the share crop is not tied to the chrome band - images will carry blank canvas or lose a level');
} else ok('the shared image crops exactly the chrome band');

/* 4. THE READOUT IS CHROME, NOT PAINT. Drawn on the canvas it collided with the controls above it
   and read as debug output; in the band it lines up with everything else. */
if (!/const legend = el\('div', 'lv-legend'\)/.test(view)) fail('the OHLC readout is no longer part of the toolbar');
else if (/legendFits/.test(view)) fail('the canvas legend is back - two readouts will disagree');
else ok('the OHLC readout is DOM in the toolbar band');
if (!/\.lv-toprow \{[^}]*background: var\(--panel\)/.test(css.replace(/\n/g, ' ').replace(/\s+/g, ' '))) {
  fail('the toolbar band lost its ground - it is a floating plate again');
} else ok('the toolbar is a band carrying the frame ground');

/* 5. THE HITS ARE THE EVENTS THAT MATTERED. With the feed's coverage fixed, every four-figure
   liquidation drawn at equal weight turns the layer into a trail of dots along the candles. */
const floor = Number(/const HIT_MIN_USD = ([\d_]+);/.exec(view)?.[1]?.replace(/_/g, ''));
const marks = Number(/const MAX_MARKS = (\d+);/.exec(view)?.[1]);
if (!(floor >= 10_000)) fail(`HIT_MIN_USD is ${floor} - the layer will swarm`);
else if (!(marks > 0 && marks <= 200)) fail(`MAX_MARKS is ${marks}`);
else ok(`hits are the ${marks} loudest at or above $${floor / 1000}K`);

/* 6. THE LADDER SUMS THE SIDE THAT DIRECTION WOULD TAKE OUT. A short liquidates on the way UP and
   a long on the way DOWN; swapping the columns is a plausible-looking table that is exactly
   backwards, and nothing on screen would say so. */
if (!/ladderBlock\('If price moves', m\.buckets, m\.mark,\s*'shortNotional', 'longNotional'/.test(view.replace(/\n\s*/g, ' '))) {
  fail('the liquidations ladder no longer puts shorts above the mark and longs below');
} else ok('the ladder reads up-shorts, down-longs');
if (!/b\.price > mark && b\.price <= mark \* \(1 \+ pct\)/.test(view)) {
  fail('the ladder is not cumulative from the mark');
} else ok('the ladder is cumulative from the mark');

/* 7. ONE MONEY GRAMMAR. The panel printed "$778k" beside "$95.39M" in one column. */
if (/\}k`/.test(view) || /\$\{Math\.round\(v \/ 1e3\)\}k/.test(view)) {
  fail('the map is formatting thousands its own way again');
} else ok('money follows the product grammar: two decimals, capital unit');

if (bad) {
  console.error(`\nverify:liqmap - ${bad} problem${bad === 1 ? '' : 's'}\n`);
  process.exit(1);
}
console.log('\nall liquidation-map checks pass');
