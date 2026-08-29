/* Footprint patterns: absorption, iceberg signatures and exhaustion.
 *
 * These make CLAIMS about the market, so the tests are built around cases where the right answer
 * is known by construction. A pattern detector that fires on noise is worse than none: it does not
 * merely fail to help, it manufactures conviction.
 *
 *   node tools/verify-patterns.mjs
 */
import { absorption, icebergs, exhaustion, detect } from '../web/lib/patterns.js';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/** A bar with an even ladder, optionally with one level loaded on one side. */
function bar(close, { at, askVol, bidVol } = {}) {
  const cells = [];
  for (let p = 110; p >= 90; p -= 1) {
    const heavy = at === p;
    cells.push({
      price: p,
      askVol: heavy && askVol != null ? askVol : 100,
      bidVol: heavy && bidVol != null ? bidVol : 100,
      delta: 0,
      trades: 10,
    });
  }
  return { open: 100, high: 110, low: 90, close, cells, volume: 4200, delta: 0, trades: 210 };
}

const OPTS = { volumeMultiple: 3, sideRatio: 2.5 };

/* -------------------------------------------------------------- absorption */

// heavy BUYING at 105, bar closes BELOW it -> buyers were absorbed
{
  const hits = absorption([bar(100, { at: 105, askVol: 2000, bidVol: 100 })], OPTS);
  check('heavy buying that fails to hold is absorption', hits.length === 1, `${hits.length} hits`);
  check('it is reported at the level it happened', hits[0]?.price === 105);
  check('the absorbed side is the aggressor', hits[0]?.side === 'buy');
}

// same heavy buying, but the bar CLOSES ABOVE it -> buyers got through; not absorption
{
  const hits = absorption([bar(108, { at: 105, askVol: 2000, bidVol: 100 })], OPTS);
  check('heavy buying that DOES hold is not absorption', hits.length === 0, `${hits.length} hits`);
}

// heavy but two-sided -> just a busy level
{
  const hits = absorption([bar(100, { at: 105, askVol: 2000, bidVol: 2000 })], OPTS);
  check('a heavy but two-sided level is not absorption', hits.length === 0);
}

// an ordinary bar must produce nothing at all
{
  check('an even ladder produces no absorption', absorption([bar(100)], OPTS).length === 0);
}

// raising the threshold must reduce, never increase, the hits
{
  const bars = [bar(100, { at: 105, askVol: 2000, bidVol: 100 })];
  const loose = absorption(bars, { volumeMultiple: 2, sideRatio: 2 }).length;
  const tight = absorption(bars, { volumeMultiple: 40, sideRatio: 2 }).length;
  check('a stricter threshold cannot find more', tight <= loose, `${tight} > ${loose}`);
}

/* ---------------------------------------------------------------- icebergs */

{
  const run = Array.from({ length: 4 }, () => bar(100, { at: 105, askVol: 2000, bidVol: 100 }));
  const found = icebergs(run, { ...OPTS, minBars: 3 });
  check('four consecutive absorbing bars are an iceberg signature', found.length === 1);
  check('it spans the bars it held for', found[0]?.bars === 4, `${found[0]?.bars}`);
  check('it is reported at its level', found[0]?.price === 105);
}

{
  const run = Array.from({ length: 2 }, () => bar(100, { at: 105, askVol: 2000, bidVol: 100 }));
  check('two bars do not meet a three-bar minimum',
    icebergs(run, { ...OPTS, minBars: 3 }).length === 0);
}

// a gap breaks the run: a level revisited later is a different event
{
  const run = [
    bar(100, { at: 105, askVol: 2000, bidVol: 100 }),
    bar(100, { at: 105, askVol: 2000, bidVol: 100 }),
    bar(100),
    bar(100, { at: 105, askVol: 2000, bidVol: 100 }),
    bar(100, { at: 105, askVol: 2000, bidVol: 100 }),
  ];
  check('a gap ends the run rather than bridging it',
    icebergs(run, { ...OPTS, minBars: 3 }).length === 0);
}

/* -------------------------------------------------------------- exhaustion */

{
  // four rising bars, the last printing its high on very thin volume
  const rising = [bar(96), bar(98), bar(100), bar(102)];
  const thin = bar(102, { at: 110, askVol: 5, bidVol: 5 });
  const found = exhaustion([...rising, thin], { thinFraction: 0.35, trendBars: 3 });
  check('a thin high after a run is exhaustion', found.length === 1, `${found.length}`);
  check('it names the side that ran out', found[0]?.side === 'buy');
}

{
  // no run into it: nothing to exhaust
  const choppy = [bar(100), bar(96), bar(103), bar(97)];
  const thin = bar(97, { at: 110, askVol: 5, bidVol: 5 });
  check('a thin extreme with no run is not exhaustion',
    exhaustion([...choppy, thin], { thinFraction: 0.35, trendBars: 3 }).length === 0);
}

/* ------------------------------------------------------------------- gates */

{
  const bars = [bar(100, { at: 105, askVol: 2000, bidVol: 100 })];
  const off = detect(bars, { showAbsorption: false, showIcebergs: false, showExhaustion: false });
  check('everything off computes nothing',
    !off.absorption.length && !off.icebergs.length && !off.exhaustion.length);
  check('an empty input is safe', detect([], { showAbsorption: true }).absorption.length === 0);
  check('a bar with no cells is skipped',
    absorption([{ close: 100, cells: [] }], OPTS).length === 0);
}

console.log(`\n${failed ? failed + ' FAILING' : 'all pattern checks pass'}`);
process.exitCode = failed ? 1 : 0;
