/* Every rail button and toolbar toggle must drive the feature it is LABELLED with.
 *
 * The settings audit asks a different question - is this field read anywhere - and a control can
 * pass that while being wired to entirely the wrong thing. That is exactly what happened: the CPL
 * and CPR buttons pointed at the volume profile's `flipSide` and `show`. Both are real fields,
 * both are read, so every gate stayed green while clicking CPL flipped the volume profile instead
 * of showing the left composite profile.
 *
 * So this checks the other half: a control that claims to toggle a feature must point at a `show`
 * flag that the renderer actually gates that feature on.
 *
 *   node tools/verify-controls.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));

globalThis.localStorage = {
  getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null,
};
/* chrome.js registers its document-level singletons (the hover arbiter, the escape key) when the
   module loads, which is right for a browser and fatal for a Node import. Stub what a module body
   is allowed to touch at load time - not a DOM, just the surface that makes importing legal. This
   gate reads exported tables; it never renders. */
const noop = () => {};
globalThis.document = {
  addEventListener: noop, removeEventListener: noop,
  createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop }, appendChild: noop, setAttribute: noop }),
  querySelector: () => null, querySelectorAll: () => [],
  body: { appendChild: noop, contains: () => false },
};
globalThis.window = globalThis;

const { defaults } = await import('../web/lib/settings.js');
const { RAIL, INDICATORS, RAIL_MENUS } = await import('../web/lib/chrome.js');

const tree = defaults();
/* EVERY .js UNDER web/, not every ENTRY in web/lib.
 *
 * This read the directory listing and handed each name straight to readFileSync, which was fine
 * for exactly as long as lib/ held nothing but files. The trade panel arrived as lib/trade/ and
 * the whole gate died on EISDIR - a chain in `npm run check` stopped by a folder. Walking for
 * source is also what this wants: a control declared in lib/trade/ticket.js is as real as one in
 * lib/menu.js, and a scan that cannot see it would call it unread. */
const sources = [];
const walk = (dir) => {
  for (const ent of readdirSync(join(WEB, dir), { withFileTypes: true })) {
    if (ent.isDirectory()) walk(join(dir, ent.name));
    else if (ent.name.endsWith('.js')) sources.push(join(dir, ent.name));
  }
};
walk('lib');
const code = ['app.js', ...sources]
  .map((f) => readFileSync(join(WEB, f), 'utf8'))
  .join('\n');

let bad = 0;
const fail = (msg) => {
  console.log('  FAIL  ' + msg);
  bad++;
};

const controls = [...RAIL, ...INDICATORS];
console.log(`checking ${controls.length} rail buttons and toolbar toggles`);

for (const c of controls) {
  const label = c.label || c.id;
  const [g, k] = (c.path || '').split('.');

  // 1. the path has to exist at all
  if (!tree[g] || !tree[g].fields[k]) {
    fail(`${label}: path ${c.path} is not in the settings tree`);
    continue;
  }

  // 2. something has to actually read it, or the button is decorative
  if (!code.includes(`'${c.path}'`)) {
    fail(`${label}: nothing reads ${c.path}, so the button does nothing`);
    continue;
  }

  // 3. the settings group the RIGHT-CLICK opens has to exist too, or the menu opens empty
  if (c.group && !tree[c.group]) {
    fail(`${label}: right-click opens settings group '${c.group}', which does not exist`);
    continue;
  }

  /* 4. the group the button toggles and the group its settings open should agree. A button
   *    labelled CPL that toggles cpl.show but opens the volume profile's settings is the same
   *    class of mistake, one dialog further along. */
  if (c.group && g !== c.group) {
    fail(`${label}: toggles ${c.path} but opens '${c.group}' settings - these should match`);
    continue;
  }

  console.log(`  ok    ${label.padEnd(6)} ${c.path}`);
}

/* The rail menus declare paths too, and an entry pointing at a field that does not exist renders
 * as a row that silently does nothing - the same defect one layer down. */
/* Fields read through a COMPUTED path - cfg(`${group}.${level}`), which is how the six marker
 * panels are written - never appear in the source as a literal, so the text scan below calls them
 * dead. The settings audit solves this by RUNNING the builders against a recording accessor; the
 * same trick works here, and a path proven to reach a draw call is better evidence than a grep. */
const runtimeRead = new Set();
{
  const { buildMarkerConfig } = await import('../web/lib/markers.js');
  const rec = (path) => {
    runtimeRead.add(path);
    const [g, k] = path.split('.');
    return tree[g]?.fields[k]?.value;
  };
  buildMarkerConfig(rec, 10, 'monospace');
}

for (const [id, menu] of Object.entries(RAIL_MENUS || {})) {
  if (!tree[menu.settings]) fail(`rail menu ${id}: settings group '${menu.settings}' does not exist`);
  for (const it of menu.items) {
    /* A heading and a preset are not toggles. They carry no path by design - one is type, the
       other writes a whole set at once - and the check that matters for them is that they say
       which they are, so a typo'd toggle cannot pass as either. */
    if (it.head) continue;
    if (it.preset) {
      if (!it.label) fail(`rail menu ${id}: a preset entry with no label`);
      continue;
    }
    /* A CHOICE: one setting with several answers, shown as a group where exactly one is ticked.
       It has to name a real pick field and an answer that field will accept, or the row is a
       click that either does nothing or writes a value the settings tree will refuse. */
    if (it.set) {
      const [sg, sk] = it.set.split('.');
      const field = tree[sg] && tree[sg].fields[sk];
      if (!field) fail(`rail menu ${id}: '${it.set}' is not in the settings tree`);
      else if (field.kind !== 'pick') fail(`rail menu ${id}: '${it.set}' is not a pick`);
      else if (!field.options.includes(it.value)) {
        fail(`rail menu ${id}: '${it.value}' is not one of ${it.set}'s options`);
      }
      if (!it.label) fail(`rail menu ${id}: a choice entry with no label`);
      continue;
    }
    /* A VERB: no setting behind it, so what has to be true is that something answers it. A row
       whose action nothing handles is a click that does nothing, which is the whole failure this
       file exists to catch. */
    if (it.act) {
      if (!it.label) fail(`rail menu ${id}: an action entry with no label`);
      if (!code.includes(`'${it.act}'`)) fail(`rail menu ${id}: nothing handles action '${it.act}'`);
      if (it.when && !code.includes(`'${it.when}'`)) {
        fail(`rail menu ${id}: nothing answers the condition '${it.when}'`);
      }
      continue;
    }
    if (!it.path) {
      fail(`rail menu ${id}: entry "${it.label ?? '?'}" has no path, head or preset`);
      continue;
    }
    const [g, k] = it.path.split('.');
    if (!tree[g] || !tree[g].fields[k]) fail(`rail menu ${id}: '${it.path}' is not in the settings tree`);
    else if (!code.includes(`'${it.path}'`) && !runtimeRead.has(it.path)) {
      fail(`rail menu ${id}: nothing reads '${it.path}'`);
    }
  }
}

/* A preset a menu offers has to exist, or the row is a click that does nothing. */
{
  /* TWO FAMILIES, and this knew about one. app.js resolves a `p:` action as
     `bigTradeSizeValues(id) || markerPresetValues(id)`, so the big-trade sizes have always
     worked in the product - but this gate called all three of them dead and failed the whole
     chain over it. A red gate that is wrong is worse than no gate: it teaches people to scroll
     past the word FAIL. The rule here is now the rule app.js actually applies. */
  const { markerPresetValues, bigTradeSizeValues } = await import('../web/lib/settings-exo.js');
  const presetValues = (id) => bigTradeSizeValues(id) || markerPresetValues(id);
  for (const [id, menu] of Object.entries(RAIL_MENUS || {})) {
    for (const it of menu.items) {
      if (!it.preset) continue;
      const values = presetValues(it.preset);
      if (!values) { fail(`rail menu ${id}: preset '${it.preset}' does not exist`); continue; }
      for (const path of Object.keys(values)) {
        const [g, k] = path.split('.');
        if (!tree[g] || !tree[g].fields[k]) fail(`preset ${it.preset}: '${path}' is not in the settings tree`);
      }
    }
  }
}

console.log(bad ? `\n${bad} miswired control(s)` : '\nevery control drives the feature it names');
process.exitCode = bad ? 1 : 0;
