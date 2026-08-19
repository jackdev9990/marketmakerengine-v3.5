/* Load the app's module graph under a DOM shim to surface a module-level throw. */
const noop = () => {};
const stubEl = () => new Proxy({}, {
  get(t, k) {
    if (k === 'style' || k === 'dataset') return {};
    if (k === 'classList') return { add: noop, remove: noop, toggle: noop, contains: () => false };
    if (k === 'children') return [];
    if (k === 'getContext') return () => new Proxy({}, { get: () => noop, set: () => true });
    if (k === 'getBoundingClientRect') return () => ({ left: 0, top: 0, width: 800, height: 600 });
    return typeof k === 'string' ? noop : undefined;
  },
  set: () => true,
});
globalThis.window = globalThis;
globalThis.addEventListener = noop;
globalThis.setInterval = noop;
globalThis.requestAnimationFrame = noop;
globalThis.location = { search: '', hash: '', href: 'http://localhost:8080/' };
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.EventSource = function () { return { close: noop }; };
globalThis.fetch = async () => ({ json: async () => ({}), ok: true });
globalThis.ResizeObserver = function () { return { observe: noop }; };
globalThis.document = {
  documentElement: { style: { setProperty: noop, removeProperty: noop }, dataset: {} },
  createElement: stubEl,
  getElementById: stubEl,
  querySelectorAll: () => [],
  addEventListener: noop,
  body: stubEl(),
};
try {
  await import('../web/app.js');
  console.log('module graph loaded with no throw');
} catch (e) {
  console.log('THROWN:', e.constructor.name, e.message);
  console.log((e.stack || '').split('\n').slice(0, 6).join('\n'));
}
