/* Templates: what they capture, what they refuse to capture, and what they do with stale values.
 *
 * The dangerous case is not a template that fails to apply - that is visible. It is one that
 * applies a value the field no longer accepts, leaving a dropdown showing nothing or a number
 * outside its own range, which then looks like a rendering bug somewhere else entirely.
 *
 *   node tools/verify-templates.mjs
 */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
};

/* templates.js imports the window manager, which registers listeners at import time. Stubbing the
 * three globals it touches is cheaper and more honest than splitting the module in two purely to
 * make it importable outside a browser. */
globalThis.addEventListener = () => {};
globalThis.document = { createElement: () => ({ classList: { add() {}, toggle() {} }, style: {}, append() {}, appendChild() {}, addEventListener() {}, remove() {} }) };
globalThis.innerWidth = 1200;
globalThis.innerHeight = 800;

const T = await import('../web/lib/templates.js');

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const tree = () => ({
  chart: {
    fields: {
      timeframe: { kind: 'pick', value: '15m', options: ['1m', '15m'] },
      tickSize: { kind: 'num', value: 1, min: 0.0001, max: 1000 },
      clusterMode: { kind: 'pick', value: 'Delta-Ladder Profile', options: ['Void', 'Delta-Ladder Profile'] },
      candleBorderWidth: { kind: 'num', value: 1, min: 1, max: 8 },
    },
  },
  dbars: {
    fields: {
      show: { kind: 'bool', value: true },
      height: { kind: 'num', value: 56, min: 20, max: 200 },
      blocked: { kind: 'bool', value: true, disabled: 'no feed' },
    },
  },
});

// identity is never captured: applying a template must not move the chart off what is watched
const cap = T.capture(tree(), 'chart');
check('the timeframe is never captured', !('chart.timeframe' in cap));
check('the tick size is never captured', !('chart.tickSize' in cap));
check('a display setting IS captured', 'chart.clusterMode' in cap);
check('a disabled control is not captured', !('dbars.blocked' in cap),
  'a control with no working value would travel as noise');

// indicator scope takes one group only
const one = T.capture(tree(), 'indicator', 'dbars');
check('indicator scope captures only its group',
  Object.keys(one).every((k) => k.startsWith('dbars.')), Object.keys(one).join(', '));
check('indicator scope actually captured something', Object.keys(one).length > 0);

// applying
let live = tree();
live.chart.fields.clusterMode.value = 'Void';
let r = T.applyTemplate({ values: cap }, live);
check('applying restores the captured value', live.chart.fields.clusterMode.value === 'Delta-Ladder Profile');
check('applying reports what it applied', r.applied > 0 && r.skipped === 0, JSON.stringify(r));

// a value the field no longer offers must be SKIPPED, not written
live = tree();
r = T.applyTemplate({ values: { 'chart.clusterMode': 'Some Removed Mode' } }, live);
check('a stale dropdown value is skipped, not written',
  live.chart.fields.clusterMode.value === 'Delta-Ladder Profile' && r.skipped === 1,
  `value ${live.chart.fields.clusterMode.value}, ${JSON.stringify(r)}`);

// a number outside a since-tightened range is clamped into it rather than left invalid
live = tree();
r = T.applyTemplate({ values: { 'chart.candleBorderWidth': 999 } }, live);
check('an out-of-range number is clamped to the field',
  live.chart.fields.candleBorderWidth.value === 8, `got ${live.chart.fields.candleBorderWidth.value}`);

// a path that no longer exists must not be resurrected
live = tree();
r = T.applyTemplate({ values: { 'chart.somethingRemoved': 5 } }, live);
check('an unknown path is skipped', r.skipped === 1 && !('somethingRemoved' in live.chart.fields));

// round trip through storage
store.clear();
T.saveTemplate('mine', tree(), 'chart');
check('a saved template is listed', T.list('chart').length === 1);
T.saveTemplate('mine', tree(), 'chart');
check('saving the same name replaces rather than duplicates', T.list('chart').length === 1);
T.removeTemplate(T.list('chart')[0]);
check('a removed template is gone', T.list('chart').length === 0);

console.log(`\n${failed ? failed + ' FAILING' : 'all template checks pass'}`);
process.exitCode = failed ? 1 : 0;
