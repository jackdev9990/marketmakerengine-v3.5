/* Replay: step the chart forward from a chosen bar, as if it were happening now.
 *
 * The whole point is to see what was actually knowable at a moment. So replay does not animate a
 * finished chart - it TRUNCATES it. Bars after the cursor are not dimmed or hidden, they are not
 * given to the renderer at all, because a dimmed future bar still tells you where price went, and
 * anything that leaks the future makes the exercise worthless.
 *
 * That truncation is also why this is a filter over the loaded bars rather than a second data
 * path: everything downstream - value area, CVD, naked POCs, markers, the profile - is computed
 * from the bars it is handed, so each of them becomes correct-as-of-the-cursor for free, with no
 * per-indicator work and no chance of one of them forgetting.
 */

const SPEEDS = [0.5, 1, 2, 4, 8, 16];

const state = {
  on: false,
  index: 0,      // how many bars are revealed
  playing: false,
  speed: 1,
  timer: 0,
  onTick: () => {},
};

export const isOn = () => state.on;
export const isPlaying = () => state.playing;
export const speed = () => state.speed;
export const cursor = () => state.index;

/** Start at a bar index; everything after it is withheld. */
export function start(index, onTick) {
  state.on = true;
  state.index = Math.max(1, index);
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

/**
 * Play at `speed` bars per second.
 *
 * The interval is recreated when the speed changes rather than scaled inside the tick, so a speed
 * change takes effect on the next bar instead of after the current long interval finishes.
 */
export function play(total) {
  if (!state.on) return;
  stop();
  state.playing = true;
  state.timer = setInterval(() => {
    if (state.index >= total) {
      stop();          // reaching the end stops rather than looping: the run is the point
      state.onTick();
      return;
    }
    state.index++;
    state.onTick();
  }, Math.max(30, 1000 / state.speed));
}

export function toggle(total) {
  if (state.playing) {
    stop();
    state.onTick();
  } else {
    play(total);
  }
}

export function setSpeed(v, total) {
  state.speed = v;
  if (state.playing) play(total); // restart so the new rate applies immediately
  state.onTick();
}

export function cycleSpeed(total) {
  const i = SPEEDS.indexOf(state.speed);
  setSpeed(SPEEDS[(i + 1) % SPEEDS.length], total);
}

export function step(n, total) {
  if (!state.on) return;
  stop();
  state.index = Math.max(1, Math.min(total, state.index + n));
  state.onTick();
}

/**
 * The bars the chart may see. Identity when replay is off, so the normal path costs nothing.
 * Returns the SAME array reference when inactive, which matters because callers compare bars by
 * reference to decide whether to refit the price scale.
 */
export function visible(bars) {
  if (!state.on) return bars;
  return bars.slice(0, Math.max(1, Math.min(state.index, bars.length)));
}

export { SPEEDS };
