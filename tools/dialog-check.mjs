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

/* EVERY group in the tree, discovered rather than listed. A hand-kept list silently stops
   covering the group added after it was written - which is how a dialog ships broken. */
const ALL_GROUPS = Object.keys(settings);
let ok = 0;
let bad = 0;
for (const id of ALL_GROUPS) {
  try { openSettingsDialog(id, api); ok++; }
  catch (e) { console.error(`  settings group ${id}: THREW ${e.message}`); bad++; }
}
for (const id of ['dbars', 'oi', 'fpbs', 'nl', 'ns', 'avwap', 'rekt']) {
  try {
    if (openIndicatorDialog(id, api)) ok++;
    else { console.error(`  indicator ${id}: not registered`); bad++; }
  } catch (e) { console.error(`  indicator ${id}: THREW ${e.message}`); bad++; }
}

console.log(`dialogs opened: ${ok}, failing: ${bad}`);
process.exitCode = bad ? 1 : 0;
