/* His Exocharts keyboard grammar, and what we bind against it.
 *
 *   node tools/exo-hotkeys.mjs <snapshot-dir>     (or let exo-refresh pass it)
 *
 * His hotkey map is the one part of the store that is self-describing: each entry carries the key,
 * a human name and the action id. So it is the reference tool's complete keyboard contract, in its
 * own words, rather than something inferred from screenshots.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dir = process.argv[2] || '.';
const objs = JSON.parse(readFileSync(join(dir, 'parsed.json'), 'utf8'));

const chart = objs.find((o) => o.panLeft !== undefined || o.cancelDrawing !== undefined);
const dom = objs.find((o) => o.domAutoCenter !== undefined || o.domClearAll !== undefined);

// What we bind, read out of our own keymap table rather than assumed. That table is declarative -
// `{ keys: [...], label, run }` - and a row with NO `run` is deliberately rendered greyed on the
// reference card as "not bound yet". So the two states are tracked separately: a key we merely
// list is not a key we answer.
const src = readFileSync(join(root, 'web', 'lib', 'shortcuts.js'), 'utf8');

// His keys use DOM names; our card uses the symbols a person reads. Normalise to his vocabulary.
const NORMALISE = {
  '←': 'arrowleft', '→': 'arrowright', '↑': 'arrowup', '↓': 'arrowdown',
  pgup: 'pageup', pgdn: 'pagedown', esc: 'escape', del: 'delete',
};
const norm = (k) => {
  const low = String(k).toLowerCase();
  return NORMALISE[low] || NORMALISE[k] || low;
};

const oursBound = new Set();
const oursListed = new Set();
/** A chord as one comparable string: modifiers in fixed order, then the key. */
const chord = (keys) => {
  const mods = new Set();
  let base = '';
  for (const k of keys) {
    const low = String(k).toLowerCase();
    if (low === 'ctrl' || low === 'cmd' || low === 'meta') mods.add('ctrl');
    else if (low === 'shift') mods.add('shift');
    else if (low === 'alt') mods.add('alt');
    else base = norm(k);
  }
  return [...['ctrl', 'shift', 'alt'].filter((x) => mods.has(x)), base].join('+');
};

for (const m of src.matchAll(/\{\s*keys:\s*\[(.*?)\],\s*(?:alt:\s*\[(.*?)\],\s*)?label:[^}]*?\}/g)) {
  const row = m[0];
  const parse = (s) => (s ? [...s.matchAll(/'([^']*)'/g)].map((x) => x[1]) : null);
  const bound = /\brun:/.test(row);
  // `alt:` is a second accepted chord for the same action - our Redo takes Ctrl+Shift+Z or Ctrl+Y,
  // exactly as his does - so both are registered or the second reads as missing.
  for (const keys of [parse(m[1]), parse(m[2])]) {
    if (!keys || !keys.length) continue;
    const c = chord(keys);
    oursListed.add(c);
    if (bound) oursBound.add(c);
  }
}

/** His entry as the same comparable string. Ctrl and Cmd are one binding stated twice. */
const hisChord = (v) => {
  const keys = [];
  if (v.ctrlKey || v.metaKey) keys.push('Ctrl');
  if (v.shiftKey) keys.push('Shift');
  if (v.altKey) keys.push('Alt');
  keys.push(v.key);
  return chord(keys);
};

/** How the chord should read to a person. */
const pretty = (v) => {
  const parts = [];
  if (v.ctrlKey) parts.push('Ctrl');
  if (v.metaKey && !v.ctrlKey) parts.push('Cmd');
  if (v.shiftKey) parts.push('Shift');
  if (v.altKey) parts.push('Alt');
  parts.push(v.key);
  return parts.join('+');
};

const rows = (map) => Object.entries(map || {})
  .filter(([, v]) => v && typeof v === 'object' && v.key)
  .map(([id, v]) => ({ id, key: pretty(v), chord: hisChord(v), name: v.name || '', trigger: v.trigger || v.triggerInteraction || '' }))
  .sort((a, b) => a.name.localeCompare(b.name));

const chartRows = rows(chart);
const domRows = rows(dom);

const have = (c) => (oursBound.has(c) ? 'yes' : oursListed.has(c) ? 'listed, not bound' : '-');

const out = [];
out.push('# Exocharts keyboard grammar');
out.push('');
out.push('Read from his store. His hotkey map is the one self-describing part of it: every entry');
out.push('carries the key, a human name and the action id, so this is the reference tool stating its');
out.push('own keyboard contract rather than something inferred from screenshots.');
out.push('');
out.push('The last column is matched on the whole CHORD, read out of our own keymap table in');
out.push('`web/lib/shortcuts.js`. Modifiers count, and his Ctrl and Cmd entries are one binding stated');
out.push('twice for the two platforms. "yes" means the same chord does something in ours - not');
out.push('necessarily the same something, so read this as a coverage map, not a parity proof.');
out.push('');
out.push('## Chart  (' + chartRows.length + ' actions)');
out.push('');
out.push('| Key | What he calls it | Action id | We bind the key |');
out.push('|---|---|---|---|');
for (const r of chartRows) out.push('| `' + r.key + '` | ' + r.name + ' | `' + r.trigger + '` | ' + have(r.chord) + ' |');
out.push('');
out.push('## DOM  (' + domRows.length + ' actions)');
out.push('');
out.push('These drive a live order ladder. Several place or pull real orders, so they are recorded');
out.push('as reference and are deliberately NOT something to implement by copying.');
out.push('');
out.push('| Key | What he calls it | Action id |');
out.push('|---|---|---|');
for (const r of domRows) out.push('| `' + r.key + '` | ' + r.name + ' | `' + r.trigger + '` |');
out.push('');

const covered = chartRows.filter((r) => have(r.chord) === 'yes').length;
const listedOnly = chartRows.filter((r) => have(r.chord) === 'listed, not bound').length;
// Anchored on the heading rather than a line number: the intro grew by a line and a magic index
// dropped the coverage sentence into the middle of a paragraph.
const at = out.indexOf('## Chart  (' + chartRows.length + ' actions)');
out.splice(at, 0,
  'Coverage: **' + covered + ' of ' + chartRows.length + '** of his chart chords do something in ours'
  + (listedOnly ? ', and ' + listedOnly + ' more are on our reference card but not yet wired' : '')
  + '. The two with no binding at all are `D` (Dynamic Profile tool) and `E` (Linear regression'
  + ' tool) - both drawing tools we have not built, not missing keyboard wiring.',
  '');

writeFileSync(join(root, 'reference', 'EXO-HOTKEYS.md'), out.join('\n'));
console.log('chart actions: ' + chartRows.length + ', DOM actions: ' + domRows.length);
console.log('we bind ' + covered + ' of his chart keys; ' + listedOnly + ' listed but not wired');
console.log('no binding at all: ' + chartRows.filter((r) => have(r.chord) === '-').map((r) => r.key + '=' + r.name).join(', '));
