/* HOW DEEP THE MODULE GRAPH IS, which on HTTP/1.1 is what a first load actually costs.
 *
 * A browser cannot ask for a module it has not seen imported yet, so a graph N levels deep costs
 * N round trips before the last file is even requested - whatever the bandwidth. On a 170ms 4G
 * round trip that is the number that matters, not the byte count. */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const WEB = 'web';
const entry = join(WEB, 'app.js');
const depth = new Map();
const size = new Map();
const seen = new Set();

function importsOf(file) {
  let src;
  try { src = readFileSync(file, 'utf8'); } catch { return []; }
  size.set(file, src.length);
  const out = [];
  for (const m of src.matchAll(/^\s*(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]/gm)) out.push(m[1]);
  for (const m of src.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]);
  return out.filter((p) => p.startsWith('.') || p.startsWith('/'))
    .map((p) => (p.startsWith('/') ? join(WEB, p) : resolve(dirname(file), p)));
}

const queue = [[entry, 0]];
while (queue.length) {
  const [file, d] = queue.shift();
  if (seen.has(file) && depth.get(file) <= d) continue;
  seen.add(file);
  depth.set(file, Math.min(depth.get(file) ?? Infinity, d));
  for (const dep of importsOf(file)) queue.push([dep, d + 1]);
}

const byDepth = new Map();
for (const [f, d] of depth) {
  if (!byDepth.has(d)) byDepth.set(d, []);
  byDepth.get(d).push(f);
}
const max = Math.max(...depth.values());
let bytes = 0;
for (const s of size.values()) bytes += s;
console.log(`${depth.size} modules, ${(bytes / 1024).toFixed(0)} KB of source, graph is ${max + 1} levels deep`);
for (let d = 0; d <= max; d++) {
  const files = (byDepth.get(d) || []).sort();
  const kb = files.reduce((a, f) => a + (size.get(f) || 0), 0) / 1024;
  console.log(`  level ${d}: ${String(files.length).padStart(3)} modules, ${kb.toFixed(0).padStart(5)} KB   ${files.slice(0, 4).map((f) => f.split(/[\/]/).pop()).join(' ')}${files.length > 4 ? ' ...' : ''}`);
}
console.log(`\nOn a 170ms round trip that is at least ${((max + 1) * 0.17).toFixed(1)}s of pure latency before the last module is even asked for.`);
console.log(existsSync(join(WEB, 'app.js')) ? '' : 'no web/app.js - run from the repo root');
