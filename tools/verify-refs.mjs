/* Catch a function that is CALLED but never imported.
 *
 * openIndicatorDialog went missing from app.js's import list during a refactor. Every call site
 * still parsed, every import path still resolved, the module graph still booted, and the settings
 * audit still passed - because the reference only runs when someone clicks. The first person to
 * find it was the owner, twice.
 *
 * So: gather every name the lib modules export, find every call in the app's own files, and assert
 * each one is either imported there or defined there. Crude next to a real linter, and it catches
 * precisely the failure that got through everything else.
 */
import { readFileSync, readdirSync } from 'node:fs';

const libFiles = readdirSync('web/lib').filter((f) => f.endsWith('.js'));

/* Every name exported by a lib module. */
const exported = new Map(); // name -> file
for (const f of libFiles) {
  const src = readFileSync(`web/lib/${f}`, 'utf8');
  for (const m of src.matchAll(/^export\s+(?:async\s+)?function\s+(\w+)/gm)) exported.set(m[1], f);
  for (const m of src.matchAll(/^export\s+(?:const|let)\s+(\w+)\s*=\s*(?:\(|async|function)/gm)) exported.set(m[1], f);
}

const targets = ['web/app.js', 'web/shell.js', ...libFiles.map((f) => `web/lib/${f}`)];
const problems = [];

for (const path of targets) {
  /* Comments describe code; they do not call it. A doc line saying "profile.js tpo() output" is
     not a missing import, and treating it as one is how a checker gets ignored. */
  const src = readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
  const self = path.split('/').pop();

  /* Names this file imports, plus names it defines itself. */
  const local = new Set();
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name) local.add(name);
    }
  }
  for (const m of src.matchAll(/import\s+\*\s+as\s+(\w+)/g)) local.add(m[1]);
  for (const m of src.matchAll(/(?:^|\s)(?:export\s+)?(?:async\s+)?function\s+(\w+)/gm)) local.add(m[1]);
  for (const m of src.matchAll(/(?:^|\s)(?:const|let|var)\s+(\w+)\s*=/gm)) local.add(m[1]);
  for (const m of src.matchAll(/(\w+)\s*\(.*?\)\s*\{/g)) local.add(m[1]);   // object method shorthand
  /* ...and names DESTRUCTURED out of something: a parameter object, an import, a return value.
   *
   * startGlide({ vx, step, onDone }) takes a `step` callback, and calling it inside that function
   * is not a call to replay.js's exported step() - but to a scan that only reads declarations the
   * two are identical. This is deliberately loose, collecting every destructured name in the file
   * rather than tracking scope: the cost of a false NEGATIVE is one missing import that the next
   * check catches, and the cost of a false positive is a gate people learn to ignore. */
  for (const m of src.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/[:=\s]/)[0];
      if (name) local.add(name);
    }
  }
  // a destructured PARAMETER list: function f({ step, onDone }) or ({ step }) => ...
  for (const m of src.matchAll(/\(\s*\{([^}]*)\}\s*(?:=[^)]*)?\)\s*(?:=>|\{)/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/[:=\s]/)[0];
      if (name) local.add(name);
    }
  }

  for (const m of src.matchAll(/(?<![.\w])(\w+)\s*\(/g)) {
    const name = m[1];
    if (!exported.has(name)) continue;         // not something a lib module exports
    if (exported.get(name) === self) continue; // its own definition
    if (local.has(name)) continue;             // imported or defined here
    problems.push(`${path}: calls ${name}() (exported by lib/${exported.get(name)}) without importing it`);
  }
}

const unique = [...new Set(problems)];
console.log(`lib exports tracked: ${exported.size}`);
console.log(`unimported calls:    ${unique.length}`);
if (unique.length) console.log(unique.map((p) => '  ' + p).join(String.fromCharCode(10)));
process.exitCode = unique.length ? 1 : 0;
