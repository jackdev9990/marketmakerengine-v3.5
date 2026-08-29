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
  ['drawSideProfile', 'lib/draw.js', 'cfg'],
  ['drawVwap', 'lib/draw.js', 'cfg'],
  ['drawLevels', 'lib/draw.js', 'cfg'],
  ['drawVaLines', 'lib/draw.js', 'cfg'],
  ['drawTpo', 'lib/draw.js', 'cfg'],
  ['drawPoc', 'lib/draw.js', 'cfg'],
];

/**
 * The keys a call site passes.
 *
 * The config is conventionally the LAST argument, and several of these calls also build a geometry
 * literal inline - drawSideProfile(ctx, prof, { ...geomBase, gutterX }, { widthPct, mode }). Taking
 * the first literal read the geometry and reported every real config key as missing, which is
 * exactly the kind of noise that gets a gate switched off.
 *
 * Returns null when the last argument is an identifier rather than a literal: some renderers are
 * handed a config built earlier and shared between call sites, and this cannot see through that.
 * Skipped and said so, rather than guessed at.
 */
function passedKeys(fnName) {
  /* EVERY call site, unioned. drawVwap is called three times - once for the primary line and once
     for each of the second and third - and only the secondary calls pass a colour, because the
     primary takes it from the palette. Checking the first call alone reported `color` as read but
     never passed, which is a false alarm about a function that is correctly wired. */
  const sites = [];
  for (let from = 0; ; ) {
    const at = APP.indexOf(`${fnName}(`, from);
    if (at < 0) break;
    from = at + 1;
    if (/[\w$.]/.test(APP[at - 1] || '')) continue;   // a different function ending in this name
    sites.push(at);
  }
  if (!sites.length) return null;

  const all = new Set();
  let sawLiteral = false;
  sharedConfig = false;
  for (const at of sites) {
    const keys = keysOfCall(at);
    if (!keys) continue;
    sawLiteral = true;
    for (const k of keys) all.add(k);
  }
  return sawLiteral ? all : null;
}

/* Set while resolving a config passed by name. A shared config legitimately carries keys any one
   reader ignores - drawPoc does not read the imbalance-box colours - so for those the "passed but
   never read" half is noise and only the dangerous half is reported. */
let sharedConfig = false;

function keysOfCall(at) {
  let depth = 0;
  let end = at;
  const open = APP.indexOf('(', at);
  for (let i = open; i < APP.length; i++) {
    const c = APP[i];
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (!depth) { end = i; break; } }
  }
  const args = APP.slice(open + 1, end);

  // split the argument list at top-level commas
  const parts = [];
  let d = 0;
  let cur = '';
  for (const c of args) {
    if ('([{'.includes(c)) d++;
    else if (')]}'.includes(c)) d--;
    if (c === ',' && d === 0) { parts.push(cur); cur = ''; } else cur += c;
  }
  parts.push(cur);

  /* The LAST argument that is a literal, not the last argument. The pane renderers take their data
     array after the config - drawOi(ctx, pane, bars, geom, {cfg}, oiBars, fullOi) - so a strict
     last-argument rule skipped exactly the functions this gate was written for. */
  const literals = parts.map((p) => p.trim()).filter((p) => p.startsWith('{'));
  let last = literals.length > 1 ? literals[literals.length - 1] : literals[0];

  /* A shared config passed by NAME - drawPoc(ctx, b, geomClus, cc) - used to be skipped, and a
     skip is where this bug class lives: the cluster config is built once and handed to several
     renderers, so nothing was checking the widest config in the file. If the last argument is a
     plain identifier declared as an object literal in app.js, resolve it and check that. */
  if (!last) {
    const names = parts.map((p) => p.trim()).filter((p) => /^[A-Za-z_$][\w$]*$/.test(p));
    const name = names[names.length - 1];
    if (!name) return null;
    sharedConfig = true;
    const decl = APP.indexOf(`const ${name} = {`);
    if (decl < 0) return null;
    let d2 = 0;
    const open2 = APP.indexOf('{', decl);
    for (let i = open2; i < APP.length; i++) {
      if (APP[i] === '{') d2++;
      else if (APP[i] === '}') { d2--; if (!d2) { last = APP.slice(open2, i + 1); break; } }
    }
    if (!last) return null;
  }

  /* COMMENTS ARE NOT KEYS. The literal is read as text, so a comment inside it that happens to
     contain "word:" was picked up as a config key - "One choice for all three lines: the cap is a
     look" reported `lines` as passed-but-never-read, and the gate failed on prose. Strip them
     first; a string containing a colon is still possible but far rarer than an explanatory
     sentence, and the shape of a real key is checked below anyway. */
  const code = last
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
  const keys = new Set();
  for (const m of code.matchAll(/(?:^|[{,\s])([A-Za-z_$][\w$]*)\s*:/g)) keys.add(m[1]);
  for (const m of code.matchAll(/[{,]\s*([A-Za-z_$][\w$]*)\s*[,}]/g)) keys.add(m[1]);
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

/* BUILDER-MADE CONFIGS.
 *
 * The list above only sees configs written as a literal at the app.js call site. Some are built by
 * a helper instead - buildCprConfig(cfg, font) returns one object that every CPR and DOM draw
 * shares - and a key MISSING from that builder is invisible to the check above, because there is
 * no literal at the call site to compare against.
 *
 * That gap shipped: drawDom reads `cfg.domOwnScale`, the builder never forwarded it, so the value
 * was undefined and `undefined !== false` pinned the column to its own price scale no matter what
 * the setting said. The option existed, the settings audit was happy that it was declared and
 * read, and moving it did nothing at all.
 *
 * Each entry is the builder, the file it lives in, and the readers whose `cfg.` reads it must
 * satisfy.
 */
const BUILDERS = [
  ['buildCprConfig', 'lib/cpr.js', ['drawCpr', 'drawDom']],
];

/** The keys a builder's returned object literal defines. */
function builtKeys(file, fnName) {
  const src = readFileSync(resolve(ROOT, file), 'utf8');
  const at = src.indexOf(`export function ${fnName}(`);
  if (at < 0) return null;
  const nextExport = src.indexOf('\nexport function', at + 1);
  const body = src.slice(at, nextExport < 0 ? src.length : nextExport);
  const keys = new Set();
  for (const m of body.matchAll(/(?:^|[{,\s])([A-Za-z_$][\w$]*)\s*:/gm)) keys.add(m[1]);
  return keys;
}

/** Which renderers were resolved through a config passed by name rather than a literal. */
const sharedFor = new Map();

let bad = 0;
for (const [fn, file, param] of RENDERERS) {
  if (!existsSync(resolve(ROOT, file))) continue;
  const passed = passedKeys(fn);
  sharedFor.set(fn, sharedConfig);
  const read = readKeys(file, fn, param);
  if (!read) {
    console.log(`  --  ${fn}: body not found, check skipped`);
    continue;
  }
  if (!passed) {
    console.log(`  --  ${fn}: config is a shared object, not a literal - check skipped`);
    continue;
  }
  const shared = sharedFor.get(fn);
  const inert = shared ? [] : [...passed].filter((k) => !read.has(k));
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
    console.log(shared
      ? `  ok  ${fn.padEnd(14)} ${read.size} keys read, all supplied by the shared config`
      : `  ok  ${fn.padEnd(14)} ${read.size} keys, passed and read`);
  }
}

for (const [builder, file, readers] of BUILDERS) {
  const built = builtKeys(file, builder);
  if (!built) { console.log(`  SKIP  ${builder} not found in ${file}`); continue; }
  for (const reader of readers) {
    const read = readKeys(file, reader, 'cfg');
    if (!read) { console.log(`  SKIP  ${reader} not found in ${file}`); continue; }
    const missing = [...read].filter((k) => !built.has(k)
      /* Only settings-shaped keys. A renderer also reads scratch it hangs on the config itself and
         geometry it was handed; neither is the builder's to provide. */
      && /^(dom|cpr|poc|va|text|color|show|filter|tick|period|remove|override)/i.test(k));
    if (missing.length) {
      for (const k of missing) {
        console.log(`${reader}: reads cfg.${k}, ${builder} never sets it - undefined at every call site, so its fallback always wins`);
      }
      bad += missing.length;
    } else {
      console.log(`  ok  ${reader.padEnd(14)} every settings key it reads is built by ${builder}`);
    }
  }
}

console.log(bad ? `\n${bad} config key mismatch(es)` : '\nevery config key is both passed and read');
process.exitCode = bad ? 1 : 0;
