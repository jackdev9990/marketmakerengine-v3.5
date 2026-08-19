/* Resolve every import in the client against the exports the target actually has.
 * A missing named export is a blank chart at runtime with one line in the console, so it is worth
 * catching before the browser does. */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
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
 * importer dies with it. Importing under Node surfaces it - these modules touch `document` at
 * import time, so a ReferenceError means the file parsed fine and only the DOM is missing, while
 * a SyntaxError is a genuinely broken file. */
for (const f of files) {
  const p = resolve(ROOT, f);
  if (!existsSync(p)) continue;
  try {
    await import(pathToFileURL(p).href);
  } catch (err) {
    if (err instanceof SyntaxError) {
      console.log(`${f}: SYNTAX ERROR - ${err.message}`);
      bad++;
    }
  }
}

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
console.log(bad ? `\n${bad} broken import(s)` : 'all imports resolve');
process.exitCode = bad ? 1 : 0;
