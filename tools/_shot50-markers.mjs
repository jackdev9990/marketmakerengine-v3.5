/* 21z.50 probe, re-anchored by 21z.57: what happens to the auto-marker dashes when the chart
 * pans back INTO HISTORY. The 21z.50 contract (dashes hold still at their column) is gone - a
 * line pinned to the SCREEN while the candles slide under it floats mid-chart over tape the
 * level says nothing about ("dashed lines sit in the wrong place, floating mid-chart, at a
 * wrong price"). The 21z.57 contract is the FOLD: once the last candle has sunk past the
 * frame, the dash is GONE and the name/price plates dock at the frame together.
 * Metric: canvas draw-call hooks (fillText for plates, setLineDash/moveTo/lineTo for dashed
 * runs) - the answer comes from the draw calls, not from eyeballs.
 *   node tools/_shot50-markers.mjs [baseURL]
 * Shots -> _mrk/live-before.png, _mrk/live-after.png
 */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

await page.addInitScript(() => {
  window.__txt = [];
  window.__seg = [];
  const NAMES = /^(dPOC|dVAH|dVAL|dHigh|dLow|pdHigh|pdLow|pdVAH|pdVAL|ndPOC)/;
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...r) {
    try { const s = String(t); if (NAMES.test(s) && window.__txt.length < 300) window.__txt.push([s.slice(0, 12), Math.round(x), Math.round(y)]); } catch {}
    return orig.call(this, t, x, y, ...r);
  };
  const oSLD = CanvasRenderingContext2D.prototype.setLineDash;
  CanvasRenderingContext2D.prototype.setLineDash = function (p) { this.__dash = !!(p && p.length); this.__dashp = (p && p.length) ? p.join('+') : ''; return oSLD.call(this, p); };
  const oMT = CanvasRenderingContext2D.prototype.moveTo;
  CanvasRenderingContext2D.prototype.moveTo = function (x, y) { this.__m = [x, y]; return oMT.call(this, x, y); };
  const oLT = CanvasRenderingContext2D.prototype.lineTo;
  CanvasRenderingContext2D.prototype.lineTo = function (x, y) {
    const m = this.__m;
    try { if (m && this.__dash && Math.abs(m[1] - y) < 0.5 && window.__seg.length < 600) window.__seg.push([Math.round(m[0]), Math.round(x), Math.round(y), this.__dashp || '']); } catch {}
    return oLT.call(this, x, y);
  };
});

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 })
  .catch(() => console.log('note   boot timeout (static server has no /api - tolerated)'));
await page.waitForTimeout(4000);
console.log('REL:', await page.evaluate(() => window.__REL));

/* zoom OUT until the period levels (dHi/dPOC/...) and their plates are in view.
   Nav buttons carry no id - class .navbtn, tooltip in the title attribute. */
const navBtn = async (re) => {
  const byTitle = page.locator(`button.navbtn[title*="${re}"]`);
  if (await byTitle.count()) return byTitle.first();
  return page.locator('button.navbtn').first();
};
const zo = await navBtn('Zoom out');
await page.evaluate(() => { const b = document.getElementById('boot'); if (b) b.remove(); });  /* local static boot: the overlay never lifts on its own */
for (let i = 0; i < 9; i++) { await zo.click({ timeout: 5000 }); await page.waitForTimeout(250); }
await page.waitForTimeout(1500);

const cv = await page.locator('#chart').boundingBox();
const shot = async (name) => {
  await page.mouse.move(cv.x + 8, cv.y + 8);   /* park the crosshair away from the plot */
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${P}${name}.png`, clip: { x: cv.x, y: cv.y, width: cv.width, height: cv.height } });
};
const NAMES = /^(dPOC|dVAH|dVAL|dHigh|dLow|pdHigh|pdLow|pdVAH|pdVAL|ndPOC)/;
await shot('live-before');
await page.evaluate(() => { window.__txt = []; window.__seg = []; });
await page.waitForTimeout(350);   /* sample a FRESH frame - the buffers used to fill with older ones */
const before = await page.evaluate(() => ({ txt: window.__txt.slice(), seg: window.__seg.slice() }));
const namesBefore = new Map(before.txt.filter((r) => NAMES.test(r[0])).map((r) => [r[0], r]));
console.log('BEFORE pan: marker dashes at plate rows:');
let midChart = 0;
for (const [name, n] of namesBefore) {
  const runs = before.seg.filter((s) => Math.abs(s[2] - n[2]) < 6 && s[3] !== '3+3' && s[1] - s[0] >= 100 && s[0] >= 100);
  if (runs.length) { midChart++; console.log('  ', name, 'text@x', n[1], 'y', n[2], 'dash run', runs[0][0], '->', runs[0][1]); }
}
console.log(`  ${midChart}/${namesBefore.size} plates have a mid-chart dash at live`);

/* scroll BACK in time with the nav button - deterministic, no drag heuristics.
   GUARD: the app self-heals a stale stamp with a location.reload (relBeat), and parallel
   deploys bump the stamp constantly - a reload mid-pan wipes the pan and the sample reads
   a freshly rebooted LIVE chart (plates back at the column). Tag a generation before the
   pan; if it is gone afterwards, the page reloaded and we pan again. */
const gen0 = await page.evaluate(() => { window.__probeGen = (window.__probeGen ?? 0) + 1; return window.__probeGen; });
let after = null;
for (let attempt = 1; attempt <= 3 && !after; attempt++) {
  await page.evaluate(() => { window.__txt = []; window.__seg = []; });
  const sLeft = await navBtn('Scroll back');
  for (let i = 0; i < 8; i++) { await sLeft.click({ timeout: 5000 }); await page.waitForTimeout(200); }
  await page.waitForTimeout(1200);
  await shot(attempt === 1 ? 'live-after' : `live-after-${attempt}`);
  await page.waitForTimeout(2500);   /* let any auto-fit settle fully before sampling */
  await page.evaluate(() => { window.__txt = []; window.__seg = []; });
  await page.waitForTimeout(350);   /* sample a FRESH frame, as above */
  const a = await page.evaluate(() => ({
    txt: window.__txt.slice(), seg: window.__seg.slice(), w: document.querySelector('canvas').width,
    nCanvas: document.querySelectorAll('canvas').length, gen: window.__probeGen,
  }));
  if (a.gen === gen0) after = a;
  else console.log(`note   page reloaded mid-pan (deploy stamp bump) - attempt ${attempt}, panning again`);
}
/* diagnostics: what did the hooks really catch in the settled frame? */
console.log('seg entries:', after.seg.length, ' txt entries:', after.txt.length, ' canvases:', after.nCanvas);
const uniq = new Map();
for (const s of after.seg) { const k = `${s[0]}->${s[1]} @y${s[2]} [${s[3]}]`; uniq.set(k, (uniq.get(k) ?? 0) + 1); }
console.log('unique runs:', [...uniq.entries()].map(([k, n]) => `${k} x${n}`).join('  '));
const namesAfter = new Map(after.txt.filter((r) => NAMES.test(r[0])).map((r) => [r[0], r]));
const W = after.w;
const DOCK = W - 600;                 /* informational: the right sixth of the canvas */
console.log(`AFTER pan into history (canvas ${W}px):`);
for (const [name, n] of namesAfter) console.log('  ', name, 'text@x', n[1], 'y', n[2], n[1] >= DOCK ? '(docked zone)' : '(painted off-clip? see screenshot)');
/* THE JUDGMENT: a folded chart has NO long dashed run STARTING mid-plot. Grid/CPR furniture
   spans from the left wall (x0=0); marker dashes at live start at the column (~55%) - so any
   surviving hold-still float (column -> frame) shows up here as x0 >= 100, length >= 100.
   The dVAH fillText hook can fire for text painted outside the visible clip, so the LINE is
   the witness, not the text. CHK20X verifies the plate docking headlessly. */
const longMid = (buf) => buf.seg.filter((s) => s[1] - s[0] >= 100 && s[0] >= 100).length;
const gB = longMid(before), gA = longMid(after);
console.log(`long mid-plot dashed runs: live ${gB} -> history ${gA}`);
console.log(`pageerrors: ${errs.length ? errs : 'none'}`);
console.log(gA === 0 ? 'PASS: history folds the markers - no dashed run floats mid-chart' : 'FAIL: a dashed run still floats mid-chart');
await browser.close();
process.exit(gA === 0 ? 0 : 1);
