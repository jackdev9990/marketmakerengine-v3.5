/* A WORKSPACE IS THE WHOLE DESK, and this is the list of what "whole" means.
 *
 * The promise the dialog makes - and now the handbook too - is that loading a workspace puts back
 * the tabs, the settings, the drawings AND the grid they were arranged in. It captured a LIST of
 * keys, and the grid was not on it: someone who spent ten minutes building a layout, saved it,
 * changed it and loaded the workspace back got their instruments returned to a different screen.
 * The per-panel tab strips were missing for the same reason, so every restored panel but the first
 * came back empty.
 *
 * A named list is the right design - "everything in localStorage" would drag a dismissed notice or
 * a cache into somebody else's machine - but a named list is exactly the kind of thing that goes
 * stale silently the next time the application learns to remember something. Hence a gate.
 *
 *   node tools/verify-workspace.mjs
 */
const noop = () => {};

/* A localStorage that behaves like one: indexable, enumerable, and it actually keeps things. The
   capture walks it by index to collect the drawings and the panel strips by prefix. */
function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    _map: map,
  };
}

const mk = () => {
  const n = {
    style: {}, dataset: {}, className: '', textContent: '', innerHTML: '', value: '',
    children: [],
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    append: (...c) => n.children.push(...c),
    appendChild: (c) => { n.children.push(c); return c; },
    replaceChildren: (...c) => { n.children = c; },
    insertBefore: (c) => { n.children.push(c); return c; },
    addEventListener: noop, setAttribute: noop, removeAttribute: noop, remove: noop,
    querySelector: () => null, querySelectorAll: () => [], focus: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  return n;
};
globalThis.addEventListener = noop;
globalThis.innerWidth = 1600;
globalThis.innerHeight = 900;
globalThis.document = {
  createElement: mk, createElementNS: mk, createDocumentFragment: mk, addEventListener: noop,
  getElementById: () => mk(), body: mk(), querySelectorAll: () => [],
  documentElement: { style: { setProperty: noop, removeProperty: noop }, dataset: {} },
};
let reloads = 0;
globalThis.location = { reload: () => { reloads++; } };

const LAYOUT = JSON.stringify({ root: { size: 1, axis: 'x', kids: [
  { size: 0.35, axis: 'y', kids: [{ size: 0.5, id: 'p2', src: { view: 'flows' } }, { size: 0.5, id: 'p3', src: { view: 'news' } }] },
  { size: 0.65, id: 'p1', src: {} },
] } });
const DESK = {
  'orderflow.settings.v5': '{"chart":{}}',
  'orderflow.tabs.v2': '{"tabs":[{"symbol":"BTCUSD"}],"active":0}',
  'orderflow.tabs.v2.p2': '{"tabs":[{"view":"flows"}],"active":0}',
  'orderflow.tabs.v2.p3': '{"tabs":[{"view":"news"}],"active":0}',
  'orderflow.layout.v1': LAYOUT,
  'orderflow.drawings.bybit:BTCUSD': '[{"kind":"hline"}]',
  'orderflow.windows.v1': '{"book":{"x":10}}',
  'orderflow.paneOrder.v1': '["cvd"]',
  /* The one that must NOT travel: a dismissal is about this browser, not about this desk. */
  'orderflow.updateSeen.v1': '2026-08-24',
};
globalThis.localStorage = makeStorage(DESK);

const { capture, restore } = await import('../web/lib/workspaces.js');

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const ws = capture('my desk');
check('the grid itself is captured', ws.data['orderflow.layout.v1'] === LAYOUT,
  `got ${JSON.stringify(ws.data['orderflow.layout.v1'])}`);
check('every panel\'s own tab strip is captured',
  ws.data['orderflow.tabs.v2.p2'] && ws.data['orderflow.tabs.v2.p3'],
  Object.keys(ws.data).join(', '));
check('the settings, tabs, windows, pane order and drawings are captured',
  ['orderflow.settings.v5', 'orderflow.tabs.v2', 'orderflow.windows.v1', 'orderflow.paneOrder.v1',
    'orderflow.drawings.bybit:BTCUSD'].every((k) => ws.data[k] === DESK[k]));
check('an unrelated key does not ride along', !('orderflow.updateSeen.v1' in ws.data),
  Object.keys(ws.data).join(', '));

/* Now wreck the desk the way an afternoon does: a different layout, one panel closed, another
   opened, a drawing added - and load the workspace back. */
localStorage.setItem('orderflow.layout.v1', JSON.stringify({ root: { size: 1, id: 'p1', src: {} } }));
localStorage.removeItem('orderflow.tabs.v2.p3');
localStorage.setItem('orderflow.tabs.v2.p9', '{"tabs":[{"view":"book"}],"active":0}');
localStorage.setItem('orderflow.drawings.bybit:ETHUSDT', '[{"kind":"rect"}]');
localStorage.setItem('orderflow.updateSeen.v1', '2026-08-25');
restore(ws);

check('the grid comes back in the arrangement it was saved in',
  localStorage.getItem('orderflow.layout.v1') === LAYOUT);
check('a panel that was open again has its tabs',
  localStorage.getItem('orderflow.tabs.v2.p3') === DESK['orderflow.tabs.v2.p3']);
check('a panel opened after the save does not survive the load',
  localStorage.getItem('orderflow.tabs.v2.p9') === null,
  'a strip left behind wakes up under whatever id the new layout hands out');
check('a drawing made after the save does not survive the load',
  localStorage.getItem('orderflow.drawings.bybit:ETHUSDT') === null);
check('the drawings that were saved are back',
  localStorage.getItem('orderflow.drawings.bybit:BTCUSD') === DESK['orderflow.drawings.bybit:BTCUSD']);
check('a key that is not part of the desk is left alone',
  localStorage.getItem('orderflow.updateSeen.v1') === '2026-08-25');
check('the workspace is marked active', localStorage.getItem('orderflow.workspace.active') === 'my desk');
check('loading reloads the page rather than half-applying', reloads === 1, `reloads: ${reloads}`);

console.log(`\n${failed ? failed + ' FAILING' : 'a workspace carries the whole desk, grid included'}`);
process.exitCode = failed ? 1 : 0;
