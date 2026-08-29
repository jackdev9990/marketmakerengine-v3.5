/* Opacity is a control, so it has to reach the canvas - on every drawing, not on one.
 *
 * The floating bar over a selected drawing carries an opacity slider, and `render` duly put the
 * value on the context before handing the drawing to its paint. The first line of every paint then
 * assigned globalAlpha outright, and so did a couple of dozen lines inside the individual cases.
 * The number was written and thrown away before a single pixel was drawn: a slider you can move,
 * that changes nothing, on twenty-odd drawing types.
 *
 * Nothing throws when a control does nothing, and a drawing at 100% looks exactly like a drawing
 * whose opacity was ignored, so this is a property: paint each type at 40% and assert that no
 * stroke, fill or glyph lands at full weight. Selection handles are excluded - a grab handle is
 * not the drawing's ink and is drawn at full weight on purpose.
 *
 *   node tools/verify-opacity.mjs
 */

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
};
globalThis.matchMedia = () => ({ matches: false });

const Tools = await import('../web/lib/tools.js');

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const T0 = 1_700_000_000_000;
const TF = 60_000;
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
    cells: [
      { price, bidVol: 10, askVol: 12, delta: 2, trades: 4 },
      { price: price + 10, bidVol: 8, askVol: 6, delta: -2, trades: 3 },
    ],
  };
};
const bars = Array.from({ length: 40 }, (_, i) => mkBar(i));
const geom = {
  plotW: 800,
  priceH: 400,
  tfMs: TF,
  bars,
  allBars: bars,
  tickSize: 10,
  priceDecimals: 1,
  xOfTime: (t) => (t - T0) / TF,
  timeOfX: (x) => T0 + x * TF,
  yOf: (p) => 400 - (p - 64_000),
  priceOfY: (y) => 64_000 + (400 - y),
};

/* Everything that puts ink on the canvas, with the alpha in force when it happened. */
const INK = new Set(['stroke', 'fill', 'fillText', 'strokeText', 'fillRect', 'strokeRect',
  'drawImage']);

function recorder() {
  const paints = [];
  const state = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalCompositeOperation: 'source-over',
    measureText: () => ({ width: 24 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    canvas: { clientWidth: 800, clientHeight: 400 },
  };
  const saved = [];
  const ctx = new Proxy(state, {
    get: (t, k) => (k in t ? t[k] : (...a) => {
      if (k === 'save') saved.push(t.globalAlpha);
      if (k === 'restore' && saved.length) t.globalAlpha = saved.pop();
      if (INK.has(String(k))) paints.push({ op: String(k), alpha: t.globalAlpha });
    }),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { paints, ctx };
}

let runId = 0;
function place(type) {
  store.clear();
  Tools.loadFor(`op:SYM${++runId}`);
  Tools.setActive('cursor');
  const spec = Tools.TOOLS.find((t) => t.id === type);
  Tools.setActive(type);
  /* Anchors land INSIDE the loaded bars. Off the end of the data a regression has nothing to fit
     and paints nothing at all, which would read here as a drawing that respects its opacity. */
  if (spec.points === -1) {
    Tools.pointerDown(4, 120, geom, null);
    for (let i = 1; i <= 6; i++) Tools.pointerMove(4 + i * 4, 120 + i * 15, geom);
    Tools.pointerUp();
  } else if (spec.points === -3) {
    for (const [x, y] of [[4, 100], [12, 180], [22, 120], [33, 200]]) {
      Tools.pointerDown(x, y, geom, null);
    }
    Tools.finishMulti();
  } else {
    const at = [[4, 120], [30, 220], [18, 300], [36, 150]];
    for (let i = 0; i < spec.points; i++) Tools.pointerDown(at[i][0], at[i][1], geom, null);
  }
  return Tools.items()[0] || null;
}

for (const spec of Tools.TOOLS) {
  if (spec.id === 'cursor' || spec.id === 'zoomin') continue; // neither leaves a drawing behind
  const d = place(spec.id);
  if (!d) { check(`${spec.title} places a drawing`, false, 'nothing was committed'); continue; }
  Tools.patch(d.id, { opacity: 40 });
  /* Deselected: the handles a selected drawing wears are chrome, not ink, and are meant to be
     drawn at full weight so you can still find them on a faded object. */
  Tools.setActive('cursor');
  Tools.pointerDown(780, 390, geom, null);
  const r = recorder();
  Tools.render(r.ctx, geom, 'under');
  Tools.render(r.ctx, geom, 'over');
  const loud = r.paints.filter((p) => p.alpha > 0.45);
  const kinds = [...new Set(loud.map((p) => p.op))].join(', ');
  check(`${spec.title} fades to what its opacity says`,
    r.paints.length > 0 && loud.length === 0,
    r.paints.length === 0
      ? 'nothing was painted at all'
      : `${loud.length} of ${r.paints.length} paints still at full weight (${kinds})`);
}

console.log(failed ? `\n${failed} drawing type(s) ignore their own opacity`
  : '\nevery drawing type honours its opacity');
process.exit(failed ? 1 : 0);
