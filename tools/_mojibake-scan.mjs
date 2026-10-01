/* Scan text files for double-encoded UTF-8 (mojibake) sequences. Prints file:line for each hit.
   The PowerShell pipeline mangles non-ASCII on the way through git archive / heredocs, so this
   walks the bytes directly: valid UTF-8 ellipsis is E2 80 A6; its double-encoded corpse is
   C3 A2 C2 80 C2 A6. Any C3-prefixed rune in source that should be ASCII is suspect.
   node tools/_mojibake-scan.mjs web/lib web */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['web/lib'];
const exts = new Set(['.js', '.ts', '.css', '.html', '.json', '.md']);
const skip = new Set(['node_modules', '.git', '_pick2', '_sqshots']);

/* runes that are LEGITIMATE in this codebase (house fonts render them): en-dash, arrows, box
   drawing, middle dot, degree, times, ellipsis... i.e. anything that decodes cleanly ONCE.
   We only flag RUNES THAT ARE THEMSELVES MOJIBAKE: decoded text containing 'Ã', 'â€', 'Â' runs,
   or the replacement char. */
const bad = /\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u0080/ ;
const hits = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) { walk(p); continue; }
    if (!exts.has(extname(name))) continue;
    const buf = readFileSync(p);
    const txt = buf.toString('utf8');
    /* double-encoded UTF-8 shows up as sequences like Ã¢/Ã©/Â· or â€˜ etc. */
    const re = /\u00C3\u00A2\u00C2?\u0080?|\u00C3\u00A2\u0080\u00A6|\u00C2\u00A0|\u00C3\u00A9|\u00C3\u00A8|\u00C3\u00BC|\u00C3\u00B6|\u00C3\u00A4/g;
    let m;
    while ((m = re.exec(txt)) !== null) {
      const line = txt.slice(0, m.index).split('\n').length;
      const ctx = txt.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\n/g, '\\n');
      hits.push(`${p}:${line}  …${ctx}…`);
      re.lastIndex = m.index + 1;
    }
    if (bad.test(txt) && !hits.some((h) => h.startsWith(p + ':'))) {
      const line = txt.slice(0, txt.search(bad)).split('\n').length;
      hits.push(`${p}:${line}  (generic C3/C2 prefix hit)`);
    }
  }
}
for (const r of roots) walk(r);
console.log(hits.length ? hits.join('\n') : 'no mojibake found');
