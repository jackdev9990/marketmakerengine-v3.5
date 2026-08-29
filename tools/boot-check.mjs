/* Boot the app's real module graph under a minimal DOM, and fail if anything throws.
 *
 * This exists because of a specific failure that is invisible to every other check: a throw during
 * module evaluation stops the rest of the file running, so the chart never gets a date, never
 * loads bars, and shows "no data for this day". The syntax is valid, the imports resolve, the
 * renderers all pass their smoke tests - and the app is blank. Only running it catches that.
 *
 * The DOM here is deliberately dumb: enough for chrome.js to build its elements, not a browser.
 */

const noop = () => {};

function stubEl(tag = 'div') {
  const node = {
    tagName: String(tag).toUpperCase(),
    /* A style declaration answers '' for any property it does not carry - which is why this is a
       proxy - but setProperty and removeProperty are METHODS on it, and returning '' for those
       fails code that is perfectly correct in a browser. That is the false alarm this file's own
       header warns about: it stood the deploy down over `document.body.style.removeProperty`. */
    style: new Proxy({}, {
      get: (_t, k) => (k === 'setProperty' || k === 'removeProperty' || k === 'getPropertyValue'
        ? noop
        : ''),
      set: () => true,
    }),
    dataset: {},
    className: '',
    textContent: '',
    innerHTML: '',
    value: '',
    checked: false,
    hidden: false,
    children: [],
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute: noop,
    getAttribute: () => null,
    removeAttribute: noop,
    addEventListener: noop,
    removeEventListener: noop,
    appendChild: (c) => { node.children.push(c); return c; },
    append: (...c) => { node.children.push(...c); },
    prepend: noop,
    remove: noop,
    insertBefore: (c) => c,
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    contains: () => false,
    focus: noop,
    blur: noop,
    click: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }),
    setPointerCapture: noop,
    releasePointerCapture: noop,
    scrollIntoView: noop,
    getContext: () => new Proxy({}, {
      get: (t, k) => (k === 'canvas' ? { width: 800, height: 600 } : (k === 'measureText' ? () => ({ width: 10 }) : noop)),
      set: () => true,
    }),
    clientWidth: 800,
    clientHeight: 600,
  };
  return node;
}

globalThis.window = globalThis;
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.requestAnimationFrame = noop;
globalThis.setInterval = noop;
globalThis.innerWidth = 1600;
globalThis.innerHeight = 900;
globalThis.devicePixelRatio = 1;
globalThis.alert = noop;
globalThis.confirm = () => false;
globalThis.prompt = () => null;
/* The query string is part of boot: ?set=... rewrites the settings tree before the first draw, so
 * a value that only appears through an override is only exercised when one is supplied. Passing a
 * search string as argv[2] lets the gate boot the app the way a real link does. */
const search = process.argv[2] || '';
globalThis.location = { search, hash: '', href: 'http://localhost:8080/' + search, reload: noop };
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.EventSource = function EventSource() { return { close: noop, addEventListener: noop }; };
globalThis.fetch = async () => ({ ok: true, json: async () => ({}), text: async () => '' });
globalThis.ResizeObserver = function ResizeObserver() { return { observe: noop, disconnect: noop }; };
globalThis.document = {
  documentElement: {
    style: { setProperty: noop, removeProperty: noop },
    dataset: {},
    classList: { add: noop, remove: noop, toggle: noop },
    /* A stub that cannot do what the real element does fails code that is correct in a browser,
       which is the false alarm this file's own header warns about. The phone layout asks the root
       whether it carries data-mobile, and that is a perfectly ordinary thing to ask. */
    hasAttribute: () => false,
    getAttribute: () => null,
    setAttribute: noop,
  },
  createElement: stubEl,
  createElementNS: stubEl,
  createTextNode: () => stubEl('text'),
  getElementById: () => stubEl(),
  querySelector: () => stubEl(),
  querySelectorAll: () => [],
  addEventListener: noop,
  body: stubEl('body'),
  head: stubEl('head'),
};

try {
  await import('../web/app.js');
  console.log('app boots: module graph evaluated with no throw');
} catch (e) {
  console.error('APP FAILED TO BOOT:', e && e.message);
  console.error((e && e.stack ? e.stack : '').split('\n').slice(1, 5).join('\n'));
  process.exitCode = 1;
}
