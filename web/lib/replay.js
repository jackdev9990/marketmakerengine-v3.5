/* Replay: step the chart forward from a chosen bar, as if it were happening now.
 *
 * The whole point is to see what was actually knowable at a moment. So replay does not animate a
 * finished chart - it TRUNCATES it. Bars after the cursor are not dimmed or hidden, they are not
 * given to the renderer at all, because a dimmed future bar still tells you where price went, and
 * anything that leaks the future makes the exercise worthless.
 *
 * That truncation is also why this is a filter over the loaded bars rather than a second data
 * path: everything downstream - CVD, open interest, net longs and shorts, value area, naked POCs,
 * markers, the profile, the volume and trade counts in the status bar - is computed from the bars
 * it is handed, so each becomes correct-as-of-the-cursor for free, with no per-indicator work and
 * no chance of one of them forgetting.
 */

/* Speeds are bars per second, and they are a ladder rather than a slider because the useful ones
 * are orders of magnitude apart: 1x to read a sequence tick by tick, 100x to get through a
 * session, 10000x to cross a week and stop where something happened. */
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256, 500, 1000, 2500, 5000, 10000];

/* The clock ticks at a fixed rate and the STEP grows with speed, instead of the interval shrinking
 * with it.
 *
 * The old engine did the opposite - setInterval(1000 / speed) with a 30ms floor - so every speed
 * above about 33x produced exactly the same motion, and asking for 10000x got you 33x with a
 * different label on the button. Above one bar per frame there is nothing to see between frames
 * anyway; what changes is how much history goes past in a second, which is what the number should
 * have meant all along. */
const TICK_MS = 40;

const state = {
  on: false,
  index: 0,        // how many bars are revealed
  playing: false,
  speed: 1,
  timer: 0,
  carry: 0,        // fractional bars left over from the last tick, so slow speeds stay honest
  total: 0,
  onTick: () => {},
};

export const isOn = () => state.on;
export const isPlaying = () => state.playing;
export const speed = () => state.speed;
export const cursor = () => state.index;
export const total = () => state.total;
/** How far through the run, 0..1 - for a scrubber that knows where it is. */
export const progress = () => (state.total > 1 ? (state.index - 1) / (state.total - 1) : 0);

/**
 * Start at a bar index; everything after it is withheld.
 *
 * Starting AT the end is the one thing that cannot work - there is no future left to reveal, so
 * the first tick of play() finds the cursor already at the end and stops, and replay looks
 * completely dead. It was reachable from the right-click menu with nothing hovered, which
 * defaults to the last bar. Rather than start something that immediately stops, back the cursor
 * up: the run begins where there is a run to watch.
 */
export function start(index, onTick, totalBars) {
  state.on = true;
  const known = Number.isFinite(totalBars) && totalBars > 0;
  state.total = known ? totalBars : Math.max(1, Math.round(index) || 1);
  const wanted = Math.max(1, Math.round(index) || 1);
  /* The guard needs to know how big the window is. Without a total there is nothing to be past,
     so the cursor is taken at face value and visible() learns the size on the first draw. */
  state.index = known && wanted >= state.total
    ? Math.max(1, state.total - Math.min(120, Math.floor(state.total / 2)))
    : wanted;
  state.carry = 0;
  state.onTick = onTick || (() => {});
  stop();
  state.onTick();
}

export function exit() {
  stop();
  state.on = false;
  state.onTick();
}

export function stop() {
  state.playing = false;
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = 0;
  }
}

/** Play at `speed` bars per second. */
export function play(totalBars) {
  if (!state.on) return;
  if (totalBars) state.total = totalBars;
  stop();
  if (state.index >= state.total) return; // nothing left to reveal; do not start a dead timer
  state.playing = true;
  state.carry = 0;
  state.timer = setInterval(() => {
    const want = state.speed * (TICK_MS / 1000) + state.carry;
    const step = Math.floor(want);
    state.carry = want - step;          // a quarter-bar per tick still arrives, four ticks later
    if (step > 0) state.index += step;
    if (state.index >= state.total) {
      state.index = state.total;
      stop();          // reaching the end stops rather than looping: the run is the point
    }
    if (step > 0 || !state.playing) state.onTick();
  }, TICK_MS);
}

export function toggle(totalBars) {
  if (state.playing) {
    stop();
    state.onTick();
  } else {
    play(totalBars);
  }
}

export function setSpeed(v, totalBars) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return;
  state.speed = Math.min(10_000, Math.max(0.25, n));
  if (totalBars) state.total = totalBars;
  state.carry = 0;
  state.onTick();      // the running timer keeps its rhythm; only the step per tick changes
}

export function cycleSpeed(totalBars) {
  const i = SPEEDS.indexOf(state.speed);
  setSpeed(SPEEDS[(i + 1) % SPEEDS.length], totalBars);
}

/** One rung up or down the ladder - what the FF and REW buttons do to the rate. */
export function nudgeSpeed(dir, totalBars) {
  const i = SPEEDS.findIndex((s) => s >= state.speed);
  const at = i < 0 ? SPEEDS.length - 1 : i;
  setSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, at + Math.sign(dir)))], totalBars);
}

export function step(n, totalBars) {
  if (!state.on) return;
  if (totalBars) state.total = totalBars;
  stop();
  state.index = Math.max(1, Math.min(state.total, state.index + n));
  state.carry = 0;
  state.onTick();
}

/** Jump to a position, 0..1 across the loaded window - what a scrubber drags. */
export function seekFraction(f, totalBars) {
  if (!state.on) return;
  if (totalBars) state.total = totalBars;
  const t = Math.max(0, Math.min(1, f));
  stop();
  state.index = Math.max(1, Math.round(1 + t * (state.total - 1)));
  state.carry = 0;
  state.onTick();
}

/** Jump to an absolute bar index - what clicking a bar during replay does. */
export function seek(index, totalBars) {
  if (!state.on) return;
  if (totalBars) state.total = totalBars;
  stop();
  state.index = Math.max(1, Math.min(state.total, Math.round(index)));
  state.carry = 0;
  state.onTick();
}

/** Keep the engine's idea of the window in step with a reload that changed it. */
export function setTotal(totalBars) {
  state.total = Math.max(1, totalBars || 0);
  if (state.index > state.total) state.index = state.total;
}

/**
 * The bars the chart may see. Identity when replay is off, so the normal path costs nothing.
 * Returns the SAME array reference when inactive, which matters because callers compare bars by
 * reference to decide whether to refit the price scale.
 */
export function visible(bars) {
  if (!state.on) return bars;
  if (bars.length !== state.total) state.total = bars.length;  // a reload changed the window
  return bars.slice(0, Math.max(1, Math.min(state.index, bars.length)));
}

export { SPEEDS };
