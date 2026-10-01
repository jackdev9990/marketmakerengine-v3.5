/* _chk21e: the three pane fixes from the owner's 21d notes, each asserted on a recorder canvas.
 *   1. FPBS figures: below the width floor the rows are COLOUR ONLY (no "1 0 1" zoomed out);
 *      at reading widths the FULL numbers come back.
 *   2. CVD line: every vertex lands on a device-pixel centre (the "blurry" fix).
 *   3. OI candles: directional bodies run the FULL slot - no comb gaps between candles.
 */
import { applyPalette } from '../web/lib/draw.js';
import { drawFpbs, drawOi, drawDBars } from '../web/lib/panes.js';
applyPalette({});
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'ok  ' : 'FAIL ') + msg); if (!cond) fail++; };

/* recorder canvas: enough of the 2d API for the pane painters, plus capture */
function recorder(dpr) {
  const r = {
    dpr, fills: [], texts: [], lines: [], dashes: null,
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
    textAlign: 'left', textBaseline: 'alphabetic', lineJoin: '', lineCap: '',
    fillRect: (x, y, w, h) => r.fills.push({ x, y, w, h, a: r.globalAlpha, fill: r.fillStyle }),
    strokeRect: () => {}, fillText: (t, x, y) => r.texts.push({ t: String(t), x, y }),
    beginPath: () => { r.cur = null; r.pts = []; },
    moveTo: (x, y) => { r.cur = [x, y]; r.pts = [r.cur]; },
    lineTo: (x, y) => { r.cur = [x, y]; r.pts.push(r.cur); },
    stroke: () => { if (r.pts && r.pts.length) r.lines.push({ pts: r.pts, w: r.lineWidth, style: r.strokeStyle }); },
    fill: () => {}, closePath: () => {}, save: () => {}, restore: () => {},
    rect: () => {}, clip: () => {}, arc: () => {},
    setLineDash: (d) => { r.dashes = d; },
    measureText: (t) => {
      const m = /(\d+(?:\.\d+)?)px/.exec(r.font);
      return { width: String(t).length * (m ? +m[1] : 10) * 0.58 };
    },
  };
  return r;
}
const mkBar = (ts, vol, delta) => ({ timeStart: ts, timeEnd: ts + 60000, open: 100, high: 101,
  low: 99, close: 100, cells: [], totalBid: (vol - delta) / 2, totalAsk: (vol + delta) / 2,
  delta, volume: vol, trades: 50, poc: 100, cvdClose: delta });

/* ---- 1. FPBS: the width floor --------------------------------------------------- */
{
  const bars = [];
  for (let i = 0; i < 60; i++) bars.push(mkBar(i * 60000, 80000 + (i % 7) * 40000, ((i % 5) - 2) * 30000));
  const rows = [{ type: 'Volume', on: true }, { type: 'Delta', on: true }];
  const run = (barW) => {
    const ctx = recorder(1.5);
    const pitch = barW * 1.28;
    const geom = { plotW: 1200, barW, dpr: 1.5, barX: (i) => 20 + i * pitch, paneHit: () => {} };
    drawFpbs(ctx, { y: 100, h: 44 }, bars, geom, { rowSpec: rows, colorGradeSteps: 20,
      colorGradeStopPct: 90, minTextWidth: 5, zone: 'UTC', session: 'Default UTC',
      textAlign: 'Center', showLabel: false });
    return ctx.texts.filter((t) => /\d/.test(t.t));
  };
  const out = run(8);
  const wide = run(60);
  ok(out.length === 0, `fpbs zoomed out (8px bars): ${out.length} figures on the strip, want 0 (colour only)`);
  ok(wide.length > 0, `fpbs wide (60px bars): ${wide.length} figures back`);
  ok(wide.some((t) => /[,.]/.test(t.t)), `fpbs wide: full figures like "${wide[0] && wide[0].t}"`);
}

/* ---- 2. CVD line: device-pixel vertices ------------------------------------------ */
{
  const bars = [];
  for (let i = 0; i < 90; i++) bars.push(mkBar(i * 60000, 60000, ((i % 5) - 2) * 20000));
  const dpr = 1.5;
  const ctx = recorder(dpr);
  const pitch = 9;
  const geom = { plotW: 1200, barW: 7, dpr, barX: (i) => 20 + i * pitch, paneHit: () => {} };
  drawDBars(ctx, { y: 0, h: 90 }, bars, geom, { mode: 'CVD', showCvdLine: true,
    cvdType: 'Full data', session: 'Default UTC', zone: 'UTC' }, null);
  const poly = ctx.lines.filter((l) => l.pts.length > 40);
  ok(poly.length === 1, `cvd polyline drawn (${ctx.lines.length} strokes, one long polyline wanted)`);
  if (poly.length) {
    /* a device-pixel centre: the fractional part of t*dpr sits on 0.5 (a hair of FP noise is
       fine - a 1e-9-device-pixel error cannot smear a stroke) */
    const centre = (t) => Math.abs((t * dpr) % 1 - 0.5) < 1e-6;
    ok(poly[0].pts.every(([x, y]) => centre(x) && centre(y)),
      'cvd vertices: every point on a device-pixel centre');
    ok(poly[0].w === Math.round(2 * dpr) / dpr, `cvd width stays whole device px (${poly[0].w})`);
  }
}

/* ---- 3. OI candles: full-slot bodies ---------------------------------------------- */
{
  /* one sampled mover, one carried stretch, at dpr 2 where the old inset was 1 css-ish px */
  const oiBars = [{ open: 100, high: 102, low: 98, close: 101 }];
  for (let i = 0; i < 30; i++) oiBars.push(null); // carried: flat at 101
  const bars = oiBars.map((_, i) => mkBar(i * 60000, 1, 0));
  const dpr = 2;
  const ctx = recorder(dpr);
  const pitch = 24;
  const barW = 22;
  const geom = { plotW: 1200, barW, dpr, barX: (i) => 30 + i * pitch, paneHit: () => {}, hoverIndex: -1 };
  drawOi(ctx, { y: 0, h: 120 }, bars, geom, { candles: true, lineType: 'Candles',
    session: 'Default UTC', fillSession: false }, oiBars, null);
  /* body rects: the first bar is the sampled directional candle, the rest carried.
     The recorder works in CSS px (the real canvas applies the dpr transform), so the full
     slot is barW itself - the old inset took half a CSS px off each side at dpr 2. */
  const bodies = ctx.fills.filter((f) => f.w > 5);
  const first = bodies[0];
  ok(first && Math.abs(first.w - barW) < 1e-6, `oi directional body ${first && first.w.toFixed(1)}px == full slot ${barW}px (no inset seam)`);
  const carried = bodies[1];
  ok(carried && Math.abs(carried.w - barW) < 1e-6, `oi carried body ${carried && carried.w.toFixed(1)}px == full slot too`);
  ok(first && first.a === 0.7, 'oi directional body at 70%');
  ok(carried && carried.a === 0.45, 'oi carried body lifted to 45%');
}

console.log(fail ? 'CHK21E FAIL' : 'CHK21E PASS');
process.exit(fail ? 1 : 0);
