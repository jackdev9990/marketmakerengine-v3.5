/* Can the SERVER's module graph be resolved AND can every name it imports actually be found?
 *
 *   node tools/verify-server-graph.mjs [dir]     (npm run verify:server, and part of npm run check)
 *
 * WHY THIS EXISTS, and it is not hypothetical: liquiditycharts.xyz was down on 2026-08-23 because
 * `src/live/hlLiq.ts` imported `./hlTwap.js` and `src/live/hlTwap.ts` had never been committed. The
 * service crash-looped on ERR_MODULE_NOT_FOUND, nginx answered 502 for every request including the
 * home page, and the other site on the box carried on fine, which is what makes it look like a
 * routing problem rather than a boot problem.
 *
 * EVERY EXISTING CHECK PASSED, and each for the same reason. `npm run typecheck` reads the WORKING
 * TREE, where the uncommitted file is sitting right there. So does `npm run verify:imports`, which
 * covers web/ only in any case. And `tools/boot-check.mjs` - the guard deploy.sh runs against the
 * extracted archive precisely to catch a half-committed feature - imports `web/app.js`, the browser
 * graph. Nothing looked at the server's.
 *
 * So this walks it: from the entry point, follow every relative import, and fail on the first
 * specifier that resolves to no file. Statically, by reading text - nothing here is imported, and
 * nothing runs. That matters, because importing the server opens sockets, binds a port and starts
 * writing to the archive, none of which a deploy check may do.
 *
 * Point it at a directory to check a tree other than this one, which is how deploy.sh runs it
 * against an extraction of the exact archive being shipped rather than against the tree it was
 * built from. That difference IS the bug.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/* The directory argument is the first NON-FLAG one: `--list` may be given with or without it. */
const dirArg = process.argv.slice(2).find((a) => !a.startsWith('-'));
const root = resolve(dirArg ?? fileURLToPath(new URL('..', import.meta.url)));

/* The entry points a deploy actually starts. The server is the one that took the site down; the
   CLI entries are here because a broken import in one is a repair tool that fails at the moment
   somebody needs it, which is the worst time to find out. */
const ENTRIES = [
  'src/server/index.ts',
  'src/cli/repair-journal.ts',
  'src/cli/verify-tape.ts',
  'src/cli/backfill.ts',
];

/* tsx resolves a `./x.js` specifier to `x.ts` on disk, which is why the source is written that way
   and why a naive existsSync on the specifier would report every import in the tree as missing. */
const CANDIDATES = ['', '.ts', '.tsx', '.js', '.mjs', '.cjs', '/index.ts', '/index.js'];

function resolveSpec(fromFile, spec) {
  const base = resolve(dirname(fromFile), spec);
  const swapped = spec.endsWith('.js') ? base.slice(0, -3) : base;
  for (const stem of new Set([swapped, base])) {
    for (const ext of CANDIDATES) {
      const p = stem + ext;
      if (existsSync(p) && statSync(p).isFile()) return p;
    }
  }
  return null;
}

/* Import forms that name a module, static and dynamic. Type-only imports count: tsx strips them,
   but a `import type { X } from './gone.js'` is still a lie about the tree, and the next edit that
   makes it a value import is an outage. */
const SPEC_PATTERNS = [
  /(?:^|\n)\s*import\s+[^'"\n]*?from\s*['"]([^'"]+)['"]/g,
  /(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g,
  /(?:^|\n)\s*export\s+[^'"\n]*?from\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

const missing = [];
const visited = new Set();
let edges = 0;

function walk(file) {
  if (visited.has(file)) return;
  visited.add(file);
  let src;
  try { src = readFileSync(file, 'utf8'); } catch { return; }
  for (const re of SPEC_PATTERNS) {
    for (const m of src.matchAll(re)) {
      const spec = m[1];
      /* Bare specifiers are packages, and whether node_modules holds them is npm's business and
         already answered loudly at install time. Only this tree's own files are in scope. */
      if (!spec.startsWith('.')) continue;
      edges++;
      const target = resolveSpec(file, spec);
      if (!target) missing.push({ from: file.slice(root.length + 1), spec });
      else walk(target);
    }
  }
}

for (const entry of ENTRIES) {
  const p = join(root, entry);
  if (!existsSync(p)) {
    /* An entry that is not there at all is the same class of problem and worth the same noise. */
    missing.push({ from: '(entry list)', spec: entry });
    continue;
  }
  walk(p);
}

/* ------------------------------------------------------ and the NAMES, not just the files
 *
 * A FILE THAT EXISTS IS NOT ENOUGH, learned the same night as the rest of this and the same way:
 * `src/server/index.ts` imported `hasBigTradeCache` from `./bigtrades.js`, the file was there, and
 * the module simply did not export that name yet. Node does not find out at resolve time - it
 * throws at LINK time, "does not provide an export named", exit 1, and the service crash-looped
 * exactly as if the file had been missing. The check above passed it, because the file resolved.
 *
 * This is the same shape as the missing module: two files, one commit, and only half of it landed.
 *
 * DELIBERATELY CONSERVATIVE. A false positive here aborts a deploy for a bug that is not there,
 * which is worse than the bug - so anything this cannot read with confidence is SKIPPED rather than
 * failed: a module that re-exports from a package, a namespace import, a default import, a dynamic
 * name. It only fails when it has read the whole target and the name is definitely not in it.
 */
const exportsOf = (src) => {
  const out = new Set();
  /* Declarations. `export type` and `export interface` count: an import of a type that is not
     there is still a lie about the module, and tsc will say so. */
  for (const m of src.matchAll(/^\s*export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
    out.add(m[1]);
  }
  /* Lists, with or without a rename: `export { a, b as c }`. The name the OUTSIDE sees is what
     counts, so a rename exports its right-hand side. */
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const bits = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/);
      const name = (bits[1] ?? bits[0] ?? '').trim();
      if (name) out.add(name);
    }
  }
  if (/export\s+default/.test(src)) out.add('default');
  return out;
};

/* A module this cannot fully account for. `export * from` means its surface includes somebody
   else's, and following that correctly is more machinery than this needs - so its importers are
   simply not name-checked. */
const opaque = (src) => /export\s*\*\s*from/.test(src);

const nameMisses = [];
let namesChecked = 0;
for (const file of visited) {
  let src;
  try { src = readFileSync(file, 'utf8'); } catch { continue; }
  for (const m of src.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const spec = m[2];
    if (!spec.startsWith('.')) continue;
    const target = resolveSpec(file, spec);
    if (!target) continue;
    let targetSrc;
    try { targetSrc = readFileSync(target, 'utf8'); } catch { continue; }
    if (opaque(targetSrc)) continue;
    const have = exportsOf(targetSrc);
    for (const raw of m[1].split(',')) {
      const wanted = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]?.trim();
      if (!wanted) continue;
      namesChecked++;
      if (!have.has(wanted)) {
        nameMisses.push({ from: file.slice(root.length + 1), spec, name: wanted });
      }
    }
  }
}

/* --list: print every file the server's graph reaches, one relative path per line, and say
   nothing else.
 *
 * This is what lets deploy.sh answer a question it could not ask before: does this deploy touch
 * the RUNNING PROCESS, or only the files it serves off disk? A deploy that changes nothing in
 * this list needs no restart, and a restart is the thing users feel - every open stream on the
 * site dies with it. Derived from the graph rather than from a hand-written "server paths" list,
 * because the graph reaches into web/ (session-time.js is imported by the server) and a hand list
 * would go stale the first time that happened again. */
if (process.argv.includes('--list')) {
  for (const f of [...visited].sort()) console.log(f.slice(root.length + 1).split(sep).join('/'));
  process.exit(missing.length ? 1 : 0);
}

if (missing.length || nameMisses.length) {
  if (missing.length) {
    console.log(`server graph: ${missing.length} import(s) resolve to nothing in ${root}`);
    for (const m of missing) console.log(`  ${m.from}  ->  ${m.spec}`);
  }
  if (nameMisses.length) {
    console.log(`server graph: ${nameMisses.length} import(s) name something the module does not export`);
    for (const m of nameMisses) console.log(`  ${m.from}  ->  ${m.spec}  has no export "${m.name}"`);
  }
  console.log('');
  console.log('  This is what a half-committed feature looks like: both halves exist in the working');
  console.log('  tree and only one of them is in the commit. The service crash-loops - on');
  console.log('  ERR_MODULE_NOT_FOUND for a missing file, or "does not provide an export named" for');
  console.log('  a missing name - and every page answers 502. Commit the other half, or drop the');
  console.log('  import.');
  process.exitCode = 1;
} else {
  console.log(`server graph: ${visited.size} modules, ${edges} imports, ${namesChecked} names, all resolve`);
}
