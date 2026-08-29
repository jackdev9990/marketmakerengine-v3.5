/* THE COLOUR CONTROL IS TWO NUMBERS THAT MUST NOT TOUCH EACH OTHER.
 *
 *   node tools/verify-colors.mjs
 *
 * The owner's report was one sentence: lower the opacity of the line around a rectangle, put the
 * fill opacity at a hundred, and "it doesn't show the middle part". Three separate faults were
 * behind it, and every one of them is the kind that looks like a working control:
 *
 *   1. The line's slider was the WHOLE OBJECT'S alpha. The fill was painted as a fraction of it,
 *      so taking the border to nothing took the wash with it - the one thing a fill control exists
 *      to do was the one thing it could not do.
 *   2. That alpha was then applied TWICE. `A(inAlpha)` where `A()` already carries it squared the
 *      number: 50 painted at 25, 30 at 9. A control that is applied twice looks exactly like a
 *      control that is broken, and it reads in the source as if it were correct.
 *   3. Four shapes - the rotated rectangle, the three channels and the regression band - had their
 *      wash written as a literal and never looked at the fill colour or the fill opacity at all.
 *      They still showed a bucket button. It moved two values that reached the canvas and were
 *      thrown away.
 *
 * None of the three throws. A drawing painted at four per cent renders perfectly happily, and the
 * only witness is somebody looking at the screen. So the alpha the canvas is ACTUALLY handed is
 * measured here, per channel, on every shape that has an inside.
 *
 * The last two checks are about the control rather than the paint: that a colour and an opacity
 * are never both allowed to carry the same alpha (the picker returns #rrggbbaa, the slider returns
 * a percentage, and if both are stored they multiply), and that the palette grid is a rectangle -
 * eight greys in a ten-wide grid left a hole in the corner of the first thing the eye lands on.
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
const { splitOpacity, withOpacity } = await import('../web/lib/color-picker.js');
const { PALETTE_ROWS } = await import('../web/lib/color-control.js');

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;

/* ------------------------------------------------------------------ a chart to draw on */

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
    cells: [{ price, bidVol: 10, askVol: 12, delta: 2, trades: 4 }],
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

/* Every ink op, with the alpha AND the colour in force when it happened - the colour is the half
   the older opacity gate does not keep, and it is what separates "the fill was painted" from "the
   fill was painted in the line's colour". */
const INK = new Set(['stroke', 'fill', 'fillText', 'strokeText', 'fillRect', 'strokeRect', 'arc']);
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
      if (k === 'save') saved.push({ a: t.globalAlpha, f: t.fillStyle, s: t.strokeStyle });
      if (k === 'restore' && saved.length) {
        const was = saved.pop();
        t.globalAlpha = was.a;
        t.fillStyle = was.f;
        t.strokeStyle = was.s;
      }
      if (INK.has(String(k))) {
        paints.push({
          op: String(k),
          alpha: t.globalAlpha,
          fill: String(t.fillStyle).toLowerCase(),
          stroke: String(t.strokeStyle).toLowerCase(),
        });
      }
      void a;
    }),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { paints, ctx };
}

let runId = 0;
/** Place one drawing of `type` and return it, with nothing else on the chart. */
function place(type) {
  store.clear();
  Tools.loadFor(`col:SYM${++runId}`);
  Tools.setActive('cursor');
  const spec = Tools.TOOLS.find((t) => t.id === type)
    || { id: type, points: type === 'rotrect' ? 3 : 2 };
  Tools.setActive(type);
  const at = [[4, 120], [30, 220], [18, 300], [36, 150]];
  const n = spec.points > 0 ? spec.points : 2;
  for (let i = 0; i < n; i++) Tools.pointerDown(at[i][0], at[i][1], geom, null);
  return Tools.items()[0] || null;
}
/** Deselect, paint both passes, hand back everything that touched the canvas. */
function paint(deselect = true) {
  if (deselect) {
    Tools.setActive('cursor');
    Tools.pointerDown(780, 390, geom, null);
  }
  const r = recorder();
  Tools.render(r.ctx, geom, 'under');
  Tools.render(r.ctx, geom, 'over');
  return r.paints;
}

/* ------------------------------------------------ 1. the line's opacity is the LINE's alone */

{
  const d = place('rect');
  Tools.patch(d.id, { opacity: 0, fill: '#00ff00', fillOpacity: 100 });
  const paints = paint();
  const green = paints.filter((p) => p.fill === '#00ff00' && p.op === 'fillRect');
  check('a rectangle with no line still shows its fill',
    green.length > 0 && near(green[0].alpha, 1),
    green.length === 0
      ? 'nothing was filled in the fill colour at all - the wash went with the border'
      : `the fill landed at ${green[0].alpha.toFixed(3)}, not 1.000`);
  const strokes = paints.filter((p) => p.op === 'strokeRect' || p.op === 'stroke');
  check('and the border really is gone',
    strokes.every((p) => p.alpha === 0),
    `${strokes.filter((p) => p.alpha > 0).length} stroke(s) still painted`);
}

/* ---------------------------------------------------- 2. the opacity is applied ONCE, not twice */

for (const [type, pct] of [['rect', 50], ['trend', 50], ['circle', 30], ['hline', 80]]) {
  const d = place(type);
  Tools.patch(d.id, { opacity: pct });
  const paints = paint().filter((p) => p.op === 'stroke' || p.op === 'strokeRect');
  const top = paints.length ? Math.max(...paints.map((p) => p.alpha)) : 0;
  check(`${type} at ${pct}% paints its line at ${pct}%`,
    paints.length > 0 && near(top, pct / 100),
    paints.length === 0 ? 'no stroke at all'
      : `strongest stroke landed at ${(top * 100).toFixed(1)}% - ${near(top, (pct / 100) ** 2) ? 'the square of what was asked, so the alpha is applied twice' : 'neither the stated value nor its square'}`);
}

/* ------------------------------------- 3. every shape with an inside answers its OWN fill keys */

for (const type of [...Tools.FILLABLE]) {
  const d = place(type);
  if (!d) { check(`${type} places`, false, 'nothing was committed'); continue; }
  Tools.patch(d.id, { fill: '#00ff00', fillOpacity: 64, opacity: 100 });
  const paints = paint();
  const mine = paints.filter((p) => p.fill === '#00ff00');
  check(`${type} takes its wash from the bucket, not from a literal`,
    mine.length > 0 && mine.some((p) => near(p.alpha, 0.64)),
    mine.length === 0
      ? 'nothing was painted in the fill colour - the wash ignores d.fill'
      : `painted at ${mine.map((p) => p.alpha.toFixed(2)).join(', ')} and not at 0.64`);
}

/* ------------------------------------------------ 4. a faded drawing keeps a handle you can grab */

{
  const d = place('rect');
  Tools.patch(d.id, { opacity: 0, fill: '#00ff00', fillOpacity: 60 });
  Tools.setActive('cursor');
  Tools.select(d.id);
  const paints = paint(false).filter((p) => p.op === 'arc' || p.fill === '#ffffff');
  check('a selected drawing keeps its handles at full weight',
    paints.some((p) => near(p.alpha, 1)),
    'the grips faded with the drawing, so an object with no outline had nothing to grab');
}

/* -------------------------------------------- 5. one opacity per channel, never two spellings */

check('splitOpacity and withOpacity round-trip',
  splitOpacity('#f2364580').opacity === 50
  && splitOpacity('#f2364580').hex === '#f23645'
  && splitOpacity('#f23645').opacity === 100
  && withOpacity('#f23645', 50) === '#f2364580'
  && withOpacity('#f23645', 100) === '#f23645',
  `got ${JSON.stringify(splitOpacity('#f2364580'))} and ${withOpacity('#f23645', 50)}`);

{
  const d = place('rect');
  const chans = Tools.colourChannels(d.id);
  check('a rectangle has a line and a fill', chans.map((c) => c.key).join(',') === 'line,fill',
    chans.map((c) => c.key).join(','));
  const trend = place('trend');
  check('a line has a line colour and a text colour',
    Tools.colourChannels(trend.id).map((c) => c.key).join(',') === 'line,text',
    Tools.colourChannels(trend.id).map((c) => c.key).join(','));
}

for (const [type, key] of [['rect', 'line'], ['rect', 'fill'], ['trend', 'text']]) {
  const d = place(type);
  const ch = Tools.colourChannels(d.id).find((c) => c.key === key);
  for (const pct of [0, 35, 100]) {
    Tools.patch(d.id, ch.patch({ colour: '#f23645', opacity: pct }));
    const back = ch.get();
    check(`${type}/${key} at ${pct}% comes back as ${pct}%`,
      back.opacity === pct && back.colour.toLowerCase() === '#f23645',
      `read back ${JSON.stringify(back)}`);
    /* And the SAME alpha must not also be sitting in the colour. Two places holding one number is
       how a 40% red under a slider reading 100 came to paint at 40 and then at 20. */
    const raw = Tools.getDrawing(d.id);
    const carriers = ['color', 'fill', 'labelColor']
      .filter((k) => typeof raw[k] === 'string' && /^#[0-9a-f]{8}$/i.test(raw[k]) && raw[k].slice(7) !== 'ff');
    check(`${type}/${key} at ${pct}% keeps its opacity in one place`,
      key === 'text' ? carriers.length <= 1 : carriers.length === 0,
      `alpha also stored inside ${carriers.join(', ')}`);
  }
}

/* ----------------------------------------- 6. cancel puts back the absences, not the defaults */

{
  const d = place('rect');
  const snap = Tools.colourSnapshot(d.id);
  check('a fresh drawing snapshots as all-absent',
    Tools.COLOUR_KEYS.every((k) => snap[k] === null),
    JSON.stringify(snap));
  const ch = Tools.colourChannels(d.id).find((c) => c.key === 'fill');
  /* What a cancelled picker does: preview a colour onto the drawing, then wind it back. */
  Tools.patch(d.id, ch.patch({ colour: '#ff5252', opacity: 80 }), { silent: true });
  Tools.colourRestore(d.id, snap, { silent: true });
  const raw = Tools.getDrawing(d.id);
  check('and restores as all-absent, not as four defaults',
    Tools.COLOUR_KEYS.every((k) => raw[k] === undefined),
    `left behind ${Tools.COLOUR_KEYS.filter((k) => raw[k] !== undefined).map((k) => `${k}=${raw[k]}`).join(', ')} - a cancel that promotes defaults into settings is not a cancel`);
  /* And a snapshot of a drawing that HAS been coloured restores those values, not nothing. */
  Tools.patch(d.id, ch.patch({ colour: '#089981', opacity: 45 }));
  const snap2 = Tools.colourSnapshot(d.id);
  Tools.patch(d.id, ch.patch({ colour: '#ffffff', opacity: 5 }));
  Tools.colourRestore(d.id, snap2);
  check('a snapshot of a coloured drawing comes back whole',
    ch.get().colour.toLowerCase() === '#089981' && ch.get().opacity === 45,
    JSON.stringify(ch.get()));
}

/* ------------------------------------------------------ 7. one door onto the colour surface */

/* A second way to pick a colour is how the product had two in the first place. Every surface that
   offers a colour goes through color-control.js; the raw picker is opened by that module and by
   nothing else, so it stays the thing behind the "custom" button rather than a rival to it. */
{
  const { readFileSync, readdirSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const LIB = fileURLToPath(new URL('../web/lib/', import.meta.url));
  const ALLOWED = new Set(['color-control.js', 'color-picker.js']);
  const rogue = readdirSync(LIB)
    .filter((f) => f.endsWith('.js') && !ALLOWED.has(f))
    .filter((f) => /openColorPicker/.test(readFileSync(join(LIB, f), 'utf8')));
  check('only the colour control opens the raw picker',
    rogue.length === 0,
    `${rogue.join(', ')} reach past it - a second door onto a colour is how this product came to have two`);
}

/* ------------------------------------------------------------- 8. the grid is a rectangle */

{
  const widths = [...new Set(PALETTE_ROWS.map((r) => r.length))];
  check('every palette row is the same width',
    widths.length === 1 && widths[0] === 10,
    `rows of ${PALETTE_ROWS.map((r) => r.length).join(', ')} - a short row leaves a hole in the grid`);
  const flat = PALETTE_ROWS.flat();
  check('no colour appears in the palette twice',
    new Set(flat.map((c) => c.toLowerCase())).size === flat.length,
    'two cells of the same colour read as a mistake, because they are one');
}

console.log(failed
  ? `\n${failed} colour check(s) failed`
  : '\nline and fill are separate channels, each applied once, in one place');
process.exit(failed ? 1 : 0);
