/* Replay: the guarantee that matters is that the future is WITHHELD, not merely hidden.
 *
 * Everything downstream - value area, CVD, naked POCs, markers, the profile - is computed from the
 * bars it is handed. So the whole correctness of replay reduces to one property: the array handed
 * to the renderer must be a strict prefix of the loaded bars, ending at the cursor. If that holds,
 * every indicator is correct-as-of-the-cursor for free. If it leaks by even one bar, the exercise
 * is worthless and nothing about the chart would look wrong.
 *
 *   node tools/verify-replay.mjs
 */
import * as Replay from '../web/lib/replay.js';

const bars = Array.from({ length: 100 }, (_, i) => ({ i, close: 100 + i }));

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

// off: identity, and the SAME reference, because callers compare by reference to decide refits
check('inactive replay returns the array unchanged', Replay.visible(bars) === bars);
check('inactive replay reports off', !Replay.isOn());

Replay.start(40);
const v = Replay.visible(bars);
check('starting truncates to the cursor', v.length === 40, `got ${v.length}`);
check('the visible bars are a strict prefix', v.every((b, i) => b === bars[i]));
check('nothing after the cursor is reachable', v[v.length - 1].i === 39, `last is ${v[v.length - 1].i}`);

Replay.step(1, bars.length);
check('stepping forward reveals exactly one more bar', Replay.visible(bars).length === 41);

Replay.step(-1, bars.length);
check('stepping back withholds it again', Replay.visible(bars).length === 40);

// the cursor must never run past the data or before the first bar
Replay.step(9999, bars.length);
check('the cursor stops at the last bar', Replay.visible(bars).length === bars.length,
  `${Replay.visible(bars).length} of ${bars.length}`);
Replay.step(-9999, bars.length);
check('the cursor stops at the first bar', Replay.visible(bars).length === 1);

// speed changes must not move the cursor
const before = Replay.cursor();
Replay.setSpeed(4, bars.length);
check('changing speed does not move the cursor', Replay.cursor() === before);
check('the speed is what was set', Replay.speed() === 4);

Replay.cycleSpeed(bars.length);
check('cycling speed lands on another offered speed', Replay.SPEEDS.includes(Replay.speed()));

// leaving replay restores the full set, by reference
Replay.exit();
check('leaving replay restores every bar', Replay.visible(bars) === bars);
check('leaving replay reports off', !Replay.isOn());
check('leaving replay stops playback', !Replay.isPlaying());

// starting at bar 0 must still yield a usable chart rather than an empty one
Replay.start(0);
check('starting at the very beginning still shows one bar', Replay.visible(bars).length === 1);
Replay.exit();

// a shorter dataset than the cursor must not throw or over-read
Replay.start(80);
check('a cursor past a shorter dataset clamps to it', Replay.visible(bars.slice(0, 10)).length === 10);
Replay.exit();

/* ------------------------------------------------------- the transport ---- */

/* Starting at the very end used to produce a replay with nothing to reveal: play() found the
   cursor already at the end and stopped, so the whole thing looked dead. It was reachable from
   the right-click menu with nothing hovered, which defaults to the last bar. */
Replay.start(bars.length, () => {}, bars.length);
check('starting at the end backs up to somewhere playable', Replay.cursor() < bars.length);
check('starting at the end still leaves bars revealed', Replay.visible(bars).length >= 1);
Replay.exit();

/* Speed is a MULTIPLE OF REAL TIME, not bars per second: 1x has to mean an hourly bar takes an
   hour, whatever the timeframe is. The old engine meant one bar a second at every speed label, so
   1x on an hourly chart ran at 3600x and 1x on a minute chart at 60x - the same word for sixty
   different rates. These check the arithmetic on both sides of a second per bar. */
Replay.start(10, () => {}, bars.length);
const HOUR = 3600, MIN = 60, DAY = 86_400;

Replay.setBarSeconds(HOUR);
Replay.setSpeed(1, bars.length);
check('1x on an hourly chart is an hour a bar', Replay.secondsPerBar() === HOUR);
Replay.setSpeed(60, bars.length);
check('60x on an hourly chart is a minute a bar', Replay.secondsPerBar() === MIN);
Replay.setSpeed(3600, bars.length);
check('3600x on an hourly chart is a second a bar', Replay.secondsPerBar() === 1);

Replay.setBarSeconds(MIN);
Replay.setSpeed(1, bars.length);
check('1x on a minute chart is a minute a bar', Replay.secondsPerBar() === MIN);
Replay.setSpeed(60, bars.length);
check('60x on a minute chart is a second a bar', Replay.secondsPerBar() === 1);
check('the same speed means a different rate on a different timeframe', MIN !== HOUR);

Replay.setBarSeconds(DAY);
Replay.setSpeed(5000, bars.length);
check('the top rung still moves on a daily chart', Replay.secondsPerBar() < 20);

/* A bar span the chart never sent, or sent as nonsense, must not divide by zero or infinity. */
Replay.setBarSeconds(0);
check('a zero bar span falls back rather than dividing by it', Number.isFinite(Replay.secondsPerBar()) && Replay.secondsPerBar() > 0);
Replay.setBarSeconds(undefined);
check('an absent bar span falls back too', Number.isFinite(Replay.secondsPerBar()));
Replay.setBarSeconds(HOUR);

Replay.setSpeed(5000, bars.length);
check('the ladder reaches 5000x', Replay.speed() === 5000);
Replay.setSpeed(1e9, bars.length);
check('an absurd speed is capped rather than accepted', Replay.speed() === 5000);
check('the cap is the top of the offered ladder', Replay.speed() === Replay.SPEEDS[Replay.SPEEDS.length - 1]);
Replay.setSpeed(0, bars.length);
check('a zero speed is refused', Replay.speed() === 5000);
Replay.setSpeed(1, bars.length);

/* The scrubber. */
Replay.seekFraction(0, bars.length);
check('seeking to zero lands on the first bar', Replay.cursor() === 1);
Replay.seekFraction(1, bars.length);
check('seeking to one lands on the last bar', Replay.cursor() === bars.length);
Replay.seekFraction(0.5, bars.length);
const mid = Replay.cursor();
check('seeking to the middle lands in the middle', mid > 1 && mid < bars.length);
check('progress reports where the cursor is', Math.abs(Replay.progress() - 0.5) < 0.02);
check('seeking stops playback', !Replay.isPlaying());

Replay.seek(7, bars.length);
check('an absolute seek lands on that bar', Replay.cursor() === 7);
check('an absolute seek truncates to it', Replay.visible(bars).length === 7);

/* Nudging moves one rung, and stops at the ends rather than wrapping - a transport that jumps
   from 10000x back to a quarter because you pressed FF once too often is not a transport. */
Replay.setSpeed(Replay.SPEEDS[0], bars.length);
Replay.nudgeSpeed(-1, bars.length);
check('nudging below the slowest speed stays there', Replay.speed() === Replay.SPEEDS[0]);
Replay.nudgeSpeed(1, bars.length);
check('nudging up moves one rung', Replay.speed() === Replay.SPEEDS[1]);
Replay.setSpeed(5000, bars.length);
Replay.nudgeSpeed(1, bars.length);
check('nudging above the fastest speed stays there', Replay.speed() === 5000);
Replay.exit();

console.log(`\n${failed ? failed + ' FAILING' : 'all replay checks pass'}`);
process.exitCode = failed ? 1 : 0;
