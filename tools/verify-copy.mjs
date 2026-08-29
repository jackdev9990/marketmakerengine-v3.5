/* The words the product says out loud, held to the same bar as the pixels.
 *
 * Three things make a settings panel read as machine-written rather than shipped, and all three
 * were in here before this gate existed:
 *
 *   ESSAY      a note is a hint, not a paragraph. The DOM & Tape note ran 538 characters and the
 *              heatmap note 760 - build notes pasted into the window, always visible, above the
 *              controls the user came for.
 *
 *   SHOUTING   emphasis written as ALL CAPS mid-sentence - "the LENGTH of the bar", "drawn against
 *              TIME", "accumulated BITS of information". No shipping product does this; a UI that
 *              does reads as a draft.
 *
 *   BUILD TALK the workshop leaking into the window: "the reference", "the manual", "the
 *              warehouse", "not by us", "this is not built rather than shown". The user did not
 *              come here to read why something was hard.
 *
 * Both channels carry it: the always-visible `note` at the top of a dialog page, and the help
 * line under an individual settings row - the CVD type row shipped a four-line paragraph.
 *
 * Plus the two structural versions of the same problem: a TAB whose only content is a note
 * explaining why the tab is empty (four of those shipped), and one control wearing two different
 * names - Title Case in the Show menu, sentence case in the settings dialog, same toggle.
 *
 *   node tools/verify-copy.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defaults } from '../web/lib/settings.js';

let bad = 0;
const fail = (msg) => { console.error('  ' + msg); bad++; };

/* Real acronyms and instrument names. Anything else in caps mid-sentence is emphasis. */
const ACRONYM = /^(CVD|VWAP|AVWAP|POC|NPOC|VAH|VAL|VA|USD|USDT|USDC|OHLC|FPBS|CPL|CPR|TPO|FRVP|DOM|OI|IM|TC|NL|NS|UTC|GMT|API|WS|CSV|PNG|PDF|HTF|LTF|ATR|EMA|SMA|WMA|RSI|MACD|BTC|ETH|SOL|HYPE|BTCUSD|BTCUSDT|ETHUSD|HIP|PNL|ID|URL|ISO|IBM|CME|NYSE|LH|PF|TSize|DBars|REKT)$/;
const BUILD_TALK = /\bthe reference\b|\bthe manual\b|\bwarehouse\b|\bpre-rewrite\b|\bnot built\b|\bnot by us\b|\bwe ship\b|\bthis codebase\b|\bOWNER\b/;
const MAX = 350;
/* A settings help string sits under one row and is read while deciding one thing. */
const MAX_HELP = 500;

const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) { if (!/node_modules|fonts/.test(p)) walk(p); }
    else if (/\.js$/.test(f)) files.push(p);
  }
})('web');

/* ------------------------------------------------------- 1. the notes themselves */

let notes = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  const re = /note:\s*(['"])((?:\\.|(?!\1)[\s\S])*?)\1/g;
  let m;
  while ((m = re.exec(src))) {
    const s = m[2];
    const at = f + ':' + src.slice(0, m.index).split('\n').length;
    notes++;
    if (s.length > MAX) fail(`${at} note runs ${s.length} chars (max ${MAX}): "${s.slice(0, 70)}..."`);
    const caps = (s.match(/\b[A-Z]{3,}\b/g) || []).filter((w) => !ACRONYM.test(w));
    if (caps.length) fail(`${at} shouts in caps [${[...new Set(caps)].join(', ')}]: "${s.slice(0, 70)}..."`);
    if (BUILD_TALK.test(s)) fail(`${at} talks about the build: "${s.match(BUILD_TALK)[0]}" in "${s.slice(0, 70)}..."`);
  }
}

/* ------------------------------------------- 2. no tab that is only an explanation */

for (const f of files) {
  const src = readFileSync(f, 'utf8');
  const re = /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*rows:\s*\[([\s\S]*?)\]\s*\}/g;
  let m;
  while ((m = re.exec(src))) {
    const rows = m[3];
    if (!/note:/.test(rows)) continue;
    /* A row that is a settings path is a quoted string that is not a note/head value. */
    const controls = rows.replace(/(note|head):\s*(['"])(?:\\.|(?!\2)[\s\S])*?\2/g, '');
    if (!/['"`]/.test(controls)) {
      fail(`${f}:${src.slice(0, m.index).split('\n').length} tab '${m[2]}' holds no controls, only a note explaining itself`);
    }
  }
}

/* ------------- 3. the same rules for the help under a settings row, which is
                     the other channel the same essays were written into */

const tree = defaults();
let helps = 0;
for (const [g, group] of Object.entries(tree)) {
  for (const [k, f] of Object.entries(group.fields)) {
    for (const [what, s, cap] of [['help', f.help, MAX_HELP], ['label', f.label, 80]]) {
      if (!s) continue;
      if (what === 'help') helps++;
      const at = `${g}.${k} [${what}]`;
      if (s.length > cap) fail(`${at} runs ${s.length} chars (max ${cap}): "${s.slice(0, 70)}..."`);
      const caps = [...new Set((s.match(/\b[A-Z]{3,}\b/g) || []).filter((w) => !ACRONYM.test(w)))];
      if (caps.length) fail(`${at} shouts in caps [${caps.join(', ')}]: "${s.slice(0, 70)}..."`);
      if (BUILD_TALK.test(s)) fail(`${at} talks about the build: "${s.match(BUILD_TALK)[0]}" in "${s.slice(0, 70)}..."`);
    }
  }
}

/* ---------------------------- 4. one control, one name, in the menu and the dialog */

/* Deliberate: the menu keeps the wording the chart's users already know, the dialog says what
   the switch does. */
const ALLOW = new Set(['chart.showTimer', 'markers.utcDayLabel']);
const menu = readFileSync('web/lib/menu.js', 'utf8');
let pairs = 0;
for (const m of menu.matchAll(/label:\s*'([^']+)'\s*,\s*path:\s*'([^']+)'/g)) {
  const [, label, path] = m;
  /* Only entries phrased as the toggle itself. An Indicators entry names the indicator - "TPO -
     Time Price Opportunity Profile" - while its settings row is the checkbox that turns it on;
     those are two different sentences about one feature and are meant to differ. */
  if (!/^(Show|Snap|Hide|Lock|Auto) /.test(label)) continue;
  if (ALLOW.has(path)) continue;
  const [g, k] = path.split('.');
  const field = tree[g]?.fields?.[k];
  if (!field?.label) continue;
  pairs++;
  const a = label.replace(/^[A-Za-z ]+ - /, '').trim();
  if (a !== field.label.trim()) {
    fail(`${path} is named two ways: menu "${label}", settings "${field.label}"`);
  }
}

console.log(`checked ${notes} notes, ${helps} settings help strings and ${pairs} menu/settings label pairs`);
if (bad) { console.error(`\n${bad} copy problem${bad === 1 ? '' : 's'}`); process.exit(1); }
console.log('copy reads as product, not as build notes');
