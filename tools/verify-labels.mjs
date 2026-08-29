/* ONE NAME PER DOOR.
 *
 * views.js is the table every door is supposed to read, and twice now a door has kept its own
 * copy of a name instead: the icons drifted first, then the map ended up spelled "Liq Map" in the
 * table and "Liquidation map" in the desktop chooser. The chooser's copy is only a FALLBACK - the
 * table wins at paint - so the disagreement was invisible in the UI and visible only in a diff.
 * That is the worst shape a naming bug can take: correct-looking source, wrong-looking product.
 *
 * So the copies are checked against the table rather than trusted. Fallbacks are allowed to exist
 * (a view the table does not know still needs a name) - they are not allowed to CONTRADICT. */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { VIEWS, viewLabel } = await import(pathToFileURL('web/lib/views.js').href);
const known = new Map(VIEWS.map((v) => [v.view.replace(/:$/, ''), v.label]));

let bad = 0;
const ok = (m) => console.log(`   ok   ${m}`);
const fail = (m) => { console.log(`  FAIL  ${m}`); bad++; };

/* The desktop chooser: `{ label: 'X', view: 'y' }` rows, painted through viewLabel(v.view, v.label). */
const newtab = readFileSync('web/lib/newtab.js', 'utf8');
let rows = 0, drift = 0;
for (const m of newtab.matchAll(/\{\s*label:\s*'([^']+)',\s*view:\s*'([^']+)'/g)) {
  const [, label, view] = m;
  rows++;
  const want = viewLabel(view, label);
  if (want !== label) { fail(`the chooser calls '${view}' "${label}", the table calls it "${want}"`); drift++; }
}
if (!rows) fail('found no view rows in the chooser - this check stopped reading anything');
else if (!drift) ok(`the chooser agrees with the table  ${rows} rows`);

/* app.js's VIEW_NAMES: what a view calls itself in the tab strip. */
const app = readFileSync('web/app.js', 'utf8');
const block = app.match(/const VIEW_NAMES = \{([\s\S]*?)\};/);
if (!block) fail('VIEW_NAMES is gone from app.js - this check stopped reading anything');
else {
  let names = 0, off = 0;
  for (const m of block[1].matchAll(/'?([a-zA-Z:]+)'?:\s*'([^']+)'/g)) {
    const [, view, label] = m;
    if (!known.has(view)) continue;
    names++;
    if (known.get(view) !== label) { fail(`the tab strip calls '${view}' "${label}", the table calls it "${known.get(view)}"`); off++; }
  }
  if (!names) fail('VIEW_NAMES named no view the table knows');
  else if (!off) ok(`the tab strip agrees with the table  ${names} names`);
}

/* A renamed view must still answer to what saved workspaces call it. Every old spelling stays in
   the restore chain; the check is that the CURRENT one is in there at all. */
const restore = app.match(/if \(name === [\s\S]{0,400}?t\.view = 'liqmap'/);
let missing = 0;
for (const [view, label] of known) {
  if (view === 'wallet') continue;
  const spoken = app.includes("name === '" + label + "'");
  if (!spoken) fail(`nothing restores a saved tab named "${label}" - it would reopen on the chooser`), missing++;
}
if (!missing) ok(`every view's current name is answered on restore  ${known.size - 1} views`);
void restore;

process.exit(bad ? 1 : 0);
