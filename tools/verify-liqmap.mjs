/* THE LIQUIDATION MAP IS THE CHART, and this is the gate that keeps it that way.
 *
 * "It's not the same chart or coordinates as on the other chart. It's not the same template. I
 * meant to use the same template. So it's not some reconstructed bullshit chart with some other
 * coordinate system. Just use the existing one."
 *
 * The map used to be a hand-rolled canvas with its own candles, its own price axis, its own
 * timeframe pills and its own pan and zoom - a second, lesser chart drawing the same market in a
 * coordinate system of its own. It is a DRESS on the real chart now: the ladder is drawn on the
 * price pane by lib/liqmap.js, in the chart's own geometry, and the tab carries the mode.
 *
 * Every rule below is a way that could quietly come undone: a second canvas creeping back, the
 * dress not dressing, the ladder off-screen because the axis was never opened out, or the marks
 * that were removed being drawn again.
 *
 *   node tools/verify-liqmap.mjs
 */
import { readFileSync, existsSync } from 'node:fs';

const app = readFileSync('web/app.js', 'utf8');
const overlay = readFileSync('web/lib/liqmap.js', 'utf8');
const newtab = readFileSync('web/lib/newtab.js', 'utf8');
const settings = readFileSync('web/lib/settings.js', 'utf8');

let bad = 0;
const fail = (m) => { console.error(`  FAIL  ${m}`); bad++; };
const ok = (m) => console.log(`  ok    ${m}`);

/* 1. THERE IS NO SECOND CHART. The whole point: one renderer, one coordinate system. */
for (const gone of ['web/lib/liqmap-view.js', 'web/lib/liqheat.js', 'web/liqmap.css']) {
  if (existsSync(gone)) fail(`${gone} is back - the map is a second chart again`);
}
if (!bad) ok('no second chart: the bespoke canvas, its field engine and its stylesheet are gone');

/* 2. THE DOOR OPENS A CHART. The new-tab row asks for an instrument and hands the picker the
      mode, exactly as the TPO row does; it must not mount a view of its own. */
if (!/handlers\.onInstrument\(\{ liqMode: true/.test(newtab)) {
  fail('the Liquidation map row no longer opens a chart through the instrument picker');
} else ok('the new-tab row opens a chart tab, through the same picker every chart uses');

/* 3. THE MODE IS A PER-TAB FACT, like tpoMode. A mode that lives only in the settings tree
      strips every other tab in the panel the moment one map tab is opened. */
if (!/t\.liqMode = cfg\('liqmap\.chartMode'\) === true;/.test(app)
  || !/if \(t\.liqMode != null\) setV\(S\.settings, 'liqmap\.chartMode'/.test(app)) {
  fail('liqMode is not carried on the tab record in both directions');
} else ok('the mode rides on the tab, so one map tab cannot undress another chart');

/* 3b. AND IT OPENS CLEAN. "It transferred the auto markers when I open a new liquidation heat map
      tab - it shouldn't do that, it should be a fresh one." The indicator toggles live in a
      settings tree the whole panel shares, so a map tab inherited whatever the last chart was
      wearing. The dress stands them down on the way in and gives them back on the way out. */
if (!/indicators: standDownIndicators\(\['liqmap\.show'\]\)/.test(app)
  || !/restoreIndicators\(stash\.indicators\)/.test(app)) {
  fail('the map dress no longer stands the other chart indicators down');
} else ok('a map tab opens clean, and hands the indicators back when it closes');

/* 4. THE DRESS ACTUALLY DRESSES. Turning the mode on has to put the ladder on and open the axis
      out to it - a liquidation ladder runs tens of per cent from price, and the chart pins its
      axis to the candles, so without fitAxis the tab opens on an ordinary chart. */
const dress = app.slice(app.indexOf('function syncLiqMode('));
for (const [re, what] of [
  [/setV\(S\.settings, 'liqmap\.show', true\)/, 'the ladder is switched on'],
  [/setV\(S\.settings, 'liqmap\.fitAxis', true\)/, 'the axis is opened out to reach it'],
  [/setValidated\('chart\.clusterMode', 'Void'\)/, 'the footprint clusters come off'],
]) {
  if (!re.test(dress.slice(0, 2000))) fail(`liq chart mode no longer does one thing: ${what}`);
}
ok('the dress switches the ladder on, opens the axis to it and strips the clusters');

/* 5. AND IT UNDRESSES. The stash is what puts a chart back the way it was found. */
if (!/LIQ_STASH_KEY/.test(app) || !/setValidated\('chart\.clusterMode', stash\.clusterMode\)/.test(dress.slice(0, 3000))) {
  fail('turning the mode off no longer restores the chart it was turned on over');
} else ok('turning it off puts the chart back as it was');

/* 6. NO BUBBLES. The old view plotted realised liquidations as sized discs over the price path -
      "there shouldn't be bubbles on it" - and the overlay must not grow them. */
if (/arc\(|clusterHits|hitMarks/.test(overlay)) {
  fail('the overlay is drawing discs again - no bubbles on the map');
} else ok('no bubbles: the overlay draws levels, never marks over the price path');

/* 7. ONE RENDERER FOR BOTH DATASETS. Resting stops are the same object as a liquidation level
      from price's point of view, so they go through the same paint() rather than a second
      implementation that can drift from it. */
if (!/function paint\(ctx, g, palette, font, o, map, interactive\)/.test(overlay)
  || !/export function renderStops/.test(overlay)
  || !/paint\(ctx, g, palette, font, o, stopsAsMap\(\), false\)/.test(overlay)) {
  fail('stops no longer share the ladder\'s renderer');
} else ok('liquidations and resting stops are drawn by one renderer');

/* 8. AND THE STOPS ARE NEVER CLICKABLE. A stop bucket has no positions behind it; if it wrote
      into the hit list it would steal the pointer from the level at the same price. */
if (!/if \(interactive\) state\.bars/.test(overlay)) {
  fail('the stops pass can write into the hit list - it would steal the pointer from a level');
} else ok('only the liquidation pass is hit-testable');

/* 9. THE CHOICE IS ONE CONTROL, not two overlays that can both be on by accident. */
if (!/source: pick\('Levels from', 'Liquidations', \['Liquidations', 'Resting stops', 'Both'\]/.test(settings)) {
  fail('the Liquidations / Resting stops / Both picker is gone');
} else ok('one control chooses what the ladder is built from');

/* THE LADDER MUST NOT MOVE ON ITS OWN.
 *
 * "It changes size frequently, randomly, without me doing anything - from thick to small", and
 * "it jumps up and down in size when I zoom". Both were geometry that depended on what else
 * happened to be DRAWN: the height took half the gap to the nearest visible neighbour, so a level
 * appearing on the 20s refresh re-sized its neighbours, and the width was scaled against the
 * largest bucket ON SCREEN, so panning one big level out of view widened every other bar. A bar's
 * height is now its own price band and the width denominator comes off the whole map. */
if (/const barH = Math.max\(1, stepPx\)/.test(overlay) && !/rows\[i - 1\]\.y|HALF_MAX/.test(overlay)) {
  ok('a bar is its own price band, not its distance to a neighbour');
} else fail('a bar height depends on its neighbours again - it will move when they do');
if (/function scaleOf\(map\)/.test(overlay) && !/if \(total > peak\) peak = total/.test(overlay)) {
  ok('widths are scaled against the whole map, not the visible peak');
} else fail('the widths are scaled against what is on screen - the ladder will breathe as you pan');
/* AND IT SAYS NOTHING. Every number on this overlay has been removed at his word - first the
   notionals printed on the largest bars, then the off-screen edge chips ("$1.4M -17.9%"). What a
   level holds is what the hover readout answers. */
if (!/drawEdges/.test(overlay) && (overlay.match(/fillText\(/g) || []).length <= 2) {
  ok('the overlay draws no text of its own outside the hover readout');
} else fail('the overlay is printing text on the chart again');

console.log(bad ? `\n${bad} liquidation-map invariant(s) broken` : '\nthe liquidation map is the chart, and stays it');
process.exit(bad ? 1 : 0);
