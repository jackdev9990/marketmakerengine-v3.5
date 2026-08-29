/* The anchored VWAP, as an instrument rather than as a polyline.
 *
 * Everything asserted here was wrong at some point and none of it threw. The anchor was stored
 * wherever the pointer happened to be, so the line began at the next bar boundary while its grab
 * handle floated in open space at the price of the click. The samples were plotted on bar OPENING
 * stamps, which put the whole curve half a bar to the left of the candles it was computed from.
 * And the series was memoized on a key that could not see the forming bar, so the live tip froze
 * for a whole bar at a time - on a chart whose entire point is that it is live.
 *
 * A line drawn slightly wrong looks exactly like a line drawn right, which is why these are
 * properties rather than screenshots.
 *
 *   node tools/verify-avwap.mjs
 */

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
};

const Tools = await import('../web/lib/tools.js');

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;

/* One minute per pixel, one dollar per pixel, so a screen coordinate and a data coordinate are
 * the same number and every assertion below reads plainly. */
const T0 = 1_700_000_000_000;
const TF = 60_000;
const geomOf = (bars, allBars) => ({
  plotW: 800,
  priceH: 400,
  tfMs: TF,
  bars,
  allBars,
  priceDecimals: 1,
  xOfTime: (t) => (t - T0) / TF,
  timeOfX: (x) => T0 + x * TF,
  yOf: (p) => 400 - (p - 64_000),
  priceOfY: (y) => 64_000 + (400 - y),
});

/* Volume VARIES across the series. With a flat volume a volume-weighted mean is an arithmetic
   mean, and every weighting bug in the file would pass. */
const mkBar = (i) => {
  const price = 64_000 + i * 10;
  return {
    timeStart: T0 + i * TF,
    open: price,
    high: price + 30,
    low: price - 12,
    close: price + 6,
    volume: 100 + (i % 7) * 250,
    trades: 20,
    cells: [{ price, bidVol: 10, askVol: 12, delta: 2, trades: 4 }],
  };
};
const hlc3 = (b) => (b.high + b.low + b.close) / 3;
const expected = (bars, from) => {
  let pv = 0;
  let vol = 0;
  for (let i = from; i < bars.length; i++) {
    pv += hlc3(bars[i]) * bars[i].volume;
    vol += bars[i].volume;
  }
  return pv / vol;
};

let runId = 0;
const reset = () => {
  store.clear();
  Tools.loadFor(`avwap:SYM${++runId}`);
  Tools.setActive('cursor');
};

/* A ctx that records the path it is asked to draw, and refuses a coordinate that is not a
   number - a NaN vertex silently ends the stroke and leaves a line that just stops. */
const recorder = () => {
  const path = [];
  const ops = [];
  /* Grouped by beginPath, because one drawing strokes several: the casing under the line, the
     line, and the short dashed run to the axis. Ungrouped, "the last vertex" is the end of the
     dashes rather than the end of the curve, and the middle of the list is the anchor. */
  const groups = [];
  const paints = [];
  let cur = null;
  const ctxState = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText: () => ({ width: 20 }),
    canvas: { clientWidth: 800, clientHeight: 400 },
  };
  return {
    path,
    groups,
    paints,
    /** The stroke the eye reads as the line: the last one with more than a segment in it. */
    curve: () => [...groups].reverse().find((gp) => gp.length > 2) || [],
    ops,
    ctx: new Proxy(ctxState, {
      get: (t, k) => (k in t ? t[k] : (...a) => {
        for (const v of a) {
          if (typeof v === 'number' && !Number.isFinite(v)) {
            throw new Error(`non-finite coordinate: ${String(k)}(${a.join(',')})`);
          }
        }
        ops.push(String(k));
        if (k === 'stroke' || k === 'fill') paints.push({ op: String(k), alpha: ctxState.globalAlpha });
        if (k === 'beginPath') { cur = []; groups.push(cur); }
        if (k === 'moveTo' || k === 'lineTo') {
          const pt = { op: k, x: a[0], y: a[1] };
          path.push(pt);
          if (cur) cur.push(pt);
        }
      }),
      set: (t, k, v) => { t[k] = v; return true; },
    }),
  };
};

const paint = (g) => {
  const r = recorder();
  Tools.render(r.ctx, g, 'under');
  Tools.render(r.ctx, g, 'over');
  return r;
};

/* ---------------------------------------------- 1. the anchor is pinned to a bar */

reset();
{
  const all = Array.from({ length: 40 }, (_, i) => mkBar(i));
  const g = geomOf(all, all);
  Tools.setActive('avwap');
  // 20.4 bars in: inside bar 20, at a price no bar ever printed
  Tools.pointerDown(20.4, 130, g, null);
  const d = Tools.items()[0];
  check('one anchored VWAP was placed', !!d && d.type === 'avwap');
  check('its anchor sits on a bar, not where the pointer was',
    d.points[0].t === all[20].timeStart, `stored ${d.points[0].t}, bar ${all[20].timeStart}`);
  check('its anchor price is that bar own value, not the price under the cursor',
    near(d.points[0].price, hlc3(all[20])), `${d.points[0].price} vs ${hlc3(all[20])}`);

  /* ------------------------------------------ 2. the line starts at the handle */
  const r = paint(g);
  const first = r.path[0];
  check('the curve starts at the anchor bar CENTRE, not its opening edge',
    !!first && near(first.x, g.xOfTime(all[20].timeStart) + 0.5),
    `first vertex x=${first && first.x}, want ${g.xOfTime(all[20].timeStart) + 0.5}`);
  check('and at the anchor own price, so the handle is on the line',
    !!first && near(first.y, g.yOf(hlc3(all[20])), 0.001), `y=${first && first.y}`);

  /* ------------------------------------------ 3. the arithmetic */
  const curve = r.curve();
  const last = curve[curve.length - 1];
  const want = expected(all, 20);
  check('the last value is the volume-weighted mean from the anchor',
    !!last && near(last.y, g.yOf(want), 0.001), `y=${last && last.y}, want ${g.yOf(want)}`);

  /* ------------------------------------------ 4. it does not move when you scroll */
  const scrolled = paint(geomOf(all.slice(30), all));
  const sCurve = scrolled.curve();
  const sLast = sCurve[sCurve.length - 1];
  check('scrolling the anchor off screen does not move the line',
    !!sLast && near(sLast.y, g.yOf(want), 0.001), `y=${sLast && sLast.y}, want ${g.yOf(want)}`);
  check('and off-screen samples are not stroked', sCurve.length < curve.length,
    `${sCurve.length} vertices visible vs ${curve.length} total`);

  /* ------------------------------------------ 5. the tip is live */
  const before = last.y;
  all[all.length - 1] = {
    ...all[all.length - 1],
    volume: all[all.length - 1].volume * 40,
    high: 70_000,
    low: 69_000,
    close: 69_500,
  };
  const afterCurve = paint(geomOf(all, all)).curve();
  const after = afterCurve[afterCurve.length - 1].y;
  check('the forming bar moves the tip within its own bar', !near(after, before, 0.001),
    `${before} then ${after}`);

  /* ------------------------------------------ 6. the axis tag is settled before the axis */
  const r2 = recorder();
  Tools.render(r2.ctx, geomOf(all, all), 'under');
  const levels = Tools.axisLevels();
  check('the axis level is published by the first pass, not the paint', levels.length === 1,
    `${levels.length} levels after the under pass`);
  check('and it carries a real price', !!levels[0] && Number.isFinite(levels[0].price));
}

/* ---------------------------------------------- 7. grabbing it */

reset();
{
  const all = Array.from({ length: 40 }, (_, i) => mkBar(i));
  const g = geomOf(all, all);
  Tools.setActive('avwap');
  Tools.pointerDown(10.5, 200, g, null);
  const d = Tools.items()[0];
  const t0 = d.points[0].t;
  const r = paint(g);
  const curve = r.curve();
  const mid = curve[Math.floor(curve.length / 2)];
  Tools.setActive('cursor');
  const onCurve = Tools.hitTest(mid.x, mid.y, g);
  check('the curve itself is grabbable away from the anchor',
    !!onCurve && onCurve.id === d.id && onCurve.handle === -1, JSON.stringify(onCurve));
  const onHandle = Tools.hitTest(curve[0].x, curve[0].y, g);
  check('and the handle is where the line begins',
    !!onHandle && onHandle.id === d.id && onHandle.handle === 0, JSON.stringify(onHandle));

  /* ------------------------------------------ 8. dragging re-anchors to a bar */
  Tools.pointerDown(curve[0].x, curve[0].y, g, null);
  Tools.pointerMove(curve[0].x + 4.3, curve[0].y - 17, g);
  Tools.pointerUp();
  const moved = Tools.items()[0];
  check('a dragged anchor lands on a bar, never between two',
    all.some((b) => b.timeStart === moved.points[0].t), `t=${moved.points[0].t}`);
  const bar = all.find((b) => b.timeStart === moved.points[0].t);
  check('and takes that bar own value with it', !!bar && near(moved.points[0].price, hlc3(bar)),
    `${moved.points[0].price} vs ${bar && hlc3(bar)}`);
  check('the drag actually moved it', moved.points[0].t !== t0);

  /* Dragged BY THE HANDLE the anchor goes where the POINTER is, with no half-slot of lag: the
     handle is drawn at a bar's centre and the anchor is stored at its opening stamp, so an offset
     measured from the grab point trailed the hand by half a bar all the way across the chart. */
  const handle = paint(g).curve()[0];
  Tools.pointerDown(handle.x, handle.y, g, null);
  Tools.pointerMove(24.7, handle.y, g);   // pointer inside bar 24
  Tools.pointerUp();
  check('a handle drag lands on the bar under the pointer, not half a bar behind it',
    Tools.items()[0].points[0].t === all[24].timeStart,
    `landed on ${(Tools.items()[0].points[0].t - T0) / TF} min, pointer was inside bar 24`);

  /* Grabbed on the CURVE the line MOVES rather than re-anchors, and it moves by as many SLOTS as
     the pointer crossed - four bars of hand is four bars of line, where measuring the shift in
     milliseconds and snapping down left it a slot behind for most of the drag. */
  const at24 = Tools.items()[0].points[0].t;
  const onCurve2 = paint(g).curve()[8];
  Tools.pointerDown(onCurve2.x, onCurve2.y, g, null);
  Tools.pointerMove(onCurve2.x + 4, onCurve2.y, g);
  Tools.pointerUp();
  check('a curve drag moves the line by as many bars as the pointer crossed',
    Tools.items()[0].points[0].t === at24 + 4 * TF,
    `moved ${(Tools.items()[0].points[0].t - at24) / TF} bars for a four-bar drag`);
}

/* ---------------------------- 9. bars that are not a timeframe apart */

reset();
{
  /* A TICK chart: bars close when a trade count is reached, so their stamps are irregular and
     the gaps between them mean nothing about missing data. The app's own xOfTime maps a bar's
     stamp to its SLOT, which is what is modelled here. */
  const ticks = [0, 3, 61, 62, 400, 401, 402].map((m) => ({ ...mkBar(0), timeStart: T0 + m * 60_000 }));
  const slot = (t) => {
    let lo = 0;
    for (let i = 0; i < ticks.length; i++) if (ticks[i].timeStart <= t) lo = i;
    return t < ticks[0].timeStart ? -1 : lo;
  };
  const gt = {
    ...geomOf(ticks, ticks),
    barKind: 'Tick',
    tfMs: 900_000,
    xOfTime: (t) => slot(t),
  };
  Tools.setActive('avwap');
  Tools.pointerDown(0, 200, gt, null);
  const r = paint(gt);
  const curve = r.curve();
  check('a tick chart plots on bar slots, not on timeframe arithmetic',
    curve.length === ticks.length && near(curve[0].x, 0.5) && near(curve[1].x, 1.5),
    `${curve.length} vertices at x=${curve.map((pt) => pt.x).join(',')}`);
  const lifts = curve.filter((pt) => pt.op === 'moveTo').length;
  check('and does not invent a data gap out of a quiet stretch', lifts === 1,
    `${lifts} pen-downs`);
}

/* ---------------------------- 10. a stored setting of the wrong shape is not trusted */

reset();
{
  const all = Array.from({ length: 30 }, (_, i) => mkBar(i));
  const g = geomOf(all, all);
  Tools.setActive('avwap');
  Tools.pointerDown(5.5, 200, g, null);
  const id = Tools.items()[0].id;
  const bands = {};
  for (let k = 1; k <= 3; k++) for (const side of ['l', 'u']) bands[side + k] = { on: true };
  Tools.patch(id, { bands });
  const proper = paint(g).groups.filter((gp) => gp.length > 2).length;
  Tools.patch(id, { bandMult: [1] });   // a list of the wrong shape, from anywhere
  const junk = paint(g).groups.filter((gp) => gp.length > 2).length;
  check('a malformed band multiplier falls back to sigma rather than drawing nothing',
    junk === proper, `${proper} strokes with a good list, ${junk} with a broken one`);
}

/* ---------------------------- 11. the controls that change how it looks reach the canvas */

reset();
{
  const all = Array.from({ length: 30 }, (_, i) => mkBar(i));
  const g = geomOf(all, all);
  Tools.setActive('avwap');
  Tools.pointerDown(5.5, 200, g, null);
  const id = Tools.items()[0].id;

  const plain = paint(g);
  const fillsPlain = plain.paints.filter((pt) => pt.op === 'fill').length;
  Tools.patch(id, { bandFill: true });
  const filled = paint(g);
  check('Background #1 washes the band without waiting for a band to be switched on',
    filled.paints.filter((pt) => pt.op === 'fill').length > fillsPlain,
    `${fillsPlain} fills plain, ${filled.paints.filter((pt) => pt.op === 'fill').length} with it`);

  Tools.patch(id, { bandFill: null, opacity: 40 });
  /* Deselected first: a grab handle is not the drawing's ink and is drawn at full weight on
     purpose, so leaving it selected would make this assert the wrong thing. */
  Tools.setActive('cursor');
  Tools.pointerDown(700, 380, g, null);
  const faded = paint(g);
  const strong = faded.paints.filter((pt) => pt.op === 'stroke' && pt.alpha > 0.45).length;
  check('the opacity slider reaches the canvas', strong === 0,
    `${strong} strokes still at full weight`);
  Tools.patch(id, { opacity: null });
}

/* ------------------------------- 12. it does not stroke across a hole in the data */

reset();
{
  /* Twenty bars, four hours missing out of the middle of them. */
  const gappy = Array.from({ length: 20 }, (_, i) => mkBar(i < 10 ? i : i + 240));
  const g = geomOf(gappy, gappy);
  Tools.setActive('avwap');
  Tools.pointerDown(0.5, 200, g, null);
  const r = paint(g);
  const strokes = r.groups.filter((gp) => gp.length > 2);
  const jumps = strokes.length
    ? strokes[strokes.length - 1].filter((pt) => pt.op === 'moveTo').length : 0;
  check('the curve lifts its pen over a data gap', jumps === 2,
    `${jumps} pen-downs in the stroke, want 2 - one per side of the hole`);
}

/* ------------------------------- 13. the anchor survives a change of timeframe */

reset();
{
  const minutes = Array.from({ length: 120 }, (_, i) => mkBar(i));
  const g1 = geomOf(minutes, minutes);
  Tools.setActive('avwap');
  Tools.pointerDown(75.5, 200, g1, null); // anchored on minute 75
  const anchorT = Tools.items()[0].points[0].t;

  /* The same drawing on an HOURLY grid, where that anchor falls three quarters of the way into
     the 01:00 bar. It has to start the average at the bar it is inside, not at the next one. */
  const hours = [0, 1, 2, 3].map((h) => ({ ...mkBar(h * 60), timeStart: T0 + h * 3_600_000 }));
  const gh = { ...geomOf(hours, hours), tfMs: 3_600_000, xOfTime: (t) => (t - T0) / 3_600_000 };
  const hCurve = paint(gh).curve();
  check('a coarser timeframe starts at the bar the anchor is INSIDE',
    hCurve.length === 3 && near(hCurve[0].x, 1.5),
    `${hCurve.length} vertices from x=${hCurve[0] && hCurve[0].x}, want 3 from the 01:00 bar`);
  check('and the anchor did not move', Tools.items()[0].points[0].t === anchorT);
}

/* ---------------------------------------------- 14. cloning it produces a SECOND line */

reset();
{
  const all = Array.from({ length: 40 }, (_, i) => mkBar(i));
  const g = geomOf(all, all);
  Tools.setActive('avwap');
  Tools.pointerDown(12.5, 200, g, null);
  paint(g); // a frame, so the module knows how wide a bar is
  const first = Tools.items()[0];
  Tools.apply(first.id, 'clone');
  const items = Tools.items();
  check('clone makes a second anchored VWAP', items.length === 2);
  check('and puts it where it can be seen, not under the original',
    items[1].points[0].t !== items[0].points[0].t,
    `both anchored at ${items[0].points[0].t}`);
  check('still on a bar', all.some((b) => b.timeStart === items[1].points[0].t),
    `t=${items[1].points[0].t}`);
  const menu = Tools.menuFor(first.id);
  check('it carries the drawing menu', Array.isArray(menu) && menu.some((m) => m.action === 'settings'));
}

/* ---------------------------------------------- 15. an anchor with no bars after it */

reset();
{
  const all = Array.from({ length: 6 }, (_, i) => mkBar(i));
  const g = geomOf(all, all);
  Tools.setActive('avwap');
  Tools.pointerDown(200, 200, g, null); // far past the last bar
  let threw = null;
  try { paint(g); } catch (e) { threw = e; }
  check('an anchor past the last bar paints without throwing', !threw, String(threw));
}

console.log(failed ? `\n${failed} anchored-VWAP check(s) failed` : '\nall anchored-VWAP checks pass');
process.exit(failed ? 1 : 0);
