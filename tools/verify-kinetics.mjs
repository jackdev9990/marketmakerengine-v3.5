/* Touch physics, measured.
 *
 * "It feels wrong" is not a bug report anyone can act on twice, so the feel is expressed as curves
 * and the curves are asserted. A glide has a shape; an edge has a resistance profile; a pinch has
 * an anchor. All three are arithmetic, and arithmetic can be checked.
 *
 *   node tools/verify-kinetics.mjs
 */

import {
  velocityOf, glideDistance, rubber, unrubber, startGlide, pinchAnchor, startSpring,
  DECAY, STOP, SPRING_SNAP,
} from '../web/lib/kinetics.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* ------------------------------------------------------------------ velocity */

const flick = [];
for (let t = 0; t <= 120; t += 16) flick.push({ x: t * 2, y: 0, t });
check('a steady flick reports its speed', Math.abs(velocityOf(flick).vx - 2) < 0.01,
  velocityOf(flick).vx.toFixed(3));

/* The case that matters: a long drag that STOPS before release. Averaging the whole gesture would
   fling the chart away from a finger that was deliberately holding still, which is the single most
   annoying thing a kinetic scroller can do. */
const held = [];
for (let t = 0; t <= 900; t += 16) held.push({ x: t <= 400 ? t * 2 : 800, y: 0, t });
check('a drag that stops before release does not fling', Math.abs(velocityOf(held).vx) < 0.01,
  velocityOf(held).vx.toFixed(4));

check('a single sample has no velocity', velocityOf([{ x: 0, y: 0, t: 0 }]).vx === 0);
check('no samples has no velocity', velocityOf([]).vx === 0);
check('samples at the same instant do not divide by zero',
  Number.isFinite(velocityOf([{ x: 0, y: 0, t: 5 }, { x: 9, y: 0, t: 5 }]).vx));

/* ------------------------------------------------------------------- the glide */

check('a faster flick travels further', glideDistance(3) > glideDistance(1));
check('a flick below the stop threshold does not travel', glideDistance(STOP / 2) === 0);
check('the glide distance is the geometric sum',
  Math.abs(glideDistance(2) - 2 / (1 - DECAY)) < 1e-9);

/* Simulated frames, so the curve can be inspected rather than felt. */
function runGlide(vx, { frames = 400, stepMs = 16, take = () => true } = {}) {
  let t = 0;
  const queue = [];
  const moves = [];
  const g = startGlide({
    vx,
    step: (dx) => { moves.push(dx); return take(dx); },
    now: () => t,
    raf: (fn) => { queue.push(fn); return queue.length; },
    cancel: () => {},
  });
  for (let i = 0; i < frames && queue.length; i++) {
    const fn = queue.shift();
    t += stepMs;
    fn();
  }
  return { moves, total: moves.reduce((a, b) => a + b, 0), running: g.running };
}

const g1 = runGlide(2);
check('a glide moves and then stops', g1.moves.length > 5 && !g1.running,
  `${g1.moves.length} frames`);
check('every frame moves less than the one before',
  g1.moves.every((m, i) => i === 0 || Math.abs(m) <= Math.abs(g1.moves[i - 1]) + 1e-9));
check('the glide travels roughly its predicted distance',
  Math.abs(g1.total - glideDistance(2)) / glideDistance(2) < 0.06,
  `travelled ${g1.total.toFixed(0)} against ${glideDistance(2).toFixed(0)} predicted`);

/* A glide that runs into the end of the data must stop, not keep spending velocity on nothing. */
const g2 = runGlide(3, { take: (dx) => (dx < 20) });
check('a glide stops when the chart refuses to move', !g2.running && g2.moves.length < 60,
  `${g2.moves.length} frames`);

/* A backgrounded tab hands back an enormous dt. Without a cap the first frame after teleports the
   chart to somewhere nobody asked for. */
const g3 = runGlide(2, { frames: 3, stepMs: 5000 });
check('a huge frame gap does not teleport the chart', Math.abs(g3.moves[0]) <= 2 * 64 + 1,
  `first frame moved ${g3.moves[0]?.toFixed(0)}px`);

check('a flick too slow to matter never starts', !runGlide(STOP / 2).running);

/* ---------------------------------------------------------------- rubber band */

const DIM = 400;
check('no overshoot, no displacement', rubber(0, DIM) === 0);
check('a small pull moves nearly one for one', rubber(10, DIM) > 4.5 && rubber(10, DIM) < 10);
check('resistance grows with distance',
  rubber(200, DIM) - rubber(190, DIM) < rubber(20, DIM) - rubber(10, DIM));
check('the band approaches a limit rather than reaching one',
  rubber(1e6, DIM) < RUBBER_LIMIT(DIM) + 1 && rubber(1e6, DIM) > RUBBER_LIMIT(DIM) - 1,
  `${rubber(1e6, DIM).toFixed(1)} against a limit of ${RUBBER_LIMIT(DIM).toFixed(1)}`);
function RUBBER_LIMIT(d) { return d; }   // c*d*x/(d + c*x) -> d as x -> infinity

check('pulling the other way is symmetric', rubber(-60, DIM) === -rubber(60, DIM));

/* The inverse has to round-trip, or the spring-back starts from somewhere other than where the
   content looks like it is. */
for (const over of [5, 40, 150]) {
  const shown = rubber(over, DIM);
  check(`rubber round-trips at ${over}px`, Math.abs(unrubber(shown, DIM) - over) < 0.01,
    `${over} -> ${shown.toFixed(2)} -> ${unrubber(shown, DIM).toFixed(2)}`);
}

/* ------------------------------------------------------------------ the pinch */

check('a pinch anchors between the fingers',
  Math.abs(pinchAnchor({ x: 100 }, { x: 300 }, 0, 400) - 0.5) < 1e-9);
check('the anchor accounts for the plot offset',
  Math.abs(pinchAnchor({ x: 140 }, { x: 340 }, 40, 400) - 0.5) < 1e-9);
check('an anchor off the left clamps to 0', pinchAnchor({ x: -500 }, { x: -400 }, 0, 400) === 0);
check('an anchor off the right clamps to 1', pinchAnchor({ x: 900 }, { x: 950 }, 0, 400) === 1);
check('a zero-width plot does not divide by zero',
  Number.isFinite(pinchAnchor({ x: 1 }, { x: 2 }, 0, 0)));

/* ------------------------------------------------------------------ the spring */

function runSpring(from, frames = 500) {
  let t = 0;
  const queue = [];
  const seen = [];
  const sp = startSpring({
    from,
    step: (v) => seen.push(v),
    now: () => t,
    raf: (fn) => { queue.push(fn); return queue.length; },
    cancel: () => {},
  });
  for (let i = 0; i < frames && queue.length; i++) { const fn = queue.shift(); t += 16; fn(); }
  return { seen, running: sp.running };
}

const sp = runSpring(120);
check('the spring returns and stops', !sp.running && sp.seen.length > 3, `${sp.seen.length} frames`);
check('it ARRIVES at zero rather than approaching it',
  sp.seen[sp.seen.length - 1] === 0, String(sp.seen[sp.seen.length - 1]));
check('it moves toward zero the whole way',
  sp.seen.every((v, i) => i === 0 || Math.abs(v) <= Math.abs(sp.seen[i - 1]) + 1e-9));
check('a negative overshoot returns from the other side',
  runSpring(-120).seen.every((v) => v <= 0));
/* An overshoot already inside the snap distance must settle immediately rather than schedule a
   frame to travel a third of a pixel - that is the creep that reads as broken. */
const tiny = runSpring(SPRING_SNAP / 2);
check('an overshoot inside the snap settles at once', !tiny.running && tiny.seen[0] === 0);

console.log(`\n${failed ? failed + ' FAILING' : 'all kinetics checks pass'}`);
process.exitCode = failed ? 1 : 0;
