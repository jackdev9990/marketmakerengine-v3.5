/* Hold the Indicators menu to its contract.
 *
 *   node tools/verify-indmenu.mjs        (npm run verify:indmenu, and part of npm run check)
 *
 * The menu is generated from the same tables the rail and the toolbar use, which stops it
 * OFFERING something the chart does not have - and stops nothing else. Every rule below is a way
 * the window has already been wrong, or was one edit away from being wrong, with every other gate
 * green:
 *
 *   - a row whose id has no INDICATOR_META entry falls back to its rail abbreviation as its NAME,
 *     so the search menu - whose whole point is full names - would list a row called "Mrk";
 *   - a row without a note is one silent line in a column of sentences;
 *   - a category no row belongs to is a nav item whose answer is the empty state;
 *   - a row whose cat names no category can never be browsed to, only searched for;
 *   - a row the search cannot find by its own name or its own abbreviation is unreachable the
 *     way the window is actually used (see search-match.js for what "find" means);
 *   - a tool row arming a tool the palette does not have is a click that does nothing.
 */
/* chrome.js registers document-level singletons at load; give the import surface it may legally
 * touch, the same way verify-controls.mjs does. This gate reads exported tables; it never
 * renders. */
const noop = () => {};
globalThis.localStorage = {
  getItem: () => null, setItem: noop, removeItem: noop, length: 0, key: () => null,
};
globalThis.document = {
  addEventListener: noop, removeEventListener: noop,
  createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop }, appendChild: noop, setAttribute: noop }),
  createElementNS: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop }, appendChild: noop, setAttribute: noop }),
  querySelector: () => null, querySelectorAll: () => [],
  body: { appendChild: noop, contains: () => false },
  documentElement: { hasAttribute: () => false, getAttribute: () => null, classList: { add: noop, remove: noop, toggle: noop } },
};
globalThis.window = globalThis;
globalThis.addEventListener = noop;
globalThis.matchMedia = () => ({ matches: false, addEventListener: noop });
/* node's own navigator is a getter; overlay the two fields device.js asks about */
Object.defineProperty(globalThis, 'navigator', {
  value: { maxTouchPoints: 0, userAgent: 'node' }, configurable: true,
});
globalThis.innerWidth = 1600;
globalThis.innerHeight = 900;
globalThis.location = { search: '', hash: '', href: 'http://localhost:8080/', reload: noop };

const { defaults } = await import('../web/lib/settings.js');
const { INDICATORS, RAIL, INDICATOR_META } = await import('../web/lib/chrome.js');
const { CATS, TOOL_ROWS, catalogue } = await import('../web/lib/indicators-menu.js');
const { TOOLS } = await import('../web/lib/tools.js');
const { tokenise, rankOne } = await import('../web/lib/search-match.js');

let bad = 0;
const fail = (msg) => { console.log('  FAIL  ' + msg); bad++; };
const tree = defaults();

/* 1. Every control the rail or the toolbar declares carries full meta. The menu would not crash
 *    without it - it would fall back to the abbreviation, which is worse, because it ships. */
const ids = new Set([...INDICATORS, ...RAIL].map((c) => c.id));
for (const id of ids) {
  const m = INDICATOR_META[id];
  if (!m) { fail(`${id}: no INDICATOR_META entry - the menu would list its abbreviation as its name`); continue; }
  if (!m.name) fail(`${id}: meta has no name`);
  if (!m.cat) fail(`${id}: meta has no category`);
  if (!m.note) fail(`${id}: meta has no note - one silent row in a column of sentences`);
}

/* 2. The categories and the rows agree, in both directions. */
const catNames = new Set(CATS.map((c) => c.name));
const rows = catalogue();
for (const r of rows) {
  if (!catNames.has(r.cat)) fail(`${r.name}: category '${r.cat}' is not in the nav, so it cannot be browsed to`);
}
for (const c of CATS) {
  if (c.name === 'All') continue;
  if (!rows.some((r) => r.cat === c.name)) fail(`category '${c.name}' has no rows - a nav item whose answer is the empty state`);
}

/* 3. One name, one row. Two rows with one name are two controls the user cannot tell apart. */
const byName = new Map();
for (const r of rows) {
  if (byName.has(r.name)) fail(`'${r.name}' appears twice (${byName.get(r.name)} and ${r.id})`);
  else byName.set(r.name, r.id);
}

/* 4. The search finds every row by its own name and its own abbreviation - the two handles the
 *    window prints on the row itself. The record here mirrors what renderList feeds rankOne, so
 *    this fails when either side of that seam moves. */
for (const r of rows) {
  const record = {
    label: r.name, path: r.abbrev || r.id, page: r.cat,
    keywords: `${r.abbrev || ''} ${r.group || ''} ${r.note || ''}`,
  };
  for (const handle of [r.name, r.abbrev]) {
    if (!handle) continue;
    if (rankOne(record, tokenise(handle)) <= 0) {
      fail(`'${r.name}': searching its own ${handle === r.name ? 'name' : 'abbreviation'} ("${handle}") finds nothing`);
    }
  }
}

/* 5. The abbreviation column is 52px and right-aligned; a code longer than five characters
 *    leaves the column and starts a second ragged edge. */
for (const r of rows) {
  if ((r.abbrev || '').length > 5) fail(`${r.name}: abbreviation '${r.abbrev}' is longer than the column`);
}

/* 6. A tool row arms a tool the palette actually has, and a toggle row's path resolves.
 *    (verify-controls proves the paths drive their features; this proves the MENU's own rows,
 *    tool rows included, cannot go stale against either table.) */
for (const t of TOOL_ROWS) {
  if (!TOOLS.some((x) => x.id === t.tool)) fail(`tool row '${t.name}' arms '${t.tool}', which the palette does not have`);
  if (!t.note) fail(`tool row '${t.name}' has no note`);
  if (!catNames.has(t.cat)) fail(`tool row '${t.name}': category '${t.cat}' is not in the nav`);
}
for (const r of rows) {
  if (r.tool) continue;
  const [g, k] = (r.path || '').split('.');
  if (!tree[g] || !tree[g].fields[k]) fail(`${r.name}: path '${r.path}' is not in the settings tree`);
}

console.log(bad
  ? `\nindicators menu: ${bad} broken row(s)`
  : `indicators menu: ${rows.length} rows, ${CATS.length - 1} categories, every row named, noted, findable and wired`);
process.exitCode = bad ? 1 : 0;
