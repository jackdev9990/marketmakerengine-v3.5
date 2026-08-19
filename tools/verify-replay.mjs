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

console.log(`\n${failed ? failed + ' FAILING' : 'all replay checks pass'}`);
process.exitCode = failed ? 1 : 0;
