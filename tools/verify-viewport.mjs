/* Viewport: panning, zooming and the right-hand overscroll.
 *
 * "I cannot move to the right, it is like locked" was a real defect: the newest bar was welded to
 * the right edge, so there was nowhere to push price to and the chart could never be centred.
 * These cases pin the behaviour that fixes it.
 *
 *   node tools/verify-viewport.mjs
 */
import { createViewport, range, pan, clamp, zoom } from '../web/lib/viewport.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const TOTAL = 500;
const fresh = (count = 50) => {
  const vp = createViewport({ count });
  vp.count = count;
  return vp;
};

// pinned to live by default
let vp = fresh();
let r = range(vp, TOTAL);
check('a fresh viewport ends on the newest bar', r.to === TOTAL - 1);

// panning LEFT walks back through history
vp = fresh();
pan(vp, TOTAL, -10);
r = range(vp, TOTAL);
check('panning left moves the window back', r.to === TOTAL - 11, `to = ${r.to}`);

// panning RIGHT past the end must leave blank space, not refuse
vp = fresh();
pan(vp, TOTAL, 20);
r = range(vp, TOTAL);
check('panning right past the newest bar is allowed', vp.right !== null && vp.right > TOTAL - 1,
  `vp.right = ${vp.right}`);
check('the slice still stops at the last real bar', r.to === TOTAL - 1, `to = ${r.to}`);
check('the window is short by the overscrolled amount, leaving blank space',
  r.to - r.from + 1 < r.count, `${r.to - r.from + 1} bars in a window of ${r.count}`);

// the wall is GONE (owner: "wont let me scroll the chart unlimited in future"): the allowance
// is unbounded, so an enormous push just keeps going - the blank is background plus the
// extrapolated time axis, and Now / the live lock always walk the view home
vp = fresh(50);
pan(vp, TOTAL, 9999);
check('overscroll is unbounded - a huge push lands exactly where it was sent',
  vp.right === TOTAL - 1 + 9999, `vp.right = ${vp.right}`);

// sub-bar drags must accumulate rather than being rounded away
vp = fresh();
pan(vp, TOTAL, -0.3);
pan(vp, TOTAL, -0.3);
pan(vp, TOTAL, -0.3);
check('three sub-bar pans add up to a whole bar', Math.abs(vp.right - (TOTAL - 1 - 0.9)) < 1e-9,
  `vp.right = ${vp.right}`);

/* Panning NEVER re-pins to the live edge, however close it lands.
 *
 * clamp() runs on every live message, so while it re-pinned on proximity a pan that ended near
 * the newest bar was silently converted to "follow live" by the next tick a fraction of a second
 * later - and every subsequent drag was undone the same way. Following live is a decision, not a
 * coincidence of arithmetic. */
vp = fresh();
pan(vp, TOTAL, -5);
pan(vp, TOTAL, 5);
check('returning to the newest bar does NOT silently re-pin', vp.right !== null,
  'clamp re-pinned on proximity, which welds the view to the live edge');

vp = fresh();
pan(vp, TOTAL, -5);
pan(vp, TOTAL, 4);
check('stopping short of the edge stays unpinned', vp.right !== null);

// and repeated clamping - which is what the live feed does - must not drift it into a pin
vp = fresh();
pan(vp, TOTAL, -1);
for (let i = 0; i < 50; i++) clamp(vp, TOTAL);
check('repeated clamping never converts a pan into a pin', vp.right !== null,
  `vp.right = ${vp.right} after 50 clamps`);

// zoom keeps the window inside the data
vp = fresh();
zoom(vp, TOTAL, 0.5, 1);
r = range(vp, TOTAL);
check('zooming in keeps from >= 0', r.from >= 0, `from = ${r.from}`);
check('zooming in keeps to <= last', r.to <= TOTAL - 1, `to = ${r.to}`);

// a viewport pointing beyond a SHRUNK dataset must recover rather than render nothing
vp = fresh();
pan(vp, TOTAL, -400);
clamp(vp, 60);
r = range(vp, 60);
check('clamping to a smaller dataset yields a valid window',
  r.from >= 0 && r.to <= 59 && r.to >= r.from, `from ${r.from} to ${r.to}`);

console.log(`\n${failed ? failed + ' FAILING' : 'all viewport checks pass'}`);
process.exitCode = failed ? 1 : 0;
