/* Rasterize the REAL draw pipeline against REAL server data, without any browser.
 *
 * This is the eyes of the review loop: it fetches a window from the running server, lays it out
 * with the same maths the client uses, runs the same lib draw functions, and writes a PNG. What
 * this produces is what the chart's plot area actually looks like - toolbar chrome excluded.
 *
 *   node tools/render-real.mjs out.png [tfMinutes] [tick] [clusterMode] [textMode] [days]
 */
import { createCanvas } from 'canvas';
import { writeFileSync } from 'node:fs';
import {
  PALETTE, shadeBasis, drawClusters, drawClusterText, drawCandle, drawPoc, drawSideProfile,
  drawVwap, drawLevels,
} from '../web/lib/draw.js';
import { drawDBars, drawOi, drawNlNs, drawFpbs } from '../web/lib/panes.js';
import { niceTicks, timeTicks, formatTick, autoFitClusters } from '../web/lib/viewport.js';
import * as FB from '../web/lib/fallbacks.js';

const OUT = process.argv[2] ?? 'render.png';
const TF = Number(process.argv[3] ?? 15);
const TICK = Number(process.argv[4] ?? 10);
const CLUSTER = process.argv[5] ?? 'Delta Ladder Profile';
const TEXT = process.argv[6] ?? 'Bid-Ask';
const DAYS = Number(process.argv[7] ?? 3);

const W = 1600;
const H = 980;
const AXIS_W = 74;
const TIME_H = 20;

const iso = (d) => d.toISOString().slice(0, 10);
const to = iso(new Date());
const from = iso(new Date(Date.now() - DAYS * 86_400_000));

const r = await fetch(
  `http://localhost:8080/api/bars?symbol=BTCUSD&venue=bybit&tf=${TF}&tick=${TICK}&from=${from}&to=${to}`,
).then((x) => x.json());
if (r.error) {
  console.error('API error:', r.error);
  process.exit(1);
}
const allBars = r.bars;

const oiR = await fetch(
  `http://localhost:8080/api/oi?venue=bybit&market=inverse&symbol=BTCUSD&tf=${TF}&from=${from}&to=${to}`,
).then((x) => x.json()).catch(() => ({ bars: [] }));
const oiByTs = new Map((oiR.bars ?? []).map((o) => [o.ts, o]));

const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');
ctx.fillStyle = PALETTE.bg;
ctx.fillRect(0, 0, W, H);

/* layout, mirroring the client */
const panes = [];
let used = 0;
const add = (id, h) => { panes.push({ id, h }); used += h; };
add('dbars', 120);
add('oi', 110);
add('nlns', 90);
add('fpbs', 20 * 3 + 2);
const priceH = Math.max(140, H - TIME_H - used);
let py = priceH;
for (const p of panes) { p.y = py; py += p.h; }
const timeY = H - TIME_H;

const plotW = W - AXIS_W;
const profW = Math.round(0.14 * plotW);
const barsW = plotW - profW;

const count = process.env.COUNT ? Number(process.env.COUNT) : autoFitClusters(allBars, priceH, TICK);
const bars = allBars.slice(-count);
const oi = bars.map((b) => oiByTs.get(b.timeStart) || null);

let lo = Infinity;
let hi = -Infinity;
for (const b of bars) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }
const pad = (hi - lo) * 0.04 || TICK * 4;
lo -= pad; hi += pad;

/* The SAME cluster cap the app applies. Without it this preview fits the whole price range, gets
   quarter-pixel cells, and silently renders plain candles - so the one tool meant to show what the
   chart looks like was showing something the app never draws. A preview that diverges from the
   product is worse than no preview. */
// the app aims at the TEXT threshold when cluster text is on, so the preview must too
const NEED_PX = TEXT === 'None' ? 3 : 7;
const maxSpan = (TICK / NEED_PX) * priceH;
if (hi - lo > maxSpan) {
  const last = bars[bars.length - 1].close;
  lo = last - maxSpan / 2;
  hi = last + maxSpan / 2;
}

const bw = barsW / bars.length;
const gap = bw > 6 ? Math.min(6, bw * 0.16) : 0;
const cw = Math.max(1, bw - gap);
const yOf = (p) => priceH - ((p - lo) / (hi - lo)) * priceH;
const barX = (i) => i * bw + bw / 2;
const geomBase = { plotW, barsW, yOf, barX, barW: bw, tick: TICK, clipTop: 0, clipBottom: priceH };

/* grid + price axis */
ctx.font = `10px monospace`;
for (const p of niceTicks(lo, hi, Math.max(4, Math.round(priceH / 56)))) {
  const y = Math.round(yOf(p)) + 0.5;
  ctx.strokeStyle = PALETTE.grid;
  ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(plotW, y); ctx.stroke();
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(p.toLocaleString('en-US'), plotW + 7, y + 3);
}
const tt = timeTicks(bars, Math.max(4, Math.round(plotW / 110)));
ctx.strokeStyle = PALETTE.grid;
for (const t of tt) {
  const x = Math.round(t.index * bw) + 0.5;
  if (x > barsW) continue;
  ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, timeY); ctx.stroke();
}

/* volume profile gutter */
try {
  drawSideProfile(ctx, FB.volumeProfile(bars, { valueAreaPct: 0.68, tickSize: TICK }),
    { ...geomBase, gutterX: barsW, gutterW: profW },
    { widthPct: 14, mode: 'Bid-Ask Profile', showPoc: true, showVaRays: true });
} catch (e) { console.error('profile:', e.message); }

/* clusters */
const basisFor = shadeBasis(bars, 'Adaptive', 0);
const cellH = (TICK / (hi - lo)) * priceH;
const cc = {
  clusterMode: CLUSTER, textMode: TEXT, candleMode: 'Bordered Candle',
  showVa: true, outsideVaOpacity: 100, showPoc: true, pocBorder: true, pocBorderWidth: 1,
  pocBorderFullSpan: true, showImbalanceBoxes: true, tintSteps: 20, tintStop: 90,
};
const showClusters = cellH >= 2.5 && bw >= 5;
for (let k = 0; k < bars.length; k++) {
  const b = bars[k];
  const geom = { ...geomBase, x: k * bw + gap / 2, w: cw, cellH };
  if (!showClusters) {
    drawCandle(ctx, b, geom, { ...cc, candleMode: bw < 3 ? 'HL' : 'Color Candle' });
    continue;
  }
  let marks = null;
  try { marks = FB.stackedImbalances(b, { ratio: 2.5, minStack: 3 }); } catch { marks = null; }
  drawClusters(ctx, b, geom, cc, basisFor);
  drawCandle(ctx, b, geom, cc);
  drawPoc(ctx, b, geom, cc);
  drawClusterText(ctx, b, geom, cc, marks ?? { buy: new Set(), sell: new Set() });
}

/* overlays */
try {
  drawVwap(ctx, FB.vwap(bars, { tickSize: TICK }), bars, geomBase, { show: true, lineWidth: 2 });
} catch (e) { console.error('vwap:', e.message); }
try {
  drawLevels(ctx, FB.periodLevels(allBars, { valueAreaPct: 0.68 }), geomBase,
    { show: true, showLabels: true, showPrices: true });
} catch (e) { console.error('levels:', e.message); }

/* panes */
const pg = { plotW: barsW, barX, barW: bw };
drawDBars(ctx, panes[0], bars, pg,
  { mode: 'CVD', showCvdLine: true, cvdLineWidth: 2, fillSides: true, fillOpacity: 35, cvdType: 'Session' },
  bars.map((b) => b.cvdClose));
drawOi(ctx, panes[1], bars, pg, {
  source: process.env.OI_SOURCE ?? 'bybit inverse',
  candles: process.env.OI_MODE !== 'line',
  histogram: process.env.OI_MODE === 'histogram',
  fillSession: true, fillOpacity: 13, textType: 'None',
}, oi);
drawNlNs(ctx, panes[2], bars, pg, { fillOpacity: 40, showPricePushingSide: true }, oi);
drawFpbs(ctx, panes[3], bars, pg,
  { rows: ['Volume', 'Delta', 'CVD'], colorGradeSteps: 20, colorGradeStopPct: 90, showTitleBackground: true });

/* time axis */
ctx.strokeStyle = PALETTE.line;
ctx.beginPath(); ctx.moveTo(0, timeY + 0.5); ctx.lineTo(W, timeY + 0.5); ctx.stroke();
ctx.fillStyle = PALETTE.inkFaint;
ctx.font = `10px monospace`;
ctx.textAlign = 'center';
for (const t of tt) {
  const x = t.index * bw + bw / 2;
  if (x < 20 || x > barsW - 16) continue;
  ctx.fillText(formatTick(t.ts, t.step), x, timeY + 14);
}
ctx.textAlign = 'left';

writeFileSync(OUT, canvas.toBuffer('image/png'));
console.log(`rendered ${bars.length}/${allBars.length} bars (source $${r.source.tick}/${r.source.tfMinutes}m) -> ${OUT}`);
