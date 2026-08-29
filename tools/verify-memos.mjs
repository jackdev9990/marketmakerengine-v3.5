/* Memoised derivations: does the key name everything the factory reads?
 *
 * A memo whose key omits one of its inputs does not fail loudly. It returns a correct-looking
 * answer to a question nobody asked, and it goes on returning it until some OTHER input happens to
 * change. That is the worst shape a caching bug can take, because the symptom appears at a
 * distance from the cause: the naked-POC rays sat on the wrong bars after any pan, and came right
 * again the moment new data arrived.
 *
 * The specific confusion this catches is the one that actually happened. `draw()` holds two
 * different bar arrays:
 *
 *   SRC   - the whole loaded window, identified by `barsId`
 *   bars  - the VISIBLE slice, identified by the viewport
 *
 * A factory reading `bars` must therefore have the viewport in its key, and a factory reading
 * `SRC` must have `barsId`. One memo had the wrong one of the two.
 *
 *   node tools/verify-memos.mjs
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const APP = readFileSync(fileURLToPath(new URL('../web/app.js', import.meta.url)), 'utf8');

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/** Every memo('name', [deps], factory) call, split into its three parts. */
function memoCalls() {
  const out = [];
  for (let from = 0; ; ) {
    const at = APP.indexOf('memo(', from);
    if (at < 0) break;
    from = at + 1;
    if (/[\w$.]/.test(APP[at - 1] || '')) continue;       // e.g. `function memo(`
    let d = 0;
    let end = at;
    const open = APP.indexOf('(', at);
    for (let i = open; i < APP.length; i++) {
      if (APP[i] === '(') d++;
      else if (APP[i] === ')') { d--; if (!d) { end = i; break; } }
    }
    const body = APP.slice(open + 1, end);
    const nameMatch = body.match(/^\s*'([^']+)'/);
    if (!nameMatch) continue;                              // the definition, not a call
    const keyStart = body.indexOf('[');
    let kd = 0;
    let keyEnd = keyStart;
    for (let i = keyStart; i < body.length; i++) {
      if (body[i] === '[') kd++;
      else if (body[i] === ']') { kd--; if (!kd) { keyEnd = i; break; } }
    }
    out.push({
      name: nameMatch[1],
      key: body.slice(keyStart, keyEnd + 1),
      factory: body.slice(keyEnd + 1),
      line: APP.slice(0, at).split('\n').length,
    });
  }
  return out;
}

const calls = memoCalls();
check('there are memos to check', calls.length > 0, `${calls.length} found`);

/* A word appears as a real identifier rather than inside a longer one - `bars` must not match
   `barsId`, which is precisely the pair being told apart here. */
const uses = (text, word) => new RegExp(`(?<![\\w$])${word}(?![\\w$])`).test(text);

for (const m of calls) {
  const readsVisible = uses(m.factory, 'bars');
  const readsWindow = uses(m.factory, 'SRC');
  const keyedOnView = /\bview\.(from|to)\b/.test(m.key) || uses(m.key, 'view');
  const keyedOnWindow = uses(m.key, 'barsId');

  if (readsVisible) {
    check(`memo '${m.name}' reads the visible slice and is keyed on the viewport`, keyedOnView,
      `app.js:${m.line}  key is ${m.key.replace(/\s+/g, ' ')}`);
  }
  if (readsWindow) {
    check(`memo '${m.name}' reads the loaded window and is keyed on barsId`, keyedOnWindow,
      `app.js:${m.line}  key is ${m.key.replace(/\s+/g, ' ')}`);
  }
  if (!readsVisible && !readsWindow) {
    console.log(`  --  memo '${m.name}' reads neither array directly - nothing to pair`);
  }

  /* Every cfg() the factory reads has to be in the key too. A setting the factory consults but the
     key ignores is a control that does nothing until something else invalidates the entry. */
  const factoryPaths = [...m.factory.matchAll(/cfg\('([^']+)'\)/g)].map((x) => x[1]);
  const keyPaths = new Set([...m.key.matchAll(/cfg\('([^']+)'\)/g)].map((x) => x[1]));
  const missing = [...new Set(factoryPaths)].filter((p) => !keyPaths.has(p));
  check(`memo '${m.name}' keys every setting it reads`, missing.length === 0,
    `app.js:${m.line}  missing: ${missing.join(', ')}`);
}

/* ------------------------------------------- and barsId has to MOVE when the tape lands

 * Everything above pairs a memo with the array it reads. This is the other half: barsId is a
 * sequence and a bar COUNT, and a live print changes neither on its own - the tape replaces the
 * forming bar in place, same index, same length. So every derivation keyed on barsId froze until
 * the bar closed while the candle under it kept moving: the VWAP, the moving averages, RSI, the
 * volume profile, the TPO, the naked points of control and the marker levels, all of them, for up
 * to a whole bar. A line that looks live and is not is worse than one that is missing.
 *
 * The counter is bumped where the tape actually changes something. If that goes, every check above
 * still passes and the chart quietly stops updating between bars. */
{
  const bumps = /if [(]replaced [|][|] appended[)] S[.]barsSeq[+][+];/.test(APP);
  check('the live tape bumps barsSeq when it replaces or appends a bar', bumps,
    'without it every memo keyed on barsId is stale until the bar closes');
  check('and a REPLACED bar is counted, not only an appended one', /replaced[+][+]/.test(APP),
    'the forming bar is replaced on every tick; appending only happens once a bar');
}

console.log(`\n${failed ? failed + ' FAILING' : 'all memo checks pass'}`);
process.exitCode = failed ? 1 : 0;
