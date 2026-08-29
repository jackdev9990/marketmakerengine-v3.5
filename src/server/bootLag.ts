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
 *
 * WHICH OF THE TWO IT IS, ANSWERED RATHER THAN GUESSED - see watchGc().
 *
 * The heap on every line narrows a stall to "synchronous work" or "V8 collecting near its
 * ceiling", and then leaves you to pick. Picking wrong is expensive: a boot that stalled 15.6s at
 * 621MB read as a fold that had got too big, and the fold turned out to cost 1.2s measured against
 * the same files - the whole fifteen datasets come to about six seconds of CPU, and the tail
 * window has been reading 14MB of a 103MB journal exactly as intended. Hours went into the wrong
 * half of the sentence.
 *
 * A PerformanceObserver on 'gc' settles it. This is the observation async_hooks could not be: a
 * GC entry arrives once per collection - a few hundred times across a whole boot - rather than
 * once per promise, so it cannot become the thing it is measuring. It carries the pause and the
 * kind, and a mark-compact is the only kind that runs long.
 *
 * It matters on THIS box because there is one core. V8 puts concurrent marking on a spare thread
 * and there is no spare thread here, so a major collection is a full stop, and its cost rises with
 * how much heap it was allowed to accumulate first. That is the argument for the ceiling being a
 * number the machine can actually hold rather than the largest one that fits under MemoryMax.
 */

import { PerformanceObserver, constants } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';

const SLOW_STEP_MS = 200;
const SLOW_LAG_MS = 400;
const WATCH_MS = 180_000;
const TICK_MS = 250;
/* Well above an ordinary scavenge (single-digit ms) and below anything a viewer would notice, so
   a healthy boot prints nothing and a boot that pauses prints only the pauses that hurt. */
const SLOW_GC_MS = 150;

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

/** What the garbage collector cost, when it cost enough to be the answer to a stall. */
function watchGc(): void {
  const kind: Record<number, string> = {
    [constants.NODE_PERFORMANCE_GC_MAJOR]: 'mark-compact',
    [constants.NODE_PERFORMANCE_GC_MINOR]: 'scavenge',
    [constants.NODE_PERFORMANCE_GC_INCREMENTAL]: 'incremental',
    [constants.NODE_PERFORMANCE_GC_WEAKCB]: 'weak-callbacks',
  };
  let worst = 0;
  let total = 0;
  let count = 0;
  const obs = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      count += 1;
      total += e.duration;
      if (e.duration < SLOW_GC_MS) continue;
      worst = Math.max(worst, e.duration);
      const detail = (e as PerformanceEntry & { detail?: { kind?: number } }).detail;
      console.log(`[boot] gc ${kind[detail?.kind ?? -1] ?? 'unknown'} paused ${Math.round(e.duration)}ms `
        + `(${since()}, ${heap()})`);
    }
  });
  obs.observe({ entryTypes: ['gc'] });
  const done = setTimeout(() => {
    obs.disconnect();
    /* Printed whenever a collection ran long, next to the stall summary, because the two lines
       together are the diagnosis: a stall with no gc line beside it is synchronous work. */
    if (worst >= SLOW_GC_MS) {
      console.log(`[boot] gc in the first ${WATCH_MS / 1000}s: ${count} collections, `
        + `${Math.round(total)}ms in total, worst pause ${Math.round(worst)}ms`);
    }
  }, WATCH_MS);
  done.unref?.();
}

/* WHEN THE TWO CHEAP MEASUREMENTS RUN OUT, which they did.
 *
 * The gc observer proved the boot stalls were synchronous work rather than V8, and the step timers
 * proved they were not any named boot step. That leaves "some callback", which is where this used
 * to stop and where async_hooks was reached for and took production down.
 *
 * V8's own sampling profiler is the tool that was wanted all along. It samples on a timer instead
 * of instrumenting every async resource, so its cost does not scale with how busy the process is -
 * the specific property async_hooks lacked. It stays OFF unless BOOT_PROFILE names a file, it
 * stops on its own, and it cannot change what it is measuring the way a stack capture per promise
 * did.
 *
 *   systemctl set-environment, or a drop-in with Environment=BOOT_PROFILE=/tmp/boot.cpuprofile
 *   then: node tools/readprofile.mjs /tmp/boot.cpuprofile
 */
async function profileBoot(out: string, ms: number): Promise<void> {
  try {
    const { Session } = await import('node:inspector/promises');
    const session = new Session();
    session.connect();
    await session.post('Profiler.enable');
    await session.post('Profiler.start');
    console.log(`[boot] cpu profile running for ${ms / 1000}s -> ${out}`);
    const stop = setTimeout(async () => {
      try {
        const { profile } = await session.post('Profiler.stop');
        writeFileSync(out, JSON.stringify(profile));
        console.log(`[boot] cpu profile written to ${out}`);
      } catch (e) {
        console.warn(`[boot] cpu profile failed: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        session.disconnect();
      }
    }, ms);
    stop.unref?.();
  } catch (e) {
    console.warn(`[boot] cpu profile could not start: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Watch for stalls the steps cannot account for, through the first few minutes. */
export function watchBootLag(): void {
  watchGc();
  const profileTo = process.env.BOOT_PROFILE;
  if (profileTo) void profileBoot(profileTo, WATCH_MS);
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
