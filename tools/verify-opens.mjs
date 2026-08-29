/* The candle OPEN must be a switch, and the switch must be REVERSIBLE.
 *
 * The reference tool carries the previous bar's close into this bar's open; the tape opens a bar
 * at its own first trade. Both are defensible, so the chart offers both - and the trap is that the
 * chaining pass overwrites the very field it reads. Written naively it is destructive: run it once
 * with the switch on and the tape's open is gone, so turning the switch back off leaves a chart
 * that cannot return to what the venue actually printed, and running it twice walks every open one
 * bar further back. Neither failure throws and neither looks wrong on screen - the candles simply
 * stop being the venue's candles, which is the one thing this chart sells.
 *
 * The property under test is therefore not "does it chain" but "is it idempotent and invertible".
 *
 * The function lives in app.js, next to the load path it belongs to, and app.js needs a DOM to
 * import. It is pure apart from one config read, so it is lifted out by source and run here with
 * that read stubbed - the same technique verify-legend uses to test a table it cannot import.
 *
 *   node tools/verify-opens.mjs
 */

import { readFileSync } from 'node:fs';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* NORMALISED, because this file is sliced by hand below and the working tree is CRLF.
 *
 * core.autocrlf is true on the machine this repository is worked from, so every checked-out
 * source file carries CR while the blob in the object store does not. Searching for a newline
 * followed by a closing brace therefore found nothing, the slice came back empty, and the gate
 * failed with "applyCandleOpens is not defined" - which reads as the function having been
 * renamed rather than as the reader never having seen it. It passed for whoever wrote it
 * because their copy had not been through a checkout yet. */
const app = readFileSync('web/app.js', 'utf8').split('\r\n').join('\n');
const start = app.indexOf('function applyCandleOpens(');
if (start < 0) {
  console.error('verify-opens: applyCandleOpens is gone from web/app.js - has it moved or been renamed?');
  process.exit(1);
}
const end = app.indexOf('\n}\n', start) + 3;
const src = app.slice(start, end);

/* One config read, handed in rather than mocked globally, so the test drives the switch the same
   way the settings panel does. */
let CHAIN = false;
// eslint-disable-next-line no-new-func
const applyCandleOpens = new Function('cfg', `${src}; return applyCandleOpens;`)(() => CHAIN);

const TAPE = [
  { timeStart: 0, open: 100, close: 110 },
  { timeStart: 1, open: 112, close: 105 },   // gapped up from 110
  { timeStart: 2, open: 104, close: 104 },   // gapped down from 105
  { timeStart: 3, open: 104, close: 130 },   // no gap at all
];
const clone = () => TAPE.map((b) => ({ ...b }));

// OFF: the tape's own opens, untouched.
CHAIN = false;
let bars = clone();
applyCandleOpens(bars);
check('off leaves every open where the tape printed it',
  bars.every((b, i) => b.open === TAPE[i].open),
  bars.map((b) => b.open).join(', '));

// ON: every bar after the first inherits the close before it.
CHAIN = true;
bars = clone();
applyCandleOpens(bars);
check('on chains each open to the previous close',
  bars[1].open === 110 && bars[2].open === 105 && bars[3].open === 104,
  bars.map((b) => b.open).join(', '));
check('on leaves the first bar alone - it has no predecessor in the window',
  bars[0].open === 100, String(bars[0].open));
check('on moves ONLY the open',
  bars.every((b, i) => b.close === TAPE[i].close && b.timeStart === TAPE[i].timeStart));

// Idempotent: the live path re-runs it on every tick.
const once = bars.map((b) => b.open);
applyCandleOpens(bars);
applyCandleOpens(bars);
check('running it again changes nothing',
  bars.every((b, i) => b.open === once[i]), bars.map((b) => b.open).join(', '));

// Invertible: switching back restores the venue's own opens, not the chained ones.
CHAIN = false;
applyCandleOpens(bars);
check('switching back restores the tape exactly',
  bars.every((b, i) => b.open === TAPE[i].open), bars.map((b) => b.open).join(', '));

/* A bar replaced by the live stream arrives with the tape's open and no memory of the chain, and a
   freshly appended one has never been through here at all. */
CHAIN = true;
bars = clone();
applyCandleOpens(bars);
bars[2] = { timeStart: 2, open: 104, close: 106 };          // server replaced it mid-bar
bars.push({ timeStart: 4, open: 133, close: 140 });          // and a new bar appended
applyCandleOpens(bars);
check('a live replacement re-chains from the bar before it',
  bars[2].open === 105, String(bars[2].open));
check('an appended bar chains off the bar that closed before it',
  bars[4].open === 130, String(bars[4].open));
CHAIN = false;
applyCandleOpens(bars);
check('and both still remember what the tape said',
  bars[2].open === 104 && bars[4].open === 133, `${bars[2].open}, ${bars[4].open}`);

console.log(failed ? `\n${failed} failed` : '\ncandle opens: switchable, idempotent, reversible');
process.exit(failed ? 1 : 0);
