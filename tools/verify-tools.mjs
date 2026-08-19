/* Drawing tools: selection, hit-testing, move, resize and delete.
 *
 * "I cannot delete a trend line" is the kind of report that is impossible to chase by reading, so
 * the gestures are exercised directly here against the real module. Every case is a thing a hand
 * does: click the line, press Delete, drag the middle, drag an end.
 *
 *   node tools/verify-tools.mjs
 */

// tools.js reaches for localStorage when drawings are loaded or saved; a Map is enough of one.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
};

const Tools = await import('../web/lib/tools.js');

/* A geometry with round numbers: 1 minute per pixel, 1 dollar per pixel, so a screen coordinate
 * and a data coordinate are the same number and every assertion below reads plainly. */
const T0 = 1_700_000_000_000;
const geom = {
  plotW: 800,
  priceH: 400,
  xOfTime: (t) => (t - T0) / 60_000,
  timeOfX: (x) => T0 + x * 60_000,
  yOf: (p) => 400 - p,
  priceOfY: (y) => 400 - y,
};

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* Each block gets a FRESH instrument id. loadFor short-circuits when the symbol has not changed -
 * correct in the app, where nothing needs reloading - but it means reusing one id would carry the
 * previous block's in-memory drawings into the next one and quietly invalidate every assertion
 * after it. Two failures in the first run of this file were exactly that. */
let runId = 0;
const reset = () => {
  store.clear();
  Tools.loadFor(`test:SYM${++runId}`);
  Tools.setActive('cursor');
};

/** Draw a two-click shape by issuing the two clicks the user would. */
function drawShape(type, x1, y1, x2, y2) {
  Tools.setActive(type);
  Tools.pointerDown(x1, y1, geom, { shiftKey: false });
  Tools.pointerDown(x2, y2, geom, { shiftKey: false });
  return Tools.items()[Tools.items().length - 1];
}

/* ------------------------------------------------------- draw, select, delete */

reset();
const trend = drawShape('trend', 100, 100, 300, 300);
check('a two-click trend line is committed', Tools.items().length === 1);
check('the tool returns to the cursor after a completed shape', Tools.active() === 'cursor');

// the reported bug: pressing Delete right after drawing must remove it
check(
  'Delete removes the drawing that is selected after drawing it',
  Tools.onKey({ key: 'Delete' }) && Tools.items().length === 0,
  `still ${Tools.items().length} item(s)`,
);

/* ------------------------------------------------------------- click to select */

reset();
drawShape('trend', 100, 100, 300, 300);
Tools.onKey({ key: 'Escape' }); // clear the post-draw selection, as clicking away would

const onLine = Tools.hitTest(200, 200, geom);
check('a click ON the line body hits it', !!onLine, 'hitTest returned null at the midpoint');

const offLine = Tools.hitTest(200, 320, geom);
check('a click well away from the line misses', !offLine);

const onEnd = Tools.hitTest(100, 100, geom);
check('a click on an endpoint reports that handle', onEnd && onEnd.handle === 0,
  `got handle ${onEnd && onEnd.handle}`);

// select by clicking, then delete - the path a hand actually takes
Tools.pointerDown(200, 200, geom, { shiftKey: false });
check(
  'clicking the line then pressing Delete removes it',
  Tools.onKey({ key: 'Delete' }) && Tools.items().length === 0,
  `still ${Tools.items().length} item(s)`,
);

/* --------------------------------------------------------------- horizontal line */

reset();
Tools.setActive('hline');
Tools.pointerDown(400, 150, geom, { shiftKey: false });
check('a one-click horizontal line is committed immediately', Tools.items().length === 1);
check('a horizontal line is hit anywhere along its length',
  !!Tools.hitTest(50, 150, geom) && !!Tools.hitTest(700, 150, geom));
check('a horizontal line is not hit far above it', !Tools.hitTest(400, 100, geom));
Tools.pointerDown(50, 150, geom, { shiftKey: false });
check('Backspace deletes as well as Delete',
  Tools.onKey({ key: 'Backspace' }) && Tools.items().length === 0);

/* --------------------------------------------------------------- move and resize */

reset();
const d = drawShape('trend', 100, 100, 300, 300);
const before = d.points.map((p) => ({ ...p }));

Tools.pointerDown(200, 200, geom, { shiftKey: false }); // grab the body
Tools.pointerMove(250, 200, geom);                      // drag 50px right
Tools.pointerUp();
const moved = Tools.items()[0];
const shiftA = geom.xOfTime(moved.points[0].t) - geom.xOfTime(before[0].t);
const shiftB = geom.xOfTime(moved.points[1].t) - geom.xOfTime(before[1].t);
check('dragging the body moves both ends by the same amount',
  Math.abs(shiftA - 50) < 0.01 && Math.abs(shiftB - 50) < 0.01,
  `ends moved ${shiftA} and ${shiftB}`);

reset();
drawShape('trend', 100, 100, 300, 300);
Tools.pointerDown(100, 100, geom, { shiftKey: false }); // grab the first handle
Tools.pointerMove(140, 100, geom);
Tools.pointerUp();
const resized = Tools.items()[0];
check('dragging one handle moves only that end',
  Math.abs(geom.xOfTime(resized.points[0].t) - 140) < 0.01
  && Math.abs(geom.xOfTime(resized.points[1].t) - 300) < 0.01,
  `ends at ${geom.xOfTime(resized.points[0].t)} and ${geom.xOfTime(resized.points[1].t)}`);

/* ------------------------------------------------------------------ persistence */

reset();
const homeSym = `test:SYM${runId}`;
drawShape('trend', 100, 100, 300, 300);
Tools.loadFor('test:OTHER');
check('drawings do not follow you to another instrument', Tools.items().length === 0);
Tools.loadFor(homeSym);
check('drawings come back when you return to the instrument', Tools.items().length === 1);

/* ------------------------------------------------------------------- shortcuts */

reset();
check('Alt H arms the horizontal line',
  Tools.onKey({ key: 'h', altKey: true }) && Tools.active() === 'hline');
check('Escape disarms the tool',
  Tools.onKey({ key: 'Escape' }) && Tools.active() === 'cursor');

console.log(`\n${failed ? failed + ' FAILING' : 'all drawing-tool checks pass'}`);
process.exitCode = failed ? 1 : 0;
