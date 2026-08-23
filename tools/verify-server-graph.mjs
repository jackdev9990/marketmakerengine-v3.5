/* Can the SERVER's module graph be resolved, from the entry point, in this tree?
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
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url)));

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

if (missing.length) {
  console.log(`server graph: ${missing.length} import(s) resolve to nothing in ${root}`);
  for (const m of missing) console.log(`  ${m.from}  ->  ${m.spec}`);
  console.log('');
  console.log('  This is what a half-committed feature looks like: the file exists in the working');
  console.log('  tree and not in the commit. The service will crash-loop on ERR_MODULE_NOT_FOUND');
  console.log('  and every page will answer 502. Commit the missing module, or drop the import.');
  process.exitCode = 1;
} else {
  console.log(`server graph: ${visited.size} modules, ${edges} imports, all resolve`);
}
