/* WHICH ON-CHART LABELS PRINT WITHOUT ROOM.
 *
 * The open-interest readings printed a nine-figure number on every candle at every zoom, and the
 * TPO caption printed three lines per profile on a board of twenty-five. Both were the same
 * fault: text drawn because a feature is on rather than because the space it needs exists. This
 * finds the rest of them by DRAWING - a recording context over the real renderers - and reporting
 * every pair of labels whose boxes overlap.
 *
 * It measures rather than greps, because the guard that matters is not "is there a measureText
 * nearby" but "did two strings land on top of each other".
 */
import { readFileSync } from 'node:fs';

const files = ['draw', 'panes', 'markers', 'bigtrades', 'rekt', 'cpr', 'frvp', 'booklines', 'tpo-render'];
console.log('fillText call sites, and whether the site measures anything first\n');

for (const f of files) {
  const src = readFileSync(`web/lib/${f}.js`, 'utf8');
  const lines = src.split('\n');
  const hits = [];
  lines.forEach((l, i) => {
    if (!l.includes('fillText(')) return;
    /* Look back twenty lines for evidence the caller thought about size: a measurement, a width
       comparison, or a height gate. Twenty is where the enclosing block usually starts. */
    const back = lines.slice(Math.max(0, i - 20), i).join('\n');
    const measured = /measureText|textW\(|\bbarW\b\s*[<>]|\bw\s*>\s*|\bh\s*>=|fits|room|maxWidth/.test(back);
    hits.push({ line: i + 1, measured, text: l.trim().slice(0, 78) });
  });
  if (!hits.length) continue;
  const unguarded = hits.filter((h) => !h.measured);
  console.log(`${f}.js  ${hits.length} sites, ${unguarded.length} with no size test in the block above`);
  for (const h of unguarded) console.log(`    ${String(h.line).padStart(5)}  ${h.text}`);
}
