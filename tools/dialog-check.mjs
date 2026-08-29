const noop = () => {};
const mk = () => {
  const n = {
    /* The stub's style has to behave like a CSSStyleDeclaration, not like a plain object: code
       that sets a custom property through setProperty threw here and the failure was read as a
       broken dialog for weeks. A stub that cannot do what the real thing does produces false
       alarms, which is worse than no check at all. */
    style: new Proxy({}, {
      get: (t, k) => (k === 'setProperty' || k === 'removeProperty' ? () => {}
        : k === 'getPropertyValue' ? () => '' : t[k] ?? ''),
      set: (t, k, v) => { t[k] = v; return true; },
    }),
    dataset: {}, className: '', textContent: '', innerHTML: '', value: '',
    checked: false, options: [], children: [],
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    append: (...c) => n.children.push(...c), appendChild: (c) => { n.children.push(c); return c; },
    /* replaceChildren is how anything that re-renders its own contents does it - the replay
       transport swaps its play/pause glyph this way every frame. A stub missing it fails a module
       that is correct in every browser, which is the false alarm this file's header warns about. */
    replaceChildren: (...c) => { n.children = c; },
    prepend: (...c) => { n.children.unshift(...c); },
    insertBefore: (c) => { n.children.push(c); return c; },
    addEventListener: noop, setAttribute: noop, removeAttribute: noop, remove: noop,
    querySelector: () => null, querySelectorAll: () => [], focus: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    /* Canvas. The colour picker paints its saturation field into one, and a stub without
       getContext fails a module that is correct in a browser - which is the false alarm this
       file's own header warns about. */
    getContext: () => new Proxy({}, {
      get: (t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop: noop })
        : k === 'measureText' ? () => ({ width: 20 })
          : k in t ? t[k] : noop),
      set: (t, k, v) => { t[k] = v; return true; },
    }),
    width: 0, height: 0,
  };
  return n;
};
globalThis.addEventListener = noop;
globalThis.innerWidth = 1600; globalThis.innerHeight = 900;
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.document = {
  createElement: mk, createElementNS: mk, addEventListener: noop,
  /* A fragment behaves like an element here: children in, appended as one. The favourite star
     builds its two glyphs into one (icons.js starGlyphs), and a stub without it fails a module
     that is correct in every browser - the false alarm the header above warns about. */
  createDocumentFragment: mk,
  /* The object tree renders into a panel that lives in the page rather than into a window it
     creates, so it looks its host up by id. */
  getElementById: () => mk(),
  body: mk(), documentElement: { style: { setProperty: noop, removeProperty: noop }, dataset: {} },
  querySelectorAll: () => [],
};

const { defaults } = await import('../web/lib/settings.js');
const { openSettingsDialog } = await import('../web/lib/settings-dialog.js');
const { openIndicatorDialog } = await import('../web/lib/indicator-dialog.js');
const settings = defaults();
const api = { settings, apply: noop, replaceSettings: noop, openSettings: noop };

/* EVERY group in the tree, discovered rather than listed. A hand-kept list silently stops
   covering the group added after it was written - which is how a dialog ships broken. */
const ALL_GROUPS = Object.keys(settings);
let ok = 0;
let bad = 0;
for (const id of ALL_GROUPS) {
  try { openSettingsDialog(id, api); ok++; }
  catch (e) { console.error(`  settings group ${id}: THREW ${e.message}`); bad++; }
}
/* AND THE PAGE STAYS SCANNABLE.
 *
 * Every field in the tree carries an explanation, and for a long time every one of them printed
 * under its own row - fifteen controls, sixty lines of prose, a page nobody could scan. The
 * sentence lives behind a mark on the row now (see addHelp), and the failure mode of that change
 * is silent: a future row that appends its help straight into the page looks perfectly fine in a
 * diff and undoes the whole thing one row at a time.
 *
 * So the shape is asserted rather than remembered. A freshly rendered page holds NO help block at
 * all - the block is built the moment the mark is pressed and not before - and any page carrying a
 * field with help carries the mark that reaches it.
 */
const { renderPage } = await import('../web/lib/settings-dialog.js');
const { PAGES: LAYOUT_PAGES } = await import('../web/lib/settings-layout.js');

const walkNodes = (n, out = []) => {
  out.push(n);
  for (const c of n.children || []) walkNodes(c, out);
  return out;
};
const hasClass = (n, c) => String(n.className || '').split(' ').includes(c);
/* What the layout says this page can explain: a plain path, a path row, or a multi-control row
   with its own sentence. Deliberately coarse - it answers "is there anything to explain here",
   which is the question the mark answers too. */
const fieldOf = (path) => {
  const [g, k] = String(path).split('.');
  return (settings[g] || { fields: {} }).fields[k];
};
const pageExplains = (page) => (page.rows || []).some((spec) => {
  if (typeof spec === 'string') return !!(fieldOf(spec) || {}).help;
  if (!spec || typeof spec !== 'object') return false;
  if (spec.help) return true;
  if (spec.path) return !!(fieldOf(spec.path) || {}).help;
  if (Array.isArray(spec.row) && spec.row.length === 1) return !!(fieldOf(spec.row[0]) || {}).help;
  return false;
});

let printed = 0;
let unreachable = [];
for (const pages of Object.values(LAYOUT_PAGES)) {
  for (const page of pages) {
    let built;
    try { built = renderPage(page, settings, noop, api, noop); }
    catch (e) { console.error(`  settings page ${page.id}: THREW ${e.message}`); bad++; continue; }
    const nodes = walkNodes(built);
    printed += nodes.filter((n) => hasClass(n, 'fld-help')).length;
    if (pageExplains(page) && !nodes.some((n) => hasClass(n, 'fld-why'))) unreachable.push(page.id);
  }
}
if (printed) {
  console.error(`  ${printed} help paragraph(s) printed before anyone asked - they belong behind the row's mark`);
  bad++;
}
if (unreachable.length) {
  console.error(`  pages whose help has no mark to reach it: ${unreachable.join(', ')}`);
  bad++;
}

/* EVERY registered indicator window, discovered rather than listed - the hand-kept list here
   missed vol/tc/cs the day they were added, which is exactly the drift this file's own header
   warns about. */
const { INDICATORS: ALL_IND } = await import('../web/lib/indicator-dialog.js');
for (const id of Object.keys(ALL_IND)) {
  try {
    if (openIndicatorDialog(id, api)) ok++;
    else { console.error(`  indicator ${id}: not registered`); bad++; }
  } catch (e) { console.error(`  indicator ${id}: THREW ${e.message}`); bad++; }
}

/* The PAGED shell (two or more tabs -> left-nav page list) has no product spec yet - DBars will
 * be the first. A code path no dialog exercises is a path that ships broken, so a synthetic
 * two-page spec drives it here: registered, opened, and both nav items must exist. */
try {
  const { INDICATORS } = await import('../web/lib/indicator-dialog.js');
  INDICATORS.__paged = {
    title: 'Paged shell check',
    tabs: [
      { id: 'a', label: 'Page A', rows: ['ma.show'] },
      { id: 'b', label: 'Page B', rows: ['bb.show'] },
    ],
  };
  if (openIndicatorDialog('__paged', api)) ok++;
  else { console.error('  paged shell: not registered'); bad++; }
  delete INDICATORS.__paged;
} catch (e) { console.error(`  paged shell: THREW ${e.message}`); bad++; }

/* The STANDALONE windows, which this file did not cover.
 *
 * Settings groups and indicator dialogs were checked; the period window, the object tree, the
 * indicators menu, the drawing dialog and the colour picker were not - and those are separate
 * modules that build their own DOM, so a throw in any of them ships a window that opens to
 * nothing. Each is opened here with the smallest api that lets it paint.
 */
const { openPeriodPicker } = await import('../web/lib/period-picker.js');
const { openIndicatorsMenu } = await import('../web/lib/indicators-menu.js');
const { openColorPicker } = await import('../web/lib/color-picker.js');
const { colorField } = await import('../web/lib/color-field.js');
const Replay = await import('../web/lib/replay.js');
const { createReplayBar } = await import('../web/lib/replay-bar.js');
const { openHub, closeHub, isHubOpen } = await import('../web/lib/hub.js');
const { favouriteTools, setFavouriteTools } = await import('../web/lib/chrome.js');
const ObjTree = await import('../web/lib/object-tree.js');
const Tools = await import('../web/lib/tools.js');

const field = (p) => { const [g, k] = p.split('.'); return (settings[g] || { fields: {} }).fields[k]; };
const valueOf = (p) => { const f = field(p); return f ? f.value : undefined; };

const WINDOWS = [
  ['period window', () => openPeriodPicker({
    get: valueOf, getField: field, set: noop, symbol: () => 'BTCUSD',
    apply: noop, goToDate: noop,
  })],
  ['indicators menu', () => openIndicatorsMenu({
    get: valueOf, toggle: noop, openSettings: noop, setTool: noop,
  })],
  ['colour picker', () => openColorPicker(mk(), '#35c46f', noop, noop)],
  ['hub sheet', () => {
    openHub(noop);
    if (!isHubOpen()) throw new Error('opened and reported closed');
    closeHub();
    if (isHubOpen()) throw new Error('closed and reported open');
    /* Pressing it twice is the same gesture twice, and must not leave two sheets stacked. */
    openHub(noop);
    openHub(noop);
    closeHub();
    if (isHubOpen()) throw new Error('a second open left a sheet behind');
  }],
  ['tool favourites', () => {
    const favs = favouriteTools();
    if (!favs.length) throw new Error('the palette would be empty');
    setFavouriteTools(favs);
  }],
  ['colour field', () => colorField('#e85449aa', noop)],
  /* The transport paints from engine state, so it is opened in BOTH states: a bar that only
     renders while stopped is a bar that breaks the moment anyone presses play. */
  ['replay bar (idle)', () => {
    const b = createReplayBar(Replay, () => ({ bars: [] }));
    b.sync();
  }],
  ['object tree (empty)', () => { ObjTree.setObjectTreeOpen(true, noop); }],
  ['object tree (with drawings)', () => {
    Tools.loadFor('check:SYM');
    Tools.setActive('rect');
    const g = {
      plotW: 800, priceH: 400,
      xOfTime: (t) => t / 1000, timeOfX: (x) => x * 1000,
      yOf: (p) => 400 - p, priceOfY: (y) => 400 - y,
    };
    Tools.pointerDown(10, 10, g, {});
    Tools.pointerDown(90, 90, g, {});
    ObjTree.refreshObjectTree(noop);
    ObjTree.setObjectTreeOpen(false, noop);
  }],
  ['replay bar (running)', () => {
    const bars = Array.from({ length: 50 }, (_, i) => ({ timeStart: 1_700_000_000_000 + i * 60_000 }));
    const b = createReplayBar(Replay, () => ({ bars }));
    Replay.start(10, noop, bars.length);
    Replay.setSpeed(10_000, bars.length);
    b.sync();
    Replay.exit();
    b.sync();
  }],
];

for (const [name, open] of WINDOWS) {
  try { open(); ok++; }
  catch (e) { console.error(`  ${name}: THREW ${e.message}`); bad++; }
}

console.log(`dialogs opened: ${ok}, failing: ${bad}`);
process.exitCode = bad ? 1 : 0;
