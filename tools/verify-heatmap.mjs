/* The order book heatmap, as PIXELS.
 *
 * This file exists because of a bug that could not be seen by reading and could not be caught by
 * any other check: `for (const [px, bid, ask] of agg)` over a Map yields [key, value] PAIRS, so
 * every cell painted the same bright red and the report was "it is just a red line". Nothing
 * threw. The renderer ran, the coordinates were finite. Only looking at the colours catches it.
 *
 * The rebuild added two more claims that only pixels can settle:
 *
 *   - a line ENDS where its order was filled or pulled, rather than fading or persisting;
 *   - the map is placed in TIME, so panning moves it with the candles instead of stretching it
 *     across the pane. That was the old renderer's actual defect: twenty minutes of book laid out
 *     across three days of chart, every line under a bar it had nothing to do with.
 *
 *   node tools/verify-heatmap.mjs
 */

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

globalThis.EventSource = class { constructor() { this.readyState = 0; } close() {} addEventListener() {} };

/* The offscreen canvas the field is built into. Real enough to hold pixels, which is all the
   renderer asks of it. */
const madeCanvases = [];
globalThis.document = {
  createElement() {
    const c = {
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData: () => {},
      }),
    };
    madeCanvases.push(c);
    return c;
  },
};

const HM = await import('../web/lib/heatmap.js');

/* ---- a recorded window with one wall that gets pulled half way through ---- */
const BASE = 1.06;
const OFF = 512;
const enc = (v) => (v > 0 ? Math.max(1, Math.round(Math.log(v) / Math.log(BASE)) + OFF) : 0);

const H_COLS = 40;
const H_ROWS = 100;
const LO = 76_000;
const HI = 78_000;
const MID = 77_000;
const WALL = 76_600;
const T0 = Date.UTC(2026, 7, 24, 6, 0, 0);
const T1 = T0 + 40 * 60_000;                     // forty minutes, one recorded column a minute
const PULLED_AT = 20;                            // the wall is gone from this column on

const hRowStep = (HI - LO) / H_ROWS;
const field = new Uint16Array(H_COLS * H_ROWS);
const hRowOf = (p) => Math.floor((p - LO) / hRowStep);
for (let c = 0; c < H_COLS; c++) {
  for (let r = 0; r < H_ROWS; r++) {
    const price = LO + r * hRowStep;
    /* Ordinary depth thins out away from the mid, which is what a book looks like, and is in
       the same units as the wall - tens of thousands against nine hundred thousand, the ratio a
       real ladder actually shows. */
    const size = 60_000 * Math.exp(-Math.abs(price - MID) / 300);
    if (size > 1) field[c * H_ROWS + r] = enc(size);
  }
  if (c < PULLED_AT) field[c * H_ROWS + hRowOf(WALL)] = enc(900_000);
}
const hist = {
  from: T0, to: T1, cols: H_COLS, rows: H_ROWS,
  priceLo: LO, priceHi: HI, rowStep: hRowStep,
  fileStep: 20, cadenceMs: 60_000, base: BASE, off: OFF,
  max: 900_000, filled: H_COLS,
  ts: [...Array(H_COLS)].map((_, i) => T0 + i * 60_000),
  mids: [...Array(H_COLS)].fill(MID),
  field,
};

/* ---- a canvas that records what it was asked to draw ---- */
function fakeCtx() {
  const draws = [];
  const ctx = new Proxy({
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
    imageSmoothingEnabled: true,
    measureText: () => ({ width: 20 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    drawImage: (...a) => {
      for (const v of a.slice(1)) {
        if (!Number.isFinite(v)) throw new Error(`non-finite drawImage: ${a.slice(1).join(',')}`);
      }
      draws.push({ sx: a[1], sw: a[3], dx: a[5], dw: a[7] });
    },
  }, {
    get: (t, k) => {
      if (k in t) return t[k];
      return (...a) => {
        for (const v of a) {
          if (typeof v === 'number' && !Number.isFinite(v)) {
            throw new Error(`non-finite coordinate: ${String(k)}(${a.join(',')})`);
          }
        }
      };
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { ctx, draws };
}

const BARS_W = 400;
const PRICE_H = 200;

function geom(left, squeeze) {
  /* xOfTime and its inverse over the pane. `squeeze` stands in for a pan: the same window drawn
     into the right half of the plot, which is what the chart does when you scroll back. */
  const x0 = left + (squeeze ? BARS_W / 2 : 0);
  const w = squeeze ? BARS_W / 2 : BARS_W;
  return {
    symbol: 'BTCUSD', barsW: BARS_W, left, priceH: PRICE_H, dpr: 1,
    priceLo: LO, priceHi: HI, liveDay: false,
    xOfTime: (ms) => x0 + ((ms - T0) / (T1 - T0)) * w,
    timeOfX: (x) => T0 + ((x - x0) / w) * (T1 - T0),
  };
}

function paint(liq, squeeze = false) {
  HM.__seed({ hist, symbol: 'BTCUSD' });
  const { ctx, draws } = fakeCtx();
  const g = geom(30, squeeze);
  HM.render(ctx, { ...g, liq: { show: true, ...liq } });
  return { built: HM.__lastField(), draws };
}

const DEFAULTS = { showTopPct: 25, hotTopPct: 5, opacity: 0.9, scheme: 'Thermal' };

/* ---- the field is painted, and it is not one flat colour ---- */
{
  const { built } = paint(DEFAULTS);
  check('the map paints', !!built && built.cells > 0, built ? `${built.cells} cells` : 'nothing built');

  const px = (c, r) => {
    const i = ((built.rows - 1 - r) * built.cols + c) * 4;
    return [built.data[i], built.data[i + 1], built.data[i + 2], built.data[i + 3]];
  };
  const rowOf = (p) => Math.floor(((p - LO) / (HI - LO)) * built.rows);
  const colOfTs = (ts) => Math.floor(((ts - T0) / (T1 - T0)) * built.cols);

  const wallRow = rowOf(WALL);
  const before = px(colOfTs(T0 + 5 * 60_000), wallRow);
  const after = px(colOfTs(T0 + 30 * 60_000), wallRow);
  /* A level in the MIDDLE of the distribution, not at the top of it. The mid row itself is the
     biggest ordinary bin in the fixture and lands in the top one per cent, so it is hot whatever
     the shares are set to - which says nothing about grading. */
  const ordinary = px(colOfTs(T0 + 5 * 60_000), rowOf(MID - 150));

  check('the wall is hot while it rests', before[3] > 200 && before[0] > 180,
    `rgba(${before.join(',')})`);
  /* THE ASK, IN ONE LINE: pulled means the line stops, not that it fades. */
  check('the line ENDS where the wall is pulled', after[3] === 0, `rgba(${after.join(',')})`);
  check('ordinary depth still shows, and colder', ordinary[3] > 0 && ordinary[0] < before[0],
    `wall ${before[0]} vs book ${ordinary[0]}`);
  /* The far book is real depth and is still nowhere near the cut-off: a dark ground with lines
     on it is the picture, not a wash. */
  check('thin depth stays under the cut-off', px(colOfTs(T0), rowOf(LO + 60))[3] === 0);

  /* More than three distinct colours, or the ramp has collapsed and sizes are unreadable. */
  const seen = new Set();
  for (let c = 0; c < built.cols; c += 3) {
    for (let r = 0; r < built.rows; r += 2) {
      const p = px(c, r);
      if (p[3]) seen.add(p.slice(0, 3).join(','));
    }
  }
  check('the ramp grades rather than saturating', seen.size >= 6, `${seen.size} distinct colours`);
}

/* ---- the cut-offs are SHARES, which is the property that makes them stable ---- */
{
  const cellsAt = (showTop) => paint({ ...DEFAULTS, showTopPct: showTop }).built.cells;
  const all = cellsAt(100);
  const quarter = cellsAt(25);
  const tenth = cellsAt(10);
  check('showing the biggest quarter draws about a quarter',
    Math.abs(quarter / all - 0.25) < 0.06, `${(100 * quarter / all).toFixed(1)}% of ${all}`);
  check('showing the biggest tenth draws about a tenth',
    Math.abs(tenth / all - 0.10) < 0.05, `${(100 * tenth / all).toFixed(1)}% of ${all}`);

  /* THE POINT OF A SHARE: the same book with one enormous extra wall must still draw a quarter.
     A fraction-of-the-maximum floor moves under exactly this change, which is what made the same
     renderer look sparse on one afternoon and washed out on the next. */
  const withWhale = new Uint16Array(field);
  withWhale[5 * H_ROWS + hRowOf(76_200)] = enc(400_000_000);
  const before = quarter;
  hist.field = withWhale;
  const after = cellsAt(25);
  hist.field = field;
  check('a whale does not change how much of the map is drawn',
    Math.abs(after - before) / before < 0.05, `${before} -> ${after} cells`);

  const rowOf = (p) => Math.floor(((p - LO) / (HI - LO)) * 200);
  const b = paint({ ...DEFAULTS, showTopPct: 2 }).built;
  const i = ((b.rows - 1 - rowOf(WALL)) * b.cols + 10) * 4;
  check('the wall survives any share it is inside', b.data[i + 3] > 0);

  /* Two upper cut-offs, one field, one cell: where the top of the ramp is put decides how far up
     it a middling level lands. A wall is clipped to the crest either way - that is what "at or
     above the upper cut-off is solid" means - so the claim is asserted on ordinary depth. */
  const warmth = (hot) => {
    const built = paint({ ...DEFAULTS, hotTopPct: hot }).built;
    const r = Math.floor(((MID - 150 - LO) / (HI - LO)) * built.rows);
    const i = ((built.rows - 1 - r) * built.cols + 10) * 4;
    return built.data[i + 1];
  };
  check('the hot share decides how far up the ramp a level lands', warmth(20) > warmth(1) + 15,
    `green ${warmth(20)} at 20% vs ${warmth(1)} at 1%`);
}

/* ---- opacity is opacity ---- */
{
  const solid = paint({ ...DEFAULTS, opacity: 1 }).built;
  const faint = paint({ ...DEFAULTS, opacity: 0.3 }).built;
  const alphaOf = (b) => {
    for (let k = 3; k < b.data.length; k += 4) if (b.data[k]) return b.data[k];
    return 0;
  };
  check('opacity reaches the pixels', alphaOf(faint) < alphaOf(solid) * 0.6,
    `${alphaOf(faint)} vs ${alphaOf(solid)}`);
}

/* ---- IN TIME: the map goes where the chart says, not across the whole pane ----
 *
 * This is the old renderer's actual defect, so it is asserted on the PIXELS: the recorded forty
 * minutes must occupy the whole plot when the chart shows exactly those forty minutes, and the
 * right half of it when the chart has been scrolled so those minutes only fill half. A map laid
 * out per snapshot rather than per timestamp fills the pane either way. */
{
  const litSpan = (built) => {
    let first = -1;
    let last = -1;
    for (let c = 0; c < built.cols; c++) {
      let lit = false;
      for (let r = 0; r < built.rows && !lit; r++) {
        if (built.data[((built.rows - 1 - r) * built.cols + c) * 4 + 3]) lit = true;
      }
      if (lit) { if (first < 0) first = c; last = c; }
    }
    return [first / built.cols, (last + 1) / built.cols];
  };
  const full = paint(DEFAULTS);
  const panned = paint(DEFAULTS, true);
  check('the map is drawn', full.draws.length > 0 && panned.draws.length > 0);

  const [f0, f1] = litSpan(full.built);
  const [p0, p1] = litSpan(panned.built);
  check('unpanned, the recording fills the plot', f0 < 0.02 && f1 > 0.98,
    `${(f0 * 100).toFixed(0)}%..${(f1 * 100).toFixed(0)}%`);
  check('panned, the recording sits in the half it belongs to', p0 > 0.45 && p0 < 0.55 && p1 > 0.98,
    `${(p0 * 100).toFixed(0)}%..${(p1 * 100).toFixed(0)}%`);

  const span = (d) => [Math.min(...d.map((v) => v.dx)), Math.max(...d.map((v) => v.dx + v.dw))];
  const [d0, d1] = span(full.draws);
  check('the blit covers the plot exactly', Math.abs(d0 - 30) < 2 && Math.abs(d1 - 430) < 2,
    `${d0.toFixed(1)}..${d1.toFixed(1)}`);
  const full2 = full.draws;
  check('chunks are laid left to right without overlap',
    full2.every((d, i) => i === 0 || d.dx >= full2[i - 1].dx + full2[i - 1].dw - 0.001));
  check('every source column is drawn exactly once',
    full2[0].sx === 0
      && full2[full2.length - 1].sx + full2[full2.length - 1].sw === full.built.cols
      && full2.every((d, i) => i === 0 || d.sx === full2[i - 1].sx + full2[i - 1].sw),
    full2.map((d) => `${d.sx}+${d.sw}`).join(' '));
}

/* ---- a window with nothing recorded says so, and does not draw a lie ---- */
{
  HM.__seed({ hist: null, symbol: 'BTCUSD' });
  const { ctx, draws } = fakeCtx();
  HM.render(ctx, { ...geom(30, false), liq: { show: true, ...DEFAULTS } });
  check('no recording draws nothing', draws.length === 0);
}

/* ---- a chart that never stops moving still gets a request away ----
 *
 * The first debounce cleared its own timer whenever the wanted window changed, and on a live
 * chart the right edge follows the tape, so the window changes every frame and the timer was
 * cancelled before it ever fired. Production showed "no recorded depth" for ever while both
 * server routes answered curl perfectly. Nothing about that is visible in a screenshot of one
 * frame or in a single render call - it needs frames.
 */
{
  const calls = [];
  globalThis.fetch = (url) => { calls.push(String(url)); return new Promise(() => {}); };
  HM.__seed({ hist: null, symbol: 'BTCUSD', frozen: false });

  const { ctx } = fakeCtx();
  let t = T0;
  /* Sixty frames over six hundred milliseconds, each asking for a window a little further right,
     which is exactly what a live edge does. */
  for (let i = 0; i < 60; i++) {
    const g = geom(30, false);
    HM.render(ctx, {
      ...g,
      timeOfX: (x) => t + ((x - 30) / BARS_W) * (T1 - T0),
      xOfTime: (ms) => 30 + ((ms - t) / (T1 - T0)) * BARS_W,
      liq: { show: true, ...DEFAULTS },
    });
    t += 400;                                  // the window slides, frame after frame
    await new Promise((r) => setTimeout(r, 10));
  }
  /* ASKED WHILE IT WAS STILL MOVING. Checking after the frames stop is the check that passed on
     the broken version: a cancelled timer fires happily once the cancelling stops, and the bug
     was that it never fired WHILE the chart was live. */
  check('a moving chart still asks for its history', calls.length > 0,
    `${calls.length} requests during 60 frames`);
  await new Promise((r) => setTimeout(r, 500));
  check('and does not ask once per frame', calls.length < 10, `${calls.length} requests`);
}

console.log(failed ? `\n${failed} failed` : '\nall ok');
process.exit(failed ? 1 : 0);
