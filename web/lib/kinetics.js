/* Touch physics: momentum, rubber-banding, and where a pinch is anchored.
 *
 * What makes a chart feel good in the hand is not the frame rate. It is that a flick keeps
 * travelling and slows down the way a heavy object slows down, that the end of the data resists
 * rather than stops dead, and that a pinch magnifies the point BETWEEN YOUR FINGERS rather than
 * some corner the code found convenient. Ours did none of the three: motion stopped the instant a
 * finger lifted, the edge was a wall, and a pinch zoomed about the right edge.
 *
 * The numbers here are not taste. They are the ones that make a glide read as inertia rather than
 * as an animation. The first pass shipped 0.9985/ms, which integrates to 666x the release speed:
 * an ordinary flick of 2px/ms coasted THIRTEEN HUNDRED pixels, most of a screen, long after the
 * hand had stopped. That is not momentum, that is ice - and it is the one thing the reference
 * tools do not do. Momentum is also TOUCH physics: a mouse has no mass, so a mouse drag ends where
 * the button came up and nowhere else. Both corrections are applied, here and at the call site.
 *
 * Kept as pure functions over explicit state so the feel can be MEASURED - a glide is a curve, and
 * a curve is something you can assert about. Physics you cannot measure is physics you cannot
 * tune, and "it feels wrong" is not a bug report anyone can act on twice.
 */

/* Velocity decay per millisecond. Applied as pow(DECAY, dt) rather than per frame, so a dropped
 * frame slows the glide by the right amount instead of by one frame's worth.
 *
 * 0.995 integrates to 200x the release speed, so the same 2px/ms flick travels ~400px - about one
 * screen - and is visibly finished inside 600ms. Anything closer to 1 and the chart keeps sailing
 * after you have let go, which reads as the chart deciding where to stop rather than you. */
export const DECAY = 0.995;

/* Below this the glide is done. In pixels per millisecond: 0.02 is about one pixel every three
 * frames, which is motion nobody can see and everybody can feel as a chart that will not settle. */
export const STOP = 0.02;

/* How far past the end the chart may be dragged, as a fraction of the axis. Beyond this the
 * resistance is effectively total, which is what makes a wall feel like a limit rather than a bug. */
export const RUBBER_C = 0.55;

/**
 * Velocity from recent pointer samples, in pixels per millisecond.
 *
 * Only the last `windowMs` are used. A drag that wandered for two seconds and then stopped dead
 * before release has a large average velocity and zero real one, and averaging the whole gesture
 * would fling the chart away from a finger that was deliberately holding still.
 *
 * @param {{x:number,y:number,t:number}[]} samples  oldest first
 */
export function velocityOf(samples, windowMs = 90) {
  if (!samples || samples.length < 2) return { vx: 0, vy: 0 };
  const last = samples[samples.length - 1];
  let first = samples[0];
  for (let i = samples.length - 1; i >= 0; i--) {
    if (last.t - samples[i].t <= windowMs) first = samples[i];
    else break;
  }
  const dt = last.t - first.t;
  if (dt <= 0) return { vx: 0, vy: 0 };
  return { vx: (last.x - first.x) / dt, vy: (last.y - first.y) / dt };
}

/**
 * How far a glide at `v` will travel before it stops, in pixels.
 *
 * The sum of a geometric series, which is what a decaying velocity integrates to. Useful for
 * deciding whether a flick is worth starting at all, and for testing that the curve is the shape
 * it claims to be rather than merely monotonic.
 */
export function glideDistance(v) {
  if (Math.abs(v) <= STOP) return 0;
  return v / (1 - DECAY);
}

/**
 * The displacement actually applied when dragging past a limit.
 *
 * Apple's formula, and it is worth understanding rather than copying: the further past the end you
 * pull, the smaller the share of your movement that lands, approaching a hard stop asymptotically
 * instead of arriving at one. A linear clamp gives you a wall - your finger keeps moving and the
 * content does not, which reads as dropped input. This gives you resistance, which reads as an
 * edge.
 *
 * @param {number} over  raw overshoot past the limit, in pixels
 * @param {number} dim   the axis length, in pixels
 */
export function rubber(over, dim) {
  if (!over) return 0;
  const sign = over < 0 ? -1 : 1;
  const x = Math.abs(over);
  const d = Math.max(1, dim);
  return sign * ((x * RUBBER_C * d) / (d + RUBBER_C * x));
}

/** The inverse: what raw overshoot produced this displacement. Needed to convert a resisted
 *  position back into the gesture that made it, so the spring returns from where it looks. */
export function unrubber(shown, dim) {
  if (!shown) return 0;
  const sign = shown < 0 ? -1 : 1;
  const y = Math.abs(shown);
  const d = Math.max(1, dim);
  const denom = RUBBER_C * d - RUBBER_C * y;
  if (denom <= 0) return sign * Infinity;
  return sign * ((y * d) / denom);
}

/**
 * A running glide.
 *
 * `step` is called with the pixels to move THIS frame, and returns whether the chart could take
 * them: a glide that has run into the end of the data should stop rather than keep spending
 * velocity on nothing. Returns a handle whose `stop()` is idempotent, because the first thing any
 * new touch must do is cancel the old glide, and touches arrive in pairs.
 */
export function startGlide({ vx = 0, vy = 0, step, onDone, now = () => performance.now(),
  raf = (fn) => requestAnimationFrame(fn), cancel = (id) => cancelAnimationFrame(id) }) {
  let ax = vx;
  let ay = vy;
  let last = now();
  let id = 0;
  let alive = true;

  const stop = () => {
    if (!alive) return;
    alive = false;
    if (id) cancel(id);
    id = 0;
    if (onDone) onDone();
  };

  if (Math.abs(ax) < STOP && Math.abs(ay) < STOP) {
    alive = false;
    return { stop: () => {}, get running() { return false; } };
  }

  const frame = () => {
    if (!alive) return;
    const t = now();
    const dt = Math.min(64, Math.max(1, t - last));   // a backgrounded tab must not teleport
    last = t;
    const k = DECAY ** dt;
    const dx = ax * dt;
    const dy = ay * dt;
    ax *= k;
    ay *= k;
    const took = step(dx, dy);
    if (took === false || (Math.abs(ax) < STOP && Math.abs(ay) < STOP)) return stop();
    id = raf(frame);
  };
  id = raf(frame);

  return { stop, get running() { return alive; } };
}

/**
 * Where a pinch is anchored, as a fraction across the plot.
 *
 * The midpoint between the two fingers. Anchoring anywhere else - the centre of the screen, the
 * right edge - means the thing you are pinching slides out from under your fingers while you
 * pinch it, which is the difference between magnifying a chart and arguing with one.
 */
export function pinchAnchor(a, b, left, width) {
  if (!(width > 0)) return 1;
  const mid = (a.x + b.x) / 2;
  return Math.max(0, Math.min(1, (mid - left) / width));
}

/**
 * Ease a value back to zero, which is how an overshoot returns.
 *
 * A spring rather than a decay: a glide is losing energy and may stop anywhere, but an overshoot
 * has somewhere it MUST end up, and it has to arrive rather than approach. So this eases by a
 * fixed proportion per millisecond and snaps the last fraction of a pixel - a band that settles
 * asymptotically never settles, and a chart that is still creeping half a pixel a second after
 * you let go reads as broken in a way that is hard to name and impossible to ignore.
 */
export const SPRING = 0.986;    // per millisecond
export const SPRING_SNAP = 0.35;

export function startSpring({ from, step, onDone, now = () => performance.now(),
  raf = (fn) => requestAnimationFrame(fn), cancel = (id) => cancelAnimationFrame(id) }) {
  let v = from;
  let last = now();
  let id = 0;
  let alive = true;

  const stop = () => {
    if (!alive) return;
    alive = false;
    if (id) cancel(id);
    id = 0;
    if (onDone) onDone();
  };

  if (Math.abs(v) < SPRING_SNAP) {
    step(0);
    return { stop: () => {}, get running() { return false; } };
  }

  const frame = () => {
    if (!alive) return;
    const t = now();
    const dt = Math.min(64, Math.max(1, t - last));
    last = t;
    v *= SPRING ** dt;
    if (Math.abs(v) < SPRING_SNAP) {
      step(0);          // arrive exactly, rather than approach forever
      return stop();
    }
    step(v);
    id = raf(frame);
  };
  id = raf(frame);

  return { stop, get running() { return alive; } };
}
