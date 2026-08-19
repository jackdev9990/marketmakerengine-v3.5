const noop = () => {};
const mk = () => {
  const n = {
    style: {}, dataset: {}, className: '', textContent: '', innerHTML: '', value: '',
    checked: false, options: [], children: [],
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    append: (...c) => n.children.push(...c), appendChild: (c) => { n.children.push(c); return c; },
    addEventListener: noop, setAttribute: noop, removeAttribute: noop, remove: noop,
    querySelector: () => null, querySelectorAll: () => [], focus: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  return n;
};
globalThis.addEventListener = noop;
globalThis.innerWidth = 1600; globalThis.innerHeight = 900;
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.document = {
  createElement: mk, createElementNS: mk, addEventListener: noop,
  body: mk(), documentElement: { style: { setProperty: noop, removeProperty: noop }, dataset: {} },
  querySelectorAll: () => [],
};

const { defaults } = await import('../web/lib/settings.js');
const { openSettingsDialog } = await import('../web/lib/settings-dialog.js');
const { openIndicatorDialog } = await import('../web/lib/indicator-dialog.js');
const settings = defaults();
const api = { settings, apply: noop, replaceSettings: noop, openSettings: noop };

for (const id of ['chart', 'tpo', 'markers', 'cpr', 'big', 'cpl', 'data', 'va', 'grid']) {
  try { openSettingsDialog(id, api); console.log(`main dialog ${id}: ok`); }
  catch (e) { console.log(`main dialog ${id}: THREW ${e.message}`); }
}
for (const id of ['dbars', 'oi', 'fpbs', 'nlns', 'avwap', 'rekt']) {
  try { const r = openIndicatorDialog(id, api); console.log(`indicator ${id}: ${r ? 'ok' : 'not registered'}`); }
  catch (e) { console.log(`indicator ${id}: THREW ${e.message}`); }
}
