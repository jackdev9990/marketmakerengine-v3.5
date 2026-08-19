/* Resolve every import in the client against the exports the target actually has.
 * A missing named export is a blank chart at runtime with one line in the console, so it is worth
 * catching before the browser does. */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../web/', import.meta.url));
const files = ['app.js', 'lib/draw.js', 'lib/panes.js', 'lib/menu.js', 'lib/settings.js',
  'lib/settings-dialog.js', 'lib/settings-layout.js', 'lib/window.js', 'lib/chrome.js',
  'lib/tabs.js', 'lib/viewport.js', 'lib/fallbacks.js'];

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
