/* Config objects handed to renderers: what is passed against what is read.
 *
 * Every pane and overlay is called as draw(ctx, ..., cfg, ...) with a literal built at the call
 * site. Two things go wrong there and neither throws:
 *
 *   PASSED BUT NEVER READ - the setting is wired all the way to the renderer and then ignored, so
 *   the control moves and the chart does not. This is invisible to the settings audit, which only
 *   asks whether a field is read SOMEWHERE, and a call site counts.
 *
 *   READ BUT NEVER PASSED - the renderer reads cfg.something the caller does not send, so it is
 *   undefined and quietly takes whatever the `??` fallback beside it says. The feature looks
 *   implemented and is permanently stuck on its default.
 *
 * Both were real here: drawNetSide read one key out of thirteen the settings declared, and the
 * cluster options set tintSteps twice so the second silently won.
 *
 *   node tools/verify-cfgkeys.mjs
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const ROOT = fileURLToPath(new URL('../web/', import.meta.url));
const APP = readFileSync(resolve(ROOT, 'app.js'), 'utf8');

/* The renderers worth checking: the ones whose config is a literal built in app.js. Each entry is
 * the exported name and the parameter that carries the config. */
const RENDERERS = [
  ['drawDBars', 'lib/panes.js', 'cfg'],
  ['drawOi', 'lib/panes.js', 'cfg'],
  ['drawNetSide', 'lib/panes.js', 'cfg'],
  ['drawFpbs', 'lib/panes.js', 'cfg'],
  ['drawBigPane', 'lib/panes.js', 'cfg'],
];

/** The keys a call site passes, read out of the object literal in that call. */
function passedKeys(fnName) {
  const at = APP.indexOf(`${fnName}(ctx,`);
  if (at < 0) return null;
  // walk to the matching close paren of the call
  let depth = 0;
  let end = at;
  for (let i = APP.indexOf('(', at); i < APP.length; i++) {
    const c = APP[i];
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (!depth) { end = i; break; } }
  }
  const call = APP.slice(at, end);
  /* Only the OBJECT LITERAL, not the positional arguments before it. Scanning the whole call
     reported `pane` and `pg` as config keys on every renderer, which is the kind of noise that
     gets a gate switched off. */
  const open = call.indexOf('{');
  if (open < 0) return new Set();
  let d = 0;
  let close = call.length;
  for (let i = open; i < call.length; i++) {
    if (call[i] === '{') d++;
    else if (call[i] === '}') { d--; if (!d) { close = i; break; } }
  }
  const lit = call.slice(open, close + 1);
  const keys = new Set();
  for (const m of lit.matchAll(/(?:^|[{,\s])([A-Za-z_$][\w$]*)\s*:/g)) keys.add(m[1]);
  // a bare shorthand property, `{ zone, mode }`
  for (const m of lit.matchAll(/[{,]\s*([A-Za-z_$][\w$]*)\s*[,}]/g)) keys.add(m[1]);
  return keys;
}

/** The keys a function body reads off its config parameter. */
function readKeys(file, fnName, param) {
  const src = readFileSync(resolve(ROOT, file), 'utf8');
  const at = src.indexOf(`function ${fnName}(`);
  if (at < 0) return null;
  // the body runs to the next top-level `export function` or end of file
  const nextExport = src.indexOf('\nexport function', at + 1);
  const body = src.slice(at, nextExport < 0 ? src.length : nextExport);
  const keys = new Set();
  for (const m of body.matchAll(new RegExp(`\\b${param}\\.([A-Za-z_$][\\w$]*)`, 'g'))) keys.add(m[1]);
  // destructured up front: `const { a, b } = cfg;`
  for (const m of body.matchAll(new RegExp(`const \\{([^}]*)\\}\\s*=\\s*${param}\\b`, 'g'))) {
    for (const part of m[1].split(',')) {
      const n = part.trim().split(/[:=\s]/)[0];
      if (n) keys.add(n);
    }
  }
  return keys;
}

let bad = 0;
for (const [fn, file, param] of RENDERERS) {
  if (!existsSync(resolve(ROOT, file))) continue;
  const passed = passedKeys(fn);
  const read = readKeys(file, fn, param);
  if (!passed || !read) {
    console.log(`  ${fn}: could not locate call site or body - check skipped`);
    continue;
  }
  const inert = [...passed].filter((k) => !read.has(k));
  const missing = [...read].filter((k) => !passed.has(k));
  if (inert.length) {
    console.log(`${fn}: passed but never read - ${inert.join(', ')}`);
    bad += inert.length;
  }
  if (missing.length) {
    console.log(`${fn}: read but never passed - ${missing.join(', ')}`);
    bad += missing.length;
  }
  if (!inert.length && !missing.length) {
    console.log(`  ok  ${fn.padEnd(14)} ${read.size} keys, passed and read`);
  }
}

console.log(bad ? `\n${bad} config key mismatch(es)` : '\nevery config key is both passed and read');
process.exitCode = bad ? 1 : 0;
