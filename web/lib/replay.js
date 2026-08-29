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

/* Speed is a MULTIPLE OF REAL TIME, the way it is on any other tape: 1x means an hour of chart
 * takes an hour, 60x means it takes a minute, 3600x means it takes a second. It used to mean bars
 * per second, so 1x on an hourly chart flicked through an hour of market every second and called
 * that real time - the same number meant sixty different rates on the six timeframes, and none of
 * them was the one it claimed.
 *
 * Rates are a ladder rather than a slider because the useful ones are the round units of time:
 * a minute of market per second, an hour per second, a day per twenty seconds. The top rung is
 * 5000x - past that a bar is gone before it is drawn, and the two rungs above it only existed to
 * make the old bars-per-second numbers look big. */
const SPEEDS = [1, 2, 5, 10, 30, 60, 120, 300, 600, 1800, 3600, 5000];
const MAX_SPEED = 5000;

/* The clock ticks at a fixed rate and the STEP grows with speed, instead of the interval shrinking
 * with it.
 *
 * The old engine did the opposite - setInterval(1000 / speed) with a 30ms floor - so every speed
 * above about 33x produced exactly the same motion. Above one bar per frame there is nothing to
 * see between frames anyway; what changes is how much market time goes past in a second. */
const TICK_MS = 40;

/* The most market time one tick may be credited with. A backgrounded tab is handed a whole
   second or more at once, and at 5000x that would be five thousand bars in one step. */
const MAX_TICK_MS = 250;

/* One clock, so a test can hold it still and the engine cannot drift on a timer's promises. */
const now = () => Date.now();

/* How long one bar covers, in seconds - the other half of the rate. Time bars know it from the
 * timeframe; range, tick and volume bars have no fixed span, so the chart measures one off the
 * loaded window and sends that. The default is a minute so a speed still means something if the
 * chart never says. */
const DEFAULT_BAR_SEC = 60;

const state = {
  on: false,
  index: 0,        // how many bars are revealed
  playing: false,
  speed: 600,      // ten minutes of market a second - about a bar a second on the default 15m
  barSec: DEFAULT_BAR_SEC,
  timer: 0,
  carry: 0,        // fractional bars left over from the last tick, so slow speeds stay honest
  last: 0,         // when the last tick was credited, so the rate follows the clock not the timer
  total: 0,
  onTick: () => {},
};

export const isOn = () => state.on;
export const isPlaying = () => state.playing;
export const speed = () => state.speed;
export const barSeconds = () => state.barSec;
/** Wall-clock seconds one bar takes at the current speed - what the transport prints. */
export const secondsPerBar = () => state.barSec / state.speed;

/** The chart tells the engine how much time a bar covers; the rate is meaningless without it. */
export function setBarSeconds(sec) {
  const n = Number(sec);
  state.barSec = Number.isFinite(n) && n > 0 ? n : DEFAULT_BAR_SEC;
}
export const cursor = () => state.index;
export const total = () => state.total;
/**
 * How far into the NEXT bar the clock has got, 0..1.
 *
 * At any speed slower than a bar a second - which is every honest speed on an hourly chart - the
 * cursor stands still between steps, and a transport whose every part is frozen is one nobody
 * believes is running. This is the part that moves: the scrubber creeps, and playing looks like
 * playing even when the next bar is an hour out.
 */
export const subBar = () => (state.playing ? Math.max(0, Math.min(1, state.carry)) : 0);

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

/** Play at `speed` times real time: one bar every barSec/speed seconds. */
export function play(totalBars) {
  if (!state.on) return;
  if (totalBars) state.total = totalBars;
  stop();
  if (state.index >= state.total) return; // nothing left to reveal; do not start a dead timer
  state.playing = true;
  state.carry = 0;
  state.last = now();
  /* THE PRESS HAS TO LAND IMMEDIATELY.
   *
   * This started the timer and said nothing, so the transport did not repaint until the first bar
   * arrived - a second and a half at the shipped speed, an hour at 1x. Press play, and for that
   * whole time the button still reads play and nothing on the bar moves: the control looks
   * broken, you press it again, and now you have paused a replay you never saw start. A transport
   * that does not answer the press is not a transport. */
  state.onTick();
  state.timer = setInterval(() => {
    /* The REAL elapsed time since the last tick, not the interval we asked for. A timer that
       claims 40ms delivers 45 or 60 under load and every one of those milliseconds would be a
       tape running slow - which is the whole complaint about a speed that says 1x. Measuring the
       clock also survives a backgrounded tab, where the browser throttles the interval to a
       second or more; the elapsed time is capped so coming back from a long sleep resumes rather
       than lurching a thousand bars forward. */
    const t = now();
    const dt = Math.min(Math.max(t - state.last, 0), MAX_TICK_MS);
    state.last = t;
    /* bars this tick = (market seconds elapsed) / (seconds a bar covers). At 1x on an hourly
       chart that is about 1/90000 of a bar per tick, so the cursor sits still for an hour and the
       carry does the counting - which is exactly what 1x has to look like. */
    const want = (state.speed * (dt / 1000)) / state.barSec + state.carry;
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
  state.speed = Math.min(MAX_SPEED, Math.max(SPEEDS[0], n));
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

export { SPEEDS, MAX_SPEED };
