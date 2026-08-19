/* Every route to a settings window must actually open one.
 *
 * The CVD, OI and footprint-statistics windows existed for hours and the owner could not find
 * them, because every route a hand would try - the gear on the pane, the toolbar toggle, the
 * Settings menu - led somewhere else. A feature nobody can reach is not a feature, and it is
 * invisible to every other check in this repo: the fields were declared, read, rendered and
 * audited. Only the door was missing.
 *
 * So this walks the doors: menu entries, toolbar toggles, pane gears, and the indicator picker.
 */

const noop = () => {};
const stub = () => ({
  style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop },
  append: noop, appendChild: noop, addEventListener: noop, setAttribute: noop,
});
globalThis.addEventListener = noop;
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.document = {
  createElement: stub,
  createElementNS: stub,
  addEventListener: noop,
  body: stub(),
  documentElement: { style: { setProperty: noop, removeProperty: noop }, dataset: {} },
};

const { MENUS, INDICATORS: TOGGLES, RAIL } = await import('../web/lib/chrome.js');
const { INDICATORS } = await import('../web/lib/indicator-dialog.js');
const { CATALOGUE } = await import('../web/lib/indicator-picker.js');
const { GROUP_TO_PAGE } = await import('../web/lib/settings-layout.js');
const { defaults } = await import('../web/lib/settings.js');

const tree = defaults();
const opens = (id) => Boolean(INDICATORS[id] || GROUP_TO_PAGE[id]);
const dead = [];

for (const [menu, items] of Object.entries(MENUS)) {
  for (const it of items) {
    if (it.dialog && !opens(it.dialog)) dead.push(`menu ${menu}: "${it.label}" -> ${it.dialog}`);
  }
}

for (const t of TOGGLES) {
  if (!opens(t.group)) dead.push(`toolbar toggle ${t.label} -> ${t.group}`);
  const [g, k] = t.path.split('.');
  if (!tree[g]?.fields?.[k]) dead.push(`toolbar toggle ${t.label} -> missing field ${t.path}`);
}

for (const r of RAIL ?? []) {
  if (!r.path) continue;
  const [g, k] = r.path.split('.');
  if (!tree[g]?.fields?.[k]) dead.push(`rail ${r.label} -> missing field ${r.path}`);
}

/* The pane gears, by the same map the click handler uses. */
for (const g of ['dbars', 'oi', 'nl', 'ns', 'fpbs']) {
  if (!opens(g)) dead.push(`pane gear ${g} -> nothing`);
}

for (const c of CATALOGUE) {
  const [g, k] = c.path.split('.');
  if (!tree[g]?.fields?.[k]) dead.push(`picker "${c.name}" -> missing field ${c.path}`);
  if (!opens(c.dialog)) dead.push(`picker "${c.name}" gear -> ${c.dialog} opens nothing`);
}

console.log(`entry points checked: ${
  Object.values(MENUS).flat().filter((i) => i.dialog).length + TOGGLES.length + CATALOGUE.length + 4
}`);
console.log(`dead ends: ${dead.length}`);
if (dead.length) console.log(dead.map((d) => '  ' + d).join(String.fromCharCode(10)));
process.exitCode = dead.length ? 1 : 0;
