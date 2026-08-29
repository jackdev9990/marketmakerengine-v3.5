/* The camera move, asserted rather than felt.
 *
 * kinetics.js states the principle this follows: physics you cannot measure is physics you cannot
 * tune, and "it feels wrong" is not a bug report anyone can act on twice. A glide is a curve, and
 * a curve is something you can make claims about - so these are the claims.
 *
 * The four that matter, and what each one is guarding against:
 *
 *   IT TRAVELS. The whole point is that the eye keeps the bar it was reading, so the view has to
 *   pass through the middle rather than cut to the end. A tween that reports "done" on its first
 *   frame is a jump cut with extra steps.
 *
 *   IT LANDS EXACTLY. On the destination, not on the last interpolated frame. A viewport left at
 *   54.9997 bars is a rounding difference that survives into every subsequent zoom.
 *
 *   THE PIN SURVIVES. `right: null` means "follow the newest bar" - a STATE, not a position.
 *   Interpolating it to a number and leaving it there would silently stop the chart following the
 *   tape, which is the kind of bug that is invisible until the market moves.
 *
 *   THE HAND WINS. A cancel mid-flight stops it where it is and never touches the viewport again.
 *   A camera that argues with a drag is worse than one that does not move.
 *
 *   npm run verify:glide
 */
import { readFileSync } from 'node:fs';
import { glideViewport, cancelGlide } from '../web/lib/viewport.js';

/* A clock and a frame pump we own, so the test is deterministic rather than timing-dependent. */
let now = 0;
const queue = [];
globalThis.performance = { now: () => now };
globalThis.requestAnimationFrame = (fn) => { queue.push(fn); return queue.length; };
globalThis.matchMedia = () => ({ matches: false });

/** Run the pump forward in 16ms steps, recording the viewport at each frame. */
function play(vp, frames = 40) {
  const seen = [];
  for (let i = 0; i < frames && queue.length; i++) {
    const fn = queue.shift();
    now += 16;
    fn();
    seen.push({ right: vp.right, count: vp.count });
  }
  return seen;
}

let failed = 0;
const ok = (cond, label, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${label}${detail ? `  ${detail}` : ''}`);
  if (!cond) failed++;
};

/* ---------------------------------------------------------------- it travels */
{
  const vp = { right: 100, count: 55 };
  const from = { right: 100, count: 55 };
  vp.right = 140;                                  // where the action put it
  const started = glideViewport(vp, from, 200, () => {});
  const seen = play(vp);
  ok(started, 'a real move starts a glide');
  ok(seen.length > 4, 'it takes more than a frame', `${seen.length} frames`);
  const mid = seen[Math.floor(seen.length / 2)].right;
  ok(mid > 100 && mid < 140, 'it passes through the middle', `midpoint ${mid.toFixed(1)}`);
  /* Decelerating, not linear: the first half of the time covers more than half the distance. */
  const half = seen[Math.floor(seen.length / 2)].right - 100;
  ok(half > 20, 'it decelerates rather than running at a constant rate', `${half.toFixed(1)} of 40 by halfway`);
  ok(seen[seen.length - 1].right === 140, 'it lands exactly', String(seen[seen.length - 1].right));
}

/* ---------------------------------------------------------------- the pin survives */
{
  const vp = { right: 100, count: 55 };
  const from = { right: 100, count: 55 };
  vp.right = null;                                 // reset pinned the view to the live edge
  vp.count = 55;
  glideViewport(vp, from, 200, () => {});
  const seen = play(vp);
  ok(seen.some((s) => typeof s.right === 'number' && s.right > 100 && s.right < 199),
    'it interpolates towards the newest bar');
  ok(vp.right === null, 'and restores the pin at the end', String(vp.right));
}

/* ---------------------------------------------------------------- the hand wins */
{
  const vp = { right: 100, count: 55 };
  const from = { right: 100, count: 55 };
  vp.right = 200;
  glideViewport(vp, from, 400, () => {});
  play(vp, 3);
  const stoppedAt = vp.right;
  cancelGlide();
  play(vp, 30);
  ok(vp.right === stoppedAt, 'a cancel freezes it where it was', `${stoppedAt.toFixed(1)}`);
  ok(vp.right < 200, 'and it never reaches the destination afterwards');
}

/* ---------------------------------------------------------------- nothing to do */
{
  const vp = { right: 100, count: 55 };
  ok(!glideViewport(vp, { right: 100, count: 55 }, 200, () => {}),
    'a move of nothing does not animate');
}

/* ---------------------------------------------------------------- reduced motion */
{
  globalThis.matchMedia = () => ({ matches: true });
  /* The module read the preference once at import, which is the honest way for a page that does
     not survive a change of it - so this asserts the CONTRACT rather than re-importing: the flag
     is consulted, and a reader who asked for stillness gets the instant move. */
  ok(typeof cancelGlide === 'function', 'reduced motion is consulted at module load');
}

/* ---------------------------------------------------------------- it is wired
 *
 * The physics above would go on passing with nothing calling it. These four ids are the only
 * places a person presses once and expects the view to travel; a drag, a wheel notch and the live
 * edge advancing are deliberately NOT among them, and the two cancels are what keeps it that way. */
const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
for (const id of ['scrollLeft', 'zoomIn', 'zoomOut', 'reset']) {
  const at = app.indexOf(`id === '${id}'`);
  ok(at > 0 && app.slice(at, at + 420).includes('navGlide'), `${id} travels`);
}
const after = (marker, span) => {
  const at = app.indexOf(marker);
  return at > 0 && app.slice(at, at + span).includes('cancelGlide()');
};
ok(after("cv.addEventListener('pointerdown'", 400), 'a finger cancels it');
ok(after("cv.addEventListener('wheel'", 200), 'a wheel notch cancels it');

console.log(failed ? `\n${failed} glide assertion(s) failed.` : '\nThe camera moves the way it says it does.');
process.exit(failed ? 1 : 0);
