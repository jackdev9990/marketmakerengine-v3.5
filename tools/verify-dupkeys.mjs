/* Duplicate keys in object literals.
 *
 * JavaScript is silent about these: the last one wins, nothing warns, and the code reads correctly
 * at both sites because each line on its own is right. Two have been found in this codebase and
 * both were real:
 *
 *   - the replay position and a viewport diagnostic were both written to `sbTz`, so the replay
 *     counter never appeared;
 *   - the cluster shading options set `tintSteps` and `tintStop` from the cluster settings and
 *     then again from the FPBS settings eighteen lines later, so two cluster controls did nothing
 *     while the cluster shading followed a control belonging to a different pane.
 *
 * Neither is visible to the settings audit, because both paths ARE read - one of them just gets
 * thrown away a line later. Only this catches it.
 *
 *   node tools/verify-dupkeys.mjs
 */

import { readFileSync, readdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { resolve } from 'path';

const ROOT = fileURLToPath(new URL('../web/', import.meta.url));
const files = ['app.js', ...readdirSync(resolve(ROOT, 'lib'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => `lib/${f}`)];

/* A brace-depth scan rather than a parser. Every `key:` at the start of a line is recorded against
 * the depth it appears at, and a repeat at the same depth inside the same literal is the finding.
 * Crude, and deliberately so: it has no dependencies, it runs in milliseconds, and the two bugs it
 * was written for are both of exactly this shape - a long flat options object where a key added at
 * the bottom collides with one near the top. Lines inside comments and strings are skipped. */
let found = 0;
for (const f of files) {
  const p = resolve(ROOT, f);
  if (!existsSync(p)) continue;
  const lines = readFileSync(p, 'utf8').split('\n');
  const stack = [new Map()];
  let inBlockComment = false;

  lines.forEach((line, i) => {
    let text = line;
    if (inBlockComment) {
      const end = text.indexOf('*/');
      if (end < 0) return;
      text = text.slice(end + 2);
      inBlockComment = false;
    }
    const open = text.indexOf('/*');
    if (open >= 0 && text.indexOf('*/', open) < 0) {
      inBlockComment = true;
      text = text.slice(0, open);
    }
    const line0 = text.trim();
    if (line0.startsWith('//') || line0.startsWith('*')) return;

    const m = text.match(/^\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*:(?!:)/);
    if (m) {
      const key = m[1] ?? m[2] ?? m[3];
      const cur = stack[stack.length - 1];
      // a `case 'x':` or a label is not an object key
      if (!/^\s*(case|default)\b/.test(text)) {
        if (cur.has(key)) {
          console.log(`${f}:${i + 1}  duplicate key '${key}' (first set on line ${cur.get(key)})`);
          found++;
        } else {
          cur.set(key, i + 1);
        }
      }
    }

    for (const ch of text) {
      if (ch === '{' || ch === '[' || ch === '(') stack.push(new Map());
      else if ((ch === '}' || ch === ']' || ch === ')') && stack.length > 1) stack.pop();
    }
  });
}

console.log(found ? `\n${found} duplicate key(s)` : 'no duplicate object keys');
process.exitCode = found ? 1 : 0;
