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
 * AND THE THIRD, WHICH IS THE ONE THAT ACTUALLY ANSWERS THE QUESTION.
 *
 * The first two narrowed a 53-second stall to "something after listOiSets, twenty seconds in" and
 * then stopped being useful, because the blocker is not a boot step - it is a callback something
 * scheduled. Four rounds of bisection by hand cost an hour and cleared three suspects. --cpu-prof
 * writes nothing here: systemd sends TERM, this process has a TERM listener, and the profile only
 * lands on a clean exit.
 *
 * So the watcher asks the runtime instead. async_hooks knows when every callback enters and leaves,
 * and for the handful of resource types worth it, where the resource was CREATED. Timing each pair
 * and keeping the longest names the callback that took the time, and its creation stack names the
 * line that scheduled it - which turns an hour of guessing into one log line.
 *
 * Note what it does NOT do, because the obvious version of this is wrong: it does not report
 * whatever is mid-callback when the stall is noticed. A stall is a callback that has already
 * returned - that is why the watcher's tick could run at all - so the only thing ever found there
 * is the watcher's own timer, every single time.
 *
 * All three go quiet on their own: the watcher stops after the boot window, the hook is disabled
 * with it, and none of them print anything on a boot with nothing to report. A diagnostic that
 * shouts on healthy runs gets muted.
 */
import { createHook } from 'node:async_hooks';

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

/* WHICH ASYNC RESOURCE IS RUNNING, and where it came from.
 *
 * Types worth a creation stack: the ones that schedule application code. Capturing a stack for
 * every resource would mean an Error per socket read on a server with fourteen open feeds, which is
 * a diagnostic expensive enough to change what it measures. */
const STACK_FOR = new Set(['Timeout', 'Immediate', 'PROMISE']);
const born = new Map<number, { type: string; at: string }>();
/* THE LONGEST CALLBACK SEEN, not the one running when the stall is noticed.
 *
 * The first version of this read whichever resource was mid-callback when the watcher's tick fired,
 * and it was wrong every time for a reason worth writing down: a stall is a callback that has
 * ALREADY RETURNED - that is why the tick could run at all - so the only thing ever found there was
 * the watcher's own timer. What is wanted is the callback that took the time, which means timing
 * every before/after pair and keeping the worst. */
let longest: { type: string; at: string; ms: number } | null = null;
let enteredAt = 0;
let entered: { type: string; at: string } | null = null;
let hook: ReturnType<typeof createHook> | null = null;

const wasBorn = (): string => {
  /* Frames inside this file and inside node itself say nothing about who scheduled the work. */
  const raw = (new Error().stack ?? '').split('\n').slice(1);
  const mine = raw.filter((l) => !l.includes('bootLag') && !l.includes('node:internal'));
  return mine.slice(0, 3).map((l) => l.trim().replace(/^at /, '')).join(' <- ') || 'unknown';
};

function watchResources(): void {
  hook = createHook({
    init(id, type) {
      if (born.size > 20_000) return;      // a runaway boot must not become a memory leak
      born.set(id, { type, at: STACK_FOR.has(type) ? wasBorn() : '' });
    },
    before(id) {
      entered = born.get(id) ?? null;
      enteredAt = Date.now();
    },
    after() {
      const ms = Date.now() - enteredAt;
      if (entered && ms >= SLOW_LAG_MS && ms > (longest?.ms ?? 0)) longest = { ...entered, ms };
      entered = null;
    },
    destroy(id) { born.delete(id); },
  });
  hook.enable();
}

/** Watch for stalls the steps cannot account for, through the first few minutes. */
export function watchBootLag(): void {
  watchResources();
  let prev = Date.now();
  let worst = 0;
  const timer = setInterval(() => {
    const now = Date.now();
    const lag = now - prev - TICK_MS;
    prev = now;
    if (lag >= SLOW_LAG_MS) {
      worst = Math.max(worst, lag);
      const who = longest;
      longest = null;
      const blame = who
        ? ` - longest callback was a ${who.type} at ${who.ms}ms${who.at ? `, scheduled at ${who.at}` : ''}`
        : ' - no single callback accounts for it: either synchronous work on the '
          + `${lastStep} path, or the process was off the CPU entirely (check swap and the cgroup)`;
      console.log(`[boot] loop stalled ${lag}ms after ${lastStep} (${since()}, ${heap()})${blame}`);
    }
    if (now - t0 > WATCH_MS) {
      clearInterval(timer);
      hook?.disable();
      born.clear();
      /* One closing line, and only when there was something to close: a boot that stalled is worth
         a summary somebody can grep for months later; a boot that did not is worth silence. */
      if (worst) console.log(`[boot] worst stall in the first ${WATCH_MS / 1000}s was ${worst}ms`);
    }
  }, TICK_MS);
  timer.unref?.();
}
