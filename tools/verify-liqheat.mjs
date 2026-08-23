/* The liquidation heatmap's engine.
 *
 * This file exists because the failures that made the first heatmap unusable were all INVISIBLE to
 * every other check in this repo. Nothing threw. The renderer ran, the coordinates were finite,
 * the imports resolved, the CSS matched. It simply drew a picture that was wrong, and the only way
 * to catch that is to look at the numbers coming out of the field builder.
 *
 * The specific defects, each with a case below:
 *  - the plot's empty cells were painted black rather than the ramp's floor, so the surface had
 *    holes in it everywhere the archive was merely quiet;
 *  - the ramp had two stops and a hard threshold, so a level was either invisible or shouting and
 *    there was nothing in between to read;
 *  - the axis stepped the band into six equal slices and printed whatever they landed on, which
 *    is how a price axis comes to read 89,689 / 85,521 / 81,353;
 *  - every column was one snapshot wide regardless of when it happened, so the field and the price
 *    path drawn over it disagreed about x wherever the sweep skipped a beat;
 *  - a snapshot taken while the sweep was still warming up carries a third of the accounts, and
 *    drawn as-is it prints a seam down the plot that reads exactly like a cascade.
 *
 *   node tools/verify-liqheat.mjs
 */

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const H = await import('../web/lib/liqheat.js');

/* ------------------------------------------------------------------ colour */

for (const [id, r] of Object.entries(H.RAMPS)) {
  const lut = H.rampLut(id);
  check(`${id}: the ramp is a 256-entry lookup`, lut.length === 256 * 3, `${lut.length / 3} entries`);
  const lum = (i) => 0.2126 * lut[i * 3] + 0.7152 * lut[i * 3 + 1] + 0.0722 * lut[i * 3 + 2];
  /* Monotonic in brightness is the whole contract: on a heatmap, brighter must mean bigger, or
     the picture cannot be read without the colour bar in hand. Sampled rather than every step,
     because a perceptual ramp is allowed a flat pair here and there. */
  let rises = 0;
  for (let i = 16; i < 256; i += 16) if (lum(i) > lum(i - 16)) rises++;
  check(`${id}: brighter means bigger, end to end`, rises >= 13, `${rises} of 15 samples rise`);
  check(`${id}: the floor is a colour, not the page`, lum(0) > 12 && lum(0) < 90, `floor luminance ${lum(0).toFixed(1)}`);
  /* Distinct midtones. The old two-stop ramp would fail this: it had one blue and one amber. */
  const shades = new Set();
  for (let i = 0; i < 256; i += 8) shades.add(`${lut[i * 3]},${lut[i * 3 + 1]},${lut[i * 3 + 2]}`);
  check(`${id}: the ramp has midtones`, shades.size >= 24, `${shades.size} distinct shades sampled`);
}
check('an unknown ramp name still returns a ramp', H.rampLut('nope').length === 256 * 3);
check('the floor colour is exported as CSS', /^#[0-9a-f]{6}$/i.test(H.rampFloor('viridis')), H.rampFloor('viridis'));

/* ------------------------------------------------------------------- axes */

{
  const t = H.priceTicks(68_412, 88_930, 7);
  check('price rungs are round numbers', t.every((p) => p % 1000 === 0 || p % 500 === 0), t.join(' '));
  check('price rungs are inside the band', t[0] >= 68_412 && t[t.length - 1] <= 88_930, t.join(' '));
  check('a band gets a usable number of rungs', t.length >= 4 && t.length <= 14, `${t.length} rungs`);
  check('a degenerate band asks for nothing', H.priceTicks(100, 100, 7).length === 0);
}
{
  /* A window that starts at 18:13, which is what a "last 24 hours" window does. The rungs must
     still land on the clock, not on 18:13 plus a sixth of the span. */
  const t0 = Date.UTC(2026, 7, 22, 18, 13, 41);
  const ticks = H.timeTicks(t0, t0 + 24 * 3_600_000, 6);
  check('time rungs land on the clock', ticks.every((k) => new Date(k.ms).getUTCMinutes() % 5 === 0),
    ticks.map((k) => k.label).join(' '));
  check('time rungs are labelled', ticks.every((k) => /^\d\d:\d\d$|^[A-Z][a-z]{2} \d+$/.test(k.label)),
    ticks.map((k) => k.label).join(' '));
  const majors = ticks.filter((k) => k.major);
  check('the day turning is the only major rung', majors.length === 1 && /^[A-Z][a-z]{2} /.test(majors[0].label),
    majors.map((k) => k.label).join(' '));
  const wide = H.timeTicks(t0, t0 + 30 * 86_400_000, 6);
  check('a month-wide window steps in days', wide.every((k) => k.major), wide.map((k) => k.label).join(' '));
}

/* ------------------------------------------------------------------- band */

const mkSnap = (t, mark, levels, opts = {}) => ({
  t,
  mark,
  whales: opts.whales ?? 200,
  bucketSize: opts.bucketSize ?? 500,
  buckets: levels.map(([p, l, s]) => [p, l, s ?? 0, 3]),
});

{
  const base = Date.UTC(2026, 7, 22, 0, 0, 0);
  const snaps = [];
  for (let i = 0; i < 60; i++) {
    snaps.push(mkSnap(base + i * 300_000, 77_000 + i * 4, [
      [70_000, 40e6, 0], [72_500, 12e6, 0], [80_000, 0, 22e6], [84_000, 0, 6e6],
      /* the nonsense Hyperliquid genuinely reports */
      [163_000_000_000, 1e6, 0], [4_000, 3e6, 0],
    ]));
  }
  const band = H.fitHeatBand(snaps, []);
  check('the band survives a 163-billion liquidation price', band && band[1] < 200_000, JSON.stringify(band));
  check('the band holds the price path', band && band[0] < 77_000 && band[1] > 77_236, JSON.stringify(band));
  check('the band reaches the dense part of the ladder', band && band[0] <= 72_500 && band[1] >= 80_000,
    JSON.stringify(band));
  check('an empty archive has no band', H.fitHeatBand([], []) === null);

  /* Candles must never be cropped: a heatmap whose price runs off the top is broken however
     good the field looks. */
  const spiky = [{ t: base, o: 77_000, h: 96_000, l: 60_000, c: 77_000 }];
  const b2 = H.fitHeatBand(snaps, spiky);
  check('the band never crops the candles', b2 && b2[0] <= 60_000 && b2[1] >= 96_000, JSON.stringify(b2));
}

/* -------------------------------------------------------------- half-swept */

{
  const base = Date.UTC(2026, 7, 22, 0, 0, 0);
  const snaps = [];
  for (let i = 0; i < 40; i++) {
    /* five of them taken while the sweep was rebuilding its account set */
    const thin = i >= 20 && i < 25;
    snaps.push(mkSnap(base + i * 300_000, 77_000, [[70_000, thin ? 8e6 : 40e6, 0]],
      { whales: thin ? 60 : 210 }));
  }
  const kept = H.usableSnaps(snaps);
  check('half-warmed sweeps are left out', kept.length === 35, `${kept.length} of 40 kept`);
  check('the survivors are all full sweeps', kept.every((s) => s.whales >= 150));
  /* But not to the point of inventing a window: if most of it was swept thin, that IS the window. */
  const mostlyThin = snaps.map((s, i) => (i > 6 ? { ...s, whales: 40 } : s));
  check('a mostly-thin window is shown as it is', H.usableSnaps(mostlyThin).length === snaps.length,
    `${H.usableSnaps(mostlyThin).length} kept`);
  check('a short series is never filtered', H.usableSnaps(snaps.slice(0, 5)).length === 5);
}

/* ------------------------------------------------------------------ field */

/* A canvas stand-in that records what was written, so the raster can be inspected without a
   browser. Only the three calls buildField makes are implemented. */
function fakeCanvas(w, h) {
  const cv = {
    width: w,
    height: h,
    data: null,
    getContext: () => ({
      createImageData: (cw, chh) => ({ width: cw, height: chh, data: new Uint8ClampedArray(cw * chh * 4) }),
      putImageData: (img) => { cv.data = img; },
    }),
  };
  return cv;
}

{
  const base = Date.UTC(2026, 7, 22, 0, 0, 0);
  const snaps = [];
  for (let i = 0; i < 60; i++) {
    /* One heavy level and one ordinary one, plus a five-minute cadence with a real hole in it:
       snapshots 20..40 are simply missing. The hold is deliberately generous - a liquidation level
       is a position, not a print - so the hole has to be a genuine outage, well past the
       three-quarters of an hour a column may carry the reading before it. */
    if (i >= 20 && i < 41) continue;
    snaps.push(mkSnap(base + i * 300_000, 77_000, [[70_000, 40e6, 0], [80_000, 0, 3e6]]));
  }
  const t0 = base;
  const t1 = base + 59 * 300_000;
  const cols = 240;
  const rows = 200;
  const f = H.buildField(snaps, { lo: 66_000, hi: 84_000, t0, t1, cols, rows, ramp: 'viridis',
    makeCanvas: fakeCanvas });
  check('the field builds a raster', !!f.canvas && !!f.canvas.data, 'no image data');
  check('the field names what its brightest end is worth', f.vmax > 0, String(f.vmax));

  const px = f.canvas.data.data;
  const at = (x, y) => {
    const o = (y * cols + x) * 4;
    return [px[o], px[o + 1], px[o + 2], px[o + 3]];
  };
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const floor = H.rampLut('viridis');
  const floorRgb = [floor[0], floor[1], floor[2]];

  check('every pixel is opaque - the plot is a surface, not a stencil',
    [...Array(40)].every((_, k) => at(k * 6 % cols, (k * 5) % rows)[3] === 255));

  /* Where nothing is, the ramp's floor - not black. This is the single change that made the
     picture read as one field instead of bricks on a page. */
  const empty = at(4, 4);
  check('an empty cell is the ramp floor', empty.slice(0, 3).join(',') === floorRgb.join(','), empty.join(','));

  /* The heavy level at 70,000 sits at (1 - (70000-66000)/18000) * (rows-1) = 155. */
  const rowOf = (p) => Math.round((1 - (p - 66_000) / 18_000) * (rows - 1));
  const heavy = at(5, rowOf(70_000));
  const light = at(5, rowOf(80_000));
  check('a heavy level is brighter than a light one', lum(heavy) > lum(light) + 10,
    `${lum(heavy).toFixed(0)} vs ${lum(light).toFixed(0)}`);
  check('a light level is still above the floor', lum(light) > lum(floorRgb) + 2,
    `${lum(light).toFixed(0)} vs floor ${lum(floorRgb).toFixed(0)}`);

  /* A level is a STREAK, not a brick: a few rows tall out of two hundred. */
  let tall = 0;
  for (let y = 0; y < rows; y++) if (lum(at(5, y)) > lum(floorRgb) + 6) tall++;
  check('levels draw as streaks, not as blocks', tall > 0 && tall < rows * 0.25,
    `${tall} of ${rows} rows lit in one column`);

  /* The ordinary five-minute cadence must NOT leave gaps - that was the masonry look - but a
     forty-minute hole in the archive must still show through. */
  check('the cadence does not print as gaps', f.gaps < cols * 0.25, `${f.gaps} of ${cols} columns empty`);
  check('a real outage does show through', f.gaps > 0, `${f.gaps} columns empty`);

  /* Intensity moves the top of the ramp and nothing else, and the colour bar keeps telling the
     truth about what the brightest end is worth. */
  const hot = H.buildField(snaps, { lo: 66_000, hi: 84_000, t0, t1, cols, rows, ramp: 'viridis',
    gain: 2.5, makeCanvas: fakeCanvas });
  check('turning intensity up lowers what the bright end stands for', hot.vmax < f.vmax * 0.6,
    `${hot.vmax.toFixed(0)} vs ${f.vmax.toFixed(0)}`);
  const hpx = hot.canvas.data.data;
  const hAt = (x, y) => {
    const o = (y * cols + x) * 4;
    return [hpx[o], hpx[o + 1], hpx[o + 2]];
  };
  check('turning intensity up lifts the quiet ladder', lum(hAt(5, rowOf(80_000))) > lum(light),
    `${lum(hAt(5, rowOf(80_000))).toFixed(0)} vs ${lum(light).toFixed(0)}`);

  /* A wobbling bucket step must not print as a bright seam - the step is a property of the coin,
     not of the minute. */
  const wobble = snaps.map((s, i) => (i === 10 ? { ...s, bucketSize: 1000 } : s));
  const w = H.buildField(wobble, { lo: 66_000, hi: 84_000, t0, t1, cols, rows, ramp: 'viridis',
    makeCanvas: fakeCanvas });
  const wpx = w.canvas.data.data;
  const colLit = (buf, x) => {
    let c = 0;
    for (let y = 0; y < rows; y++) {
      const o = (y * cols + x) * 4;
      if (0.2126 * buf[o] + 0.7152 * buf[o + 1] + 0.0722 * buf[o + 2] > lum(floorRgb) + 6) c++;
    }
    return c;
  };
  const xOfSnap = (i) => Math.min(cols - 1, Math.round(((snaps[i].t - t0) / (t1 - t0)) * cols) + 1);
  check('one snapshot binning coarser does not print as a seam',
    Math.abs(colLit(wpx, xOfSnap(10)) - colLit(wpx, xOfSnap(12))) <= 2,
    `${colLit(wpx, xOfSnap(10))} vs ${colLit(wpx, xOfSnap(12))} rows lit`);

  check('an empty archive builds nothing rather than throwing',
    H.buildField([], { lo: 1, hi: 2, t0: 1, t1: 2, cols: 8, rows: 8, makeCanvas: fakeCanvas }).canvas === null);
  check('a degenerate band builds nothing rather than throwing',
    H.buildField(snaps, { lo: 5, hi: 5, t0, t1, cols: 8, rows: 8, makeCanvas: fakeCanvas }).canvas === null);
}

/* ------------------------------------------------------------------ hits */

{
  /* A cascade: eight liquidations inside one minute at one price, plus two ordinary ones
     elsewhere and one on the opposite side of the book at the same spot. */
  const base = Date.UTC(2026, 7, 22, 12, 0, 0);
  const hits = [];
  for (let i = 0; i < 8; i++) {
    hits.push({ ts: base + i * 4_000, price: 76_300 + i, usd: (i === 3 ? 4e6 : 2e5), side: 'long',
      address: i === 3 ? '0xbig' : `0x${i}` });
  }
  hits.push({ ts: base + 6 * 3_600_000, price: 79_000, usd: 5e5, side: 'short', address: '0xfar' });
  hits.push({ ts: base + 12 * 3_600_000, price: 71_000, usd: 3e5, side: 'long', address: '0xlow' });
  /* Same pixel as the cascade, other side of the book. */
  hits.push({ ts: base + 8_000, price: 76_302, usd: 9e5, side: 'short', address: '0xopp' });

  const t0 = base - 3_600_000;
  const t1 = base + 24 * 3_600_000;
  const lo = 70_000;
  const hi = 82_000;
  const W = 1200;
  const PH = 800;
  const toXY = (h) => {
    if (h.ts < t0 || h.ts > t1 || h.price < lo || h.price > hi) return null;
    return [((h.ts - t0) / (t1 - t0)) * W, (1 - (h.price - lo) / (hi - lo)) * PH];
  };
  const marks = H.clusterHits(hits, toXY);
  check('a cascade is one mark, not a pile of discs', marks.length === 4,
    `${marks.length} marks from ${hits.length} hits`);
  const casc = marks.find((m) => m.n === 8);
  check('the merged mark carries the whole cascade', !!casc && Math.abs(casc.usd - 5.4e6) < 1,
    casc ? String(casc.usd) : 'not found');
  check('the merged mark keeps its largest hit', !!casc && casc.top.address === '0xbig',
    casc ? casc.top.address : 'not found');
  /* The two sides at one spot must NOT merge: that is two markets meeting, not one event, and
     averaging their colours would say something that did not happen. */
  const opp = marks.find((m) => m.side === 'short' && m.n === 1 && m.usd === 9e5);
  check('the two sides never merge into one mark', !!opp);
  check('the loudest mark is drawn and hit-tested last',
    marks[marks.length - 1] === casc, marks.map((m) => Math.round(m.usd)).join(' '));
  check('a hit off the plot is left out',
    H.clusterHits([{ ts: t0 - 1, price: 76_000, usd: 1e6, side: 'long' }], toXY).length === 0);
  check('no hits, no marks', H.clusterHits([], toXY).length === 0);
  /* Zoom changes what "the same spot" means, which is the whole reason this merges by pixel
     rather than by price or by minute. */
  const wide = H.clusterHits(hits, (h) => {
    const xy = toXY(h);
    return xy ? [xy[0] * 60, xy[1]] : null;
  });
  check('zooming in separates what was one mark', wide.length > marks.length,
    `${wide.length} marks zoomed in vs ${marks.length} out`);
}

/* --------------------------------------------------------------- viewport */

{
  const t0 = Date.UTC(2026, 7, 11, 0, 0, 0);
  const t1 = Date.UTC(2026, 7, 23, 0, 0, 0);
  const full = t1 - t0;
  const DAY = 86_400_000;

  /* THE REPORTED BUG, as arithmetic. The right edge has to be able to go PAST the newest point,
     or the newest data is welded to the axis and there is nowhere to push price to. */
  const pushed = H.panWindow(t1 - DAY, t1, t0, t1, DAY * 0.8);
  check('the window can be pushed past the newest point', pushed.t1 > t1,
    `${Math.round((pushed.t1 - t1) / 3_600_000)}h past`);
  check('the overscroll is bounded at one screen',
    H.panWindow(t1 - DAY, t1, t0, t1, DAY * 50).t1 <= t1 + DAY + 1,
    new Date(H.panWindow(t1 - DAY, t1, t0, t1, DAY * 50).t1).toISOString());
  check('a pan keeps its span',
    Math.abs((pushed.t1 - pushed.t0) - DAY) < 1000, String(pushed.t1 - pushed.t0));

  /* But there is no data before the oldest point, so empty space on the LEFT would read as
     missing history rather than as room. */
  const back = H.panWindow(t0 + DAY, t0 + 2 * DAY, t0, t1, -DAY * 5);
  check('history has a floor', back.t0 >= t0 - 1, new Date(back.t0).toISOString());
  check('and the span survives hitting it', Math.abs((back.t1 - back.t0) - DAY) < 1000);

  /* Zoom keeps what is under the cursor under the cursor. */
  const before = { t0: t0, t1: t1 };
  const frac = 0.7;
  const at = before.t0 + full * frac;
  const z = H.zoomWindow(before.t0, before.t1, t0, t1, 0.5, frac);
  check('a zoom narrows the window', (z.t1 - z.t0) < full * 0.6, String(Math.round((z.t1 - z.t0) / DAY)));
  check('the anchor stays under the cursor',
    Math.abs((z.t0 + (z.t1 - z.t0) * frac) - at) < (z.t1 - z.t0) * 0.02,
    `${Math.round(Math.abs((z.t0 + (z.t1 - z.t0) * frac) - at) / 60000)} min drift`);
  check('a zoom cannot go below the minimum span',
    (H.zoomWindow(t1 - 60_000, t1, t0, t1, 0.001, 0.5).t1
      - H.zoomWindow(t1 - 60_000, t1, t0, t1, 0.001, 0.5).t0) >= H.MIN_SPAN_MS - 1);
  check('zooming all the way out is the whole record',
    H.isFullWindow(H.zoomWindow(t1 - DAY, t1, t0, t1, 999, 0.5), t0, t1),
    JSON.stringify(H.zoomWindow(t1 - DAY, t1, t0, t1, 999, 0.5)));

  check('the whole record reads as following', H.isFullWindow({ t0, t1 }, t0, t1));
  check('a sub-window does not', !H.isFullWindow({ t0: t0 + DAY, t1 }, t0, t1));
  check('null reads as following', H.isFullWindow(null, t0, t1));
}

/* --------------------------------------------------------------- candles */

{
  const step = 3_600_000;
  const rows = [];
  for (let i = 0; i < 200; i++) rows.push({ t: i * step, o: 1, h: 1, l: 1, c: 1 });
  check('the candle step is the median gap', H.candleStepMs(rows) === step, String(H.candleStepMs(rows)));
  /* One venue outage must not set the width of every bar - which a mean would let it do. */
  const holed = rows.slice(0, 100).concat([{ t: 100 * step + 40 * step, o: 1, h: 1, l: 1, c: 1 }],
    rows.slice(101).map((r) => ({ ...r, t: r.t + 40 * step })));
  check('one hole does not set the step', H.candleStepMs(holed) === step, String(H.candleStepMs(holed)));

  /* THE TELL THAT A PANE IS NOT A CHART: bars that do not widen when you zoom. */
  const wideView = H.candleWidth(rows, 200 * step, 1000);
  const closeView = H.candleWidth(rows, 20 * step, 1000);
  check('a candle widens as the window narrows', closeView > wideView * 5,
    `${closeView.toFixed(1)}px zoomed in vs ${wideView.toFixed(1)}px out`);
  check('a candle is never thinner than a pixel', H.candleWidth(rows, 1e12, 1000) >= 1);
  check('too few candles to measure still gives a width',
    H.candleWidth([{ t: 0 }], 1000, 500) >= 1, String(H.candleWidth([{ t: 0 }], 1000, 500)));
}

console.log(`\n${failed ? failed + ' FAILING' : 'all liquidation-heatmap checks pass'}`);
process.exitCode = failed ? 1 : 0;
