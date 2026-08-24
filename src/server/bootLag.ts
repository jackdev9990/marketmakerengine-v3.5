/* What is holding the event loop while this server starts.
 *
 * WHY IT EXISTS. A deploy's settle check found the API answering nothing for fifteen seconds at a
 * time, roughly a minute after the restart, while the same endpoint served in one millisecond for
 * every one of ninety samples afterwards. So the stall is real, it is confined to boot, and from
 * outside the process there is no way at all to tell which of the dozen things that start inside
 * listen() is doing it - they all log that they FINISHED, none of them logs what it cost.
 *
 * This is one process. Anything synchronous in it - a day file parsed, a directory walked, ten
 * thousand prints replayed into an accumulator - is time nobody can be served in, and the tools
 * that would show you this on a desktop are not there on a box you reach by ssh at four in the
 * morning. Two cheap measurements, printed rather than collected:
 *
 *   step()  - what a named piece of boot work cost, when it cost enough to matter.
 *   watch() - drift on a timer that should fire every 250ms, which catches the async work that
 *             step() cannot see, and names the two boot steps it happened between.
 *
 * Both go quiet on their own: the watcher stops after the boot window, and neither prints anything
 * on a boot with nothing to report. A diagnostic that shouts on healthy runs gets muted.
 *
 * WHAT WAS TRIED NEXT AND MUST NOT BE TRIED AGAIN THIS WAY.
 *
 * These two narrow a stall to "after this step, this many seconds in" and then stop being useful,
 * because the blocker is usually a callback rather than a boot step. The obvious next move is
 * async_hooks: time every before/after pair, keep the longest, and capture a creation stack so the
 * line that scheduled it is named. It works, on a laptop.
 *
 * On this box it took production down. The init hook runs for EVERY async resource, and this server
 * creates promises continuously across fourteen live feeds - so capturing `new Error().stack` for
 * the PROMISE type meant building and splitting a stack trace thousands of times a second. The
 * process reached its 520MB heap ceiling and died with a V8 OOM, three times in a row, and the site
 * answered 502 for about five minutes at half past five in the morning. A diagnostic that changes
 * what it is measuring is not a diagnostic, and this one killed the patient.
 *
 * If it is wanted again: no stack capture at all (type alone is most of the answer), never for
 * PROMISE, behind an env flag that is off by default, and measured on a box with headroom first.
 * The cheaper route is a step() around the suspect, which costs nothing and cannot do this.
 */

const SLOW_STEP_MS = 200;
const SLOW_LAG_MS = 400;
const WATCH_MS = 180_000;
const TICK_MS = 250;

let lastStep = 'listen';
const t0 = Date.now();
const since = () => `${((Date.now() - t0) / 1000).toFixed(1)}s in`;
/* The heap goes on every line. A stall on a small box is almost always one of two things -
   something synchronous, or V8 collecting near its ceiling - and the number that separates them
   costs nothing to read. NODE_OPTIONS pins this heap below the cgroup cap (see the memory
   drop-in), so a figure close to that cap beside a long stall is the whole diagnosis. */
const heap = () => `heap ${Math.round(process.memoryUsage().heapUsed / 1048576)}MB`;

/** Run a boot step, and say what it cost if it cost enough to be worth knowing. */
export function step<T>(name: string, fn: () => T): T {
  lastStep = name;
  const at = Date.now();
  try {
    return fn();
  } finally {
    const ms = Date.now() - at;
    if (ms >= SLOW_STEP_MS) console.log(`[boot] ${name} held the loop for ${ms}ms (${since()}, ${heap()})`);
  }
}

/** Watch for stalls the steps cannot account for, through the first few minutes. */
export function watchBootLag(): void {
  let prev = Date.now();
  let worst = 0;
  const timer = setInterval(() => {
    const now = Date.now();
    const lag = now - prev - TICK_MS;
    prev = now;
    if (lag >= SLOW_LAG_MS) {
      worst = Math.max(worst, lag);
      console.log(`[boot] loop stalled ${lag}ms after ${lastStep} (${since()}, ${heap()})`);
    }
    if (now - t0 > WATCH_MS) {
      clearInterval(timer);
      /* One closing line, and only when there was something to close: a boot that stalled is worth
         a summary somebody can grep for months later; a boot that did not is worth silence. */
      if (worst) console.log(`[boot] worst stall in the first ${WATCH_MS / 1000}s was ${worst}ms`);
    }
  }, TICK_MS);
  timer.unref?.();
}
