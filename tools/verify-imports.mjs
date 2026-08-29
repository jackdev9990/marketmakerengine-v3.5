/* Resolve every import in the client against the exports the target actually has.
 * A missing named export is a blank chart at runtime with one line in the console, so it is worth
 * catching before the browser does. */
import { readFileSync, existsSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../web/', import.meta.url));
/* Every module under web/, discovered rather than listed. A hardcoded list silently stops
 * covering new files, which is how a half-written module reached the browser and blanked the
 * whole app: one unclosed function in a file nothing checked, and the entire graph fails. */
const files = ['app.js', ...readdirSync(resolve(ROOT, 'lib'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => 'lib/' + f)];

const exportsOf = (src) => {
  const out = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+(\w+)/g)) out.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const t = part.trim().split(/\s+as\s+/);
      if (t.length) out.add((t[1] || t[0]).trim());
    }
  }
  if (/export\s+default/.test(src)) out.add('default');
  return out;
};

let bad = 0;

/* A syntax error is a harder failure than a bad import: the module never evaluates, so every
 * importer dies with it.
 *
 * Checked by spawning `node --check` on a copy with an .mjs extension, NOT by importing. These
 * modules touch document and window at import time, so importing them throws for reasons that
 * have nothing to do with whether they parse, and a half-evaluated graph left in the loader made
 * later files report errors they did not have. Parsing is the question being asked, so parsing is
 * all that is done. */
const tmp = mkdtempSync(join(tmpdir(), 'ofm-parse-'));
for (const f of files) {
  const p = resolve(ROOT, f);
  if (!existsSync(p)) continue;
  const copy = join(tmp, f.replace(/[\/]/g, '_').replace(/\.js$/, '.mjs'));
  writeFileSync(copy, readFileSync(p));
  const r = spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
  if (r.status !== 0) {
    const line = (r.stderr || '').split('\n').find((l) => /Error/.test(l)) || 'parse failed';
    console.log(`${f}: SYNTAX ERROR - ${line.trim()}`);
    bad++;
  }
}
rmSync(tmp, { recursive: true, force: true });

for (const f of files) {
  const p = resolve(ROOT, f);
  if (!existsSync(p)) { console.log(`MISSING FILE ${f}`); bad++; continue; }
  const src = readFileSync(p, 'utf8');
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)) {
    const target = resolve(dirname(p), m[2]);
    if (!existsSync(target)) { console.log(`${f}: unresolved ${m[2]}`); bad++; continue; }
    const have = exportsOf(readFileSync(target, 'utf8'));
    for (const raw of m[1].split(',')) {
      const name = raw.trim().split(/\s+as\s+/)[0].trim();
      if (!name) continue;
      if (!have.has(name)) { console.log(`${f}: '${name}' is not exported by ${m[2]}`); bad++; }
    }
  }
}
/* A namespace used with NO import at all.
 *
 * The checks above resolve every import against real exports, but they cannot see a name that is
 * used and never imported - there is no import to check. That gap shipped a crash: an import block
 * was rewritten, the Replay namespace was dropped, and the app threw ReferenceError on first draw
 * while every gate stayed green.
 *
 * Namespace imports are the case worth catching, because they are used as `Foo.bar()` and are
 * therefore unambiguous: a capitalised identifier followed by a dot, called as a function, that is
 * neither imported nor declared in the file and is not a known global. */
const GLOBALS = new Set([
  'Math', 'JSON', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Date', 'Map', 'Set', 'Promise',
  'Intl', 'RegExp', 'Error', 'URL', 'URLSearchParams', 'Blob', 'FileReader', 'EventSource',
  'Image', 'Symbol', 'BigInt', 'WeakMap', 'WeakSet', 'Reflect', 'Proxy', 'ArrayBuffer', 'Infinity',
  'NaN', 'AbortController', 'TextDecoder', 'TextEncoder', 'DataTransfer', 'CSS', 'Notification',
]);

for (const f of files) {
  const p = resolve(ROOT, f);
  if (!existsSync(p)) continue;
  const src = readFileSync(p, 'utf8');

  const known = new Set(GLOBALS);
  for (const m of src.matchAll(/import\s+\*\s+as\s+(\w+)\s+from/g)) known.add(m[1]);
  for (const m of src.matchAll(/import\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const t = part.trim().split(/\s+as\s+/);
      const name = (t[1] || t[0] || '').trim();
      if (name) known.add(name);
    }
  }
  for (const m of src.matchAll(/import\s+(\w+)\s+from/g)) known.add(m[1]);
  // anything the file declares itself
  for (const m of src.matchAll(/(?:const|let|var|function|class)\s+([A-Z]\w*)/g)) known.add(m[1]);
  /* ...and anything it is HANDED. A module that takes a namespace as a parameter - the replay
     bar is given the replay engine rather than importing it, so the bar can be tested against a
     stub - looks exactly like an undeclared global to a scan that only reads declarations. This
     is deliberately loose: it collects capitalised names from every parameter list in the file
     rather than tracking scope, because the cost of a false NEGATIVE here is one missing import
     caught by the next check, and the cost of a false positive is a gate nobody trusts. */
  for (const m of src.matchAll(/(?:function\s*\w*\s*|=>\s*)?\(([^()]*)\)\s*(?:=>|\{)/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/[\s=:]/)[0];
      if (/^[A-Z]\w*$/.test(name)) known.add(name);
    }
  }

  const seen = new Set();
  // the lookbehind matters: without it `Tools.TOOLS.find(` reports TOOLS as an undefined
  // namespace, when it is a property of one that IS imported
  for (const m of src.matchAll(/(?<![.\w$])([A-Z][A-Za-z0-9]*)\.(\w+)\s*\(/g)) {
    const ns = m[1];
    if (known.has(ns) || seen.has(ns)) continue;
    seen.add(ns);
    console.log(`${f}: '${ns}' is used but never imported or declared`);
    bad++;
  }
}

console.log(bad ? `\n${bad} broken import(s)` : 'all imports resolve');
process.exitCode = bad ? 1 : 0;
