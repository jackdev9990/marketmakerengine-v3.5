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
const { histogramLayout: frvpLayout } = await import('../web/lib/frvp.js');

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
/* Alt chords must not be shadowed by their bare letter: R is the rectangle and Alt R is the fixed
   range profile, exactly as H is the ray and Alt H the horizontal line. */
check('R arms the rectangle', Tools.onKey({ key: 'r' }) && Tools.active() === 'rect');
/* A letter bound to NO tool must fall through quietly. The specs added with the shapes pack
   carry no key, and a find() that dereferences t.key.toLowerCase() dies on the first of them -
   which killed EVERY bare-letter shortcut on the page, not just the unbound one. */
check('an unbound letter is declined, not thrown', (() => {
  try { return Tools.onKey({ key: 'q' }) === false; } catch { return false; }
})());
check('Alt R arms the fixed range profile',
  Tools.onKey({ key: 'r', altKey: true }) && Tools.active() === 'frvp');

/* ------------------------------------------------- fixed range volume profile */

/* FRVP is drawn like a rectangle but MEASURED like an indicator, so it needs both halves checked:
   that it behaves as a two-anchor drawing, and that it renders from the bars it is handed rather
   than from the ones that happen to be on screen. */
reset();
const frvp = drawShape('frvp', 100, 120, 300, 300);
check('FRVP is created by two clicks', frvp && frvp.type === 'frvp');
check('FRVP keeps both anchors', frvp.points.length === 2);
/* Selected by either boundary at any height, because the shape is drawn full-height and its
   anchor prices are ignored - not by the rectangle between the anchors, which is not where it
   looks like it is. */
check('the left boundary selects it at any height', !!Tools.hitTest(100, 20, geom));
check('the right boundary selects it at any height', !!Tools.hitTest(300, 380, geom));
check('the middle of the range does not swallow the click', !Tools.hitTest(200, 200, geom));

Tools.select(frvp.id);
Tools.onKey({ key: 'Delete' });
check('FRVP deletes like any other drawing', Tools.items().length === 0);

/* WHICH VERB EACH PART OFFERS.
 *
 * A boundary changes the RANGE; the histogram carries the SHAPE. Both used to answer -1, which is
 * "move the whole drawing" - so grabbing an edge and pulling, the most natural resize gesture
 * there is, slid the profile sideways and left the range it describes untouched. Two of the three
 * affordances did the same thing and the only real resize was a small round handle you had to
 * find. The chart also picks its cursor from this answer, so an edge reporting the wrong verb
 * promises the wrong gesture before the drag has even started.
 *
 * The body test needs BARS - the histogram is only where the data puts it - so this block brings
 * its own, spanning the range at one bar a minute, which is what `geom` is scaled to. */
{
  const barAt = (i) => ({
    timeStart: T0 + (100 + i) * 60_000, timeEnd: T0 + (101 + i) * 60_000,
    open: 200, high: 220, low: 180, close: 210, volume: 100,
    cells: Array.from({ length: 8 }, (_, k) => ({
      price: 180 + k * 5, bidVol: 10 + k, askVol: 12 + ((k * 3) % 7), trades: 2,
    })),
  });
  const list = Array.from({ length: 200 }, (_, i) => barAt(i));
  const gB = { ...geom, tickSize: 5, tfMs: 60_000, bars: list, allBars: list };

  reset();
  const fwd = drawShape('frvp', 100, 120, 300, 300);
  const lHit = Tools.hitTest(100, 20, gB);
  const rHit = Tools.hitTest(300, 380, gB);
  const leftIsFirst = geom.xOfTime(fwd.points[0].t) <= geom.xOfTime(fwd.points[1].t);
  check('the left boundary offers the anchor standing on it',
    lHit && lHit.handle === (leftIsFirst ? 0 : 1), `handle ${lHit && lHit.handle}`);
  check('the right boundary offers the other anchor',
    rHit && lHit && rHit.handle === (lHit.handle === 0 ? 1 : 0), `handle ${rHit && rHit.handle}`);

  /* Inside the histogram and clear of the boundary's grab band: the body, which MOVES. */
  const lay = frvpLayout(fwd, gB);
  check('the histogram is where the painter says it is', !!lay, 'no layout over 200 bars');
  if (lay) {
    const mid = (lay.bx0 + lay.bx1) / 2;
    const bodyHit = Tools.hitTest(mid, 200, gB);
    check('the histogram itself offers a move, not a resize',
      bodyHit && bodyHit.handle === -1, `handle ${bodyHit && bodyHit.handle} at x=${Math.round(mid)}`);
  }

  /* A range dragged RIGHT TO LEFT stores its anchors the other way round. The edge under the hand
     must still be the edge that stretches, or pulling the left one moves the right. */
  reset();
  const back = drawShape('frvp', 300, 300, 100, 120);
  void back;
  const bl = Tools.hitTest(100, 20, gB);
  const br = Tools.hitTest(300, 380, gB);
  check('a range drawn right to left still stretches the edge under the hand',
    bl && br && bl.handle >= 0 && br.handle >= 0 && bl.handle !== br.handle,
    `left=${bl && bl.handle} right=${br && br.handle}`);
  reset();
}

/* The render, against a stub canvas. The profile reads g.allBars - the WHOLE loaded window - and
   the check that matters is that scrolling cannot change it: a fixed range built from the visible
   slice would silently halve when half the range went off-screen. */
const ops = [];
const stub = new Proxy({
  globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
  measureText: () => ({ width: 20 }),
}, {
  get: (t, k) => (k in t ? t[k] : (...a) => {
    for (const v of a) {
      if (typeof v === 'number' && !Number.isFinite(v)) {
        throw new Error(`non-finite coordinate: ${String(k)}(${a.join(',')})`);
      }
    }
    ops.push(String(k));
  }),
  set: (t, k, v) => { t[k] = v; return true; },
});

const mkBar = (t, price) => ({
  timeStart: t,
  open: price, high: price + 20, low: price - 20, close: price + 5,
  volume: 1000, trades: 20, delta: 40,
  cells: [
    { price, bidVol: 100, askVol: 140, delta: 40, trades: 10 },
    { price: price + 10, bidVol: 80, askVol: 60, delta: -20, trades: 6 },
  ],
});
const all = Array.from({ length: 30 }, (_, i) => mkBar(T0 + i * 60_000, 64000 + i * 10));

reset();
const shape = drawShape('frvp', 0, 100, 240, 300);   // covers bars 0..240 minutes
for (const mode of ['Total', 'Up/Down', 'Delta']) {
  ops.length = 0;
  Tools.setProp(shape.id, 'frvpMode', mode);
  Tools.render(stub, { ...geom, bars: all.slice(0, 5), allBars: all });
  check(`FRVP renders in ${mode} mode`, ops.length > 4, `${ops.length} ops`);
}

/* The same drawing rendered against a SHORTER visible slice must produce the same profile, which
   is the whole promise of the word "fixed". */
ops.length = 0;
Tools.render(stub, { ...geom, bars: all.slice(0, 2), allBars: all });
const wide = ops.length;
ops.length = 0;
Tools.render(stub, { ...geom, bars: all, allBars: all });
check('the profile does not change with what is on screen', ops.length === wide,
  `${wide} then ${ops.length}`);

/* A range with no bars in it must say so rather than divide by an empty maximum. */
reset();
const empty = drawShape('frvp', 5000, 100, 5200, 300);
ops.length = 0;
Tools.render(stub, { ...geom, bars: [], allBars: all });
check('an empty range renders without throwing', ops.length > 0 && !!empty);

/* ----------------------------------------------------- anchored VWAP dialog contract */

/* Source changes the series: same anchor, different source function - the render must not
   throw and must keep painting. Op-shape equality pins the band-less baseline. */
reset();
Tools.loadFor('test:AV1');
Tools.selectTool('avwap');
Tools.pointerDown(100, 300, geom, { shiftKey: false });
Tools.pointerUp(100, 300, geom, { shiftKey: false });
const avId = Tools.items()[0].id;
ops.length = 0;
Tools.render(stub, { ...geom, bars: all, allBars: all });
const hlc3Ops = ops.length;
Tools.patch(avId, { source: 'open' });
ops.length = 0;
Tools.render(stub, { ...geom, bars: all, allBars: all });
check('aVWAP source is honoured without changing the op shape', ops.length === hlc3Ops,
  hlc3Ops + ' then ' + ops.length);

/* The Visibility gate: with minutes off, a 15m render paints NOTHING of the drawing, and the
   hit-test refuses it too - invisible must also be ungrabbable. */
Tools.patch(avId, { vis: { min: { on: false } } });
ops.length = 0;
Tools.render(stub, { ...geom, bars: all, allBars: all, barKind: 'Time', tfMs: 900000 });
/* render() itself clips and resets state (~6 wrapper ops); the DRAWING contributes stroke and
   lineTo ops, so their absence is what "paints nothing" means. */
check('visibility off for minutes paints nothing on a 15m chart',
  !ops.includes('stroke') && !ops.includes('lineTo') && !ops.includes('fillText'),
  ops.join(','));
check('an invisible drawing is not grabbable either',
  Tools.hitTest(100, 300, { ...geom, bars: all, allBars: all, barKind: 'Time', tfMs: 900000 }) === null);
ops.length = 0;
Tools.render(stub, { ...geom, bars: all, allBars: all, barKind: 'Time', tfMs: 3600000 });
check('the same drawing still paints on a 1h chart', ops.length > 0);

/* Silent patch: a preview must not add an undo step. After one real edit and one silent one,
   a single undo returns PAST the silent change to the state before the real edit. */
Tools.patch(avId, { vis: null });
Tools.patch(avId, { color: '#abcdef' });          // real edit (marks undo)
Tools.patch(avId, { color: '#123456' }, { silent: true }); // preview (must not mark)
Tools.onKey({ key: 'z', ctrlKey: true });
const colNow = Tools.items()[0].color || null;
check('a silent preview leaves no undo step', colNow !== '#abcdef' && colNow !== '#123456',
  'color is ' + colNow);

/* ------------------------------------------------ the reference-taxonomy family */

/* Every new tool: draws, is grabbable somewhere on its body, and deletes. One loop, so a
   future spec change cannot silently orphan one of them. */
const FAMILY = [
  { type: 'ray', pts: [[100, 300], [200, 250]], probe: [300, 200] },
  { type: 'extline', pts: [[100, 300], [200, 250]], probe: [50, 325] },
  { type: 'infoline', pts: [[100, 300], [220, 240]], probe: [160, 270] },
  { type: 'trendangle', pts: [[100, 300], [220, 240]], probe: [160, 270] },
  { type: 'pchannel', pts: [[100, 300], [300, 260], [140, 340]], probe: [200, 280] },
  { type: 'flatchan', pts: [[100, 300], [300, 260], [200, 350]], probe: [250, 350] },
  { type: 'dchannel', pts: [[100, 300], [300, 260], [150, 350]], probe: [200, 280] },
  { type: 'regtrend', pts: [[3, 300], [12, 260]], probe: null },
  { type: 'pitchfork', pts: [[100, 340], [200, 260], [240, 330]], probe: null },
  { type: 'schiff', pts: [[100, 340], [200, 260], [240, 330]], probe: null },
  { type: 'mschiff', pts: [[100, 340], [200, 260], [240, 330]], probe: null },
  { type: 'insidefork', pts: [[100, 340], [200, 260], [240, 330]], probe: null },
];
for (const f of FAMILY) {
  reset();
  Tools.selectTool(f.type);
  for (const [x, y] of f.pts) {
    Tools.pointerDown(x, y, geom, { shiftKey: false });
    Tools.pointerUp(x, y, geom, { shiftKey: false });
  }
  const drew = Tools.items().length === 1;
  let ok = drew;
  if (drew && f.probe) {
    ok = !!Tools.hitTest(f.probe[0], f.probe[1], { ...geom, bars: all, allBars: all });
  }
  if (drew) {
    ops.length = 0;
    Tools.render(stub, { ...geom, bars: all, allBars: all });
    ok = ok && ops.length > 0;
  }
  check(`${f.type} draws${f.probe ? ', grabs' : ''} and renders`, ok,
    drew ? 'hit or render failed' : 'no object committed');
}

/* Long and Short are position objects wearing a side; the seeded stop mirrors. */
reset();
Tools.selectTool('plong');
Tools.pointerDown(100, 300, geom, { shiftKey: false });
Tools.pointerUp(100, 300, geom, { shiftKey: false });
Tools.pointerDown(150, 250, geom, { shiftKey: false });
Tools.pointerUp(150, 250, geom, { shiftKey: false });
Tools.pointerDown(150, 330, geom, { shiftKey: false });
Tools.pointerUp(150, 330, geom, { shiftKey: false });
const lp = Tools.items()[0];
check('Long position commits as a position with side long',
  !!lp && lp.type === 'position' && lp.side === 'long', lp && `${lp.type}/${lp.side}`);

/* The zoom tool reports its range and leaves NOTHING on the chart. */
reset();
let zoomed = null;
Tools.onZoomRange((a, b) => { zoomed = [a, b]; });
Tools.selectTool('zoomin');
Tools.pointerDown(100, 300, geom, { shiftKey: false });
Tools.pointerUp(100, 300, geom, { shiftKey: false });
Tools.pointerDown(220, 240, geom, { shiftKey: false });
Tools.pointerUp(220, 240, geom, { shiftKey: false });
check('zoom-in reports the range and commits no drawing',
  !!zoomed && Tools.items().length === 0,
  `items ${Tools.items().length}, handler ${zoomed ? 'fired' : 'silent'}`);
Tools.onZoomRange(null);

/* DRAWING TEMPLATES: the footer menu is only worth having if the round trip is exact, and the two
   ways it can quietly not be are a template that MERGES with what it lands on and a default that
   never reaches a newly drawn shape. */
reset();
const place = (type, pts) => {
  Tools.selectTool(type);
  for (const [x, y] of pts) {
    Tools.pointerDown(x, y, geom, { shiftKey: false });
    Tools.pointerUp(x, y, geom, { shiftKey: false });
  }
  return Tools.items()[Tools.items().length - 1];
};
const tplA = place('rect', [[100, 300], [220, 240]]);
Tools.patch(tplA.id, { color: '#ff0000', width: 5 });
Tools.saveDrawingTemplate('loud', tplA.id);
check('a template is saved under its drawing type',
  Tools.templatesFor('rect').some((t) => t.name === 'loud'),
  JSON.stringify(Tools.templatesFor('rect').map((t) => t.name)));
check('a template is not offered on another type',
  Tools.templatesFor('trend').length === 0, `${Tools.templatesFor('trend').length} offered`);

/* A second drawing carrying a DIFFERENT extra key: applying the template must clear it, not merge
   into it, or the same template gives two pictures depending on what it landed on. */
const tplB = place('rect', [[300, 300], [380, 250]]);
Tools.patch(tplB.id, { dash: 'Dotted' });
const bPts = JSON.stringify(Tools.propsOf(tplB.id).points);
Tools.applyDrawingTemplate('loud', tplB.id);
const bAfter = Tools.propsOf(tplB.id);
check('applying a template replaces the style rather than merging into it',
  bAfter.color === '#ff0000' && bAfter.width === 5 && bAfter.dash === 'solid',
  `${bAfter.color}/${bAfter.width}/${bAfter.dash}`);
check('applying a template never moves the drawing',
  JSON.stringify(bAfter.points) === bPts, 'the anchors changed');

Tools.setDefaultTemplate('loud', 'rect');
const tplC = Tools.propsOf(place('rect', [[500, 300], [560, 260]]).id);
check('a new drawing comes out wearing the default template',
  tplC.color === '#ff0000' && tplC.width === 5, `${tplC.color}/${tplC.width}`);
check('the default template does not carry geometry into the new drawing',
  tplC.points.length === 2 && JSON.stringify(tplC.points) !== bPts, 'geometry came from the template');
Tools.removeDrawingTemplate('loud', 'rect');
check('a removed template is gone', Tools.templatesFor('rect').length === 0,
  `${Tools.templatesFor('rect').length} left`);

/* THE BAR CLOCK answers the Coordinates tab, which types a bar index in and expects the anchor to
   land on that bar. So the pair has to round-trip exactly, and index 0 has to mean the last loaded
   bar - an off-by-one here moves every anchor someone edits by one bar and nothing says so. */
const clock = Tools.barClock();
check('a rendered frame leaves a bar clock behind', !!clock, JSON.stringify(clock));
check('bar index 0 is the last loaded bar',
  clock && Tools.timeOfBarIndex(0) === clock.lastT,
  clock && `${Tools.timeOfBarIndex(0)} vs ${clock.lastT}`);
check('bar index round-trips through time and back',
  [-135, -1, 0, 7].every((n) => Tools.barIndexOfTime(Tools.timeOfBarIndex(n)) === n),
  [-135, -1, 0, 7].map((n) => Tools.barIndexOfTime(Tools.timeOfBarIndex(n))).join(','));

/* ------------------------------------------------------- THE LOCK HAS A WAY OUT
 *
 * A lock stops the grab, and it used to stop the hit test too, which made a locked drawing inert
 * glass: nothing on the chart answered a click on it, so the only door back was remembering the
 * object list exists. It answers a double click now by asking to be unlocked, and it refuses to be
 * deleted without the same question. Both are exercised here because both are one boolean away
 * from silently going back to what they were.
 */
reset();
const lk = drawShape('trend', 100, 100, 300, 200);
Tools.apply(lk.id, 'lock');
check('a locked drawing is still invisible to an ordinary hit test',
  Tools.hitTest(200, 150, geom) === null, JSON.stringify(Tools.hitTest(200, 150, geom)));
const held = Tools.hitTest(200, 150, geom, { includeLocked: true });
check('and is found by the one that asks for it', !!held && held.id === lk.id, JSON.stringify(held));
check('propsOf reports the lock, so a caller can ask before it acts',
  Tools.propsOf(lk.id).locked === true, JSON.stringify(Tools.propsOf(lk.id).locked));

let asked = 0;
let proceed = null;
Tools.setDeleteGuard((id, go) => { asked++; proceed = go; });
Tools.select(lk.id);
Tools.command('delete');
check('deleting a locked drawing asks instead of deleting', asked === 1 && Tools.items().length === 1,
  `asked ${asked}, ${Tools.items().length} left`);
check('the Delete key is spent on the question, so Backspace cannot navigate the page away',
  Tools.command('delete') === true, 'the key fell through');
asked = 0;
proceed();
check('and saying yes removes it', Tools.items().length === 0 && asked === 0,
  `${Tools.items().length} left, asked ${asked}`);

reset();
const free = drawShape('trend', 100, 100, 300, 200);
Tools.select(free.id);
Tools.command('delete');
check('an unlocked drawing is deleted outright, because undo is the answer there',
  Tools.items().length === 0, `${Tools.items().length} left`);
Tools.setDeleteGuard(null);

/* THE ANCHORED VWAP IS PLAIN BLUE, flat. It is a default users meet before they meet the dialog,
   and the periwinkle it wore was the session indicator's tint rather than a colour. */
check('the anchored VWAP defaults to plain blue',
  Tools.defaultColorFor('avwap') === '#2962ff', Tools.defaultColorFor('avwap'));

console.log(`\n${failed ? failed + ' FAILING' : 'all drawing-tool checks pass'}`);
process.exitCode = failed ? 1 : 0;
