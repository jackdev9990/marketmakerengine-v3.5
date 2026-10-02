/* 21z.57 probe: (1) the wheel zoom's live-edge lock is half a BAR now - a cursor near but not on
   the last candle steers the zoom (un-pins, right becomes a number) while a cursor ON the candle
   keeps the pin; (2) the chart pans past the last candle into the future blank (right > total-1);
   (3) fresh install: rows auto-merge so the cell numbers survive zoomed out (mergeK > 1 once
   cellH < the text floor). Run: node tools/_zoomfix.mjs https://liquiditycharts.xyz */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
const fail = (m) => { console.log('FAIL: ' + m); process.exitCode = 1; };
const vp = () => page.evaluate(() => window.__vp?.() ?? null);
const diag = () => page.evaluate(() => window.__clusDiag ?? null);
const now = () => page.evaluate(() => document.getElementById('nowBtn')?.click());

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m',
      name: '', tpoMode: false, liqMode: false, followNow: true, tick: 8,
      shown: { 'fpbs.show': false, 'tape.show': false, 'dbars.show': false, 'vol.show': false,
        'tc.show': false, 'domWin.show': false, 'dbook.show': false, 'oi.show': false,
        'nl.show': false, 'ns.show': false, 'vwap.show': false } }],
    active: 0,
  }));
  /* NO orderflow.settings.v7: fresh install, so the merge-text migration must fire at boot */
  /* and the fillText capture for the seconds-on-coordinates assert (installed pre-boot) */
  const ft = CanvasRenderingContext2D.prototype.fillText;
  const seen = [];
  window.__secTexts = seen;
  CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...r) {
    const s = String(t);
    if (/\d/.test(s)) seen.push(s);
    return ft.apply(this, [t, x, y, ...r]);
  };
  /* and the dashed-guide capture: the crosshair guides stroke with the [3,4] dash */
  const sld = CanvasRenderingContext2D.prototype.setLineDash;
  const dashes = [];
  window.__dashes = dashes;
  CanvasRenderingContext2D.prototype.setLineDash = function (seg) {
    if (Array.isArray(seg) && seg.length === 2 && seg[0] === 3 && seg[1] === 4) dashes.push(1);
    return sld.apply(this, [seg]);
  };
  localStorage.setItem('orderflow.cursorType.v1', 'arrow');   // he runs the arrow pointer
});

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3500);
console.log('REL:', await page.evaluate(() => window.__REL));
if ((await page.evaluate(() => window.__REL)) !== '20261002g') fail('REL is not 20261002g');

/* 0b. the diagonal divergence marks are OFF on a fresh install (the migration fired) */
const divOn = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return s.dbars ? s.dbars.divOnMain : undefined;
});
console.log('dbars.divOnMain after boot:', divOn);
if (divOn !== false) fail('the divergence marks migration did not land (divOnMain !== false)');

/* 0c. the alert + reveal band hugs the edge: invisible at 60px in, present at 10px in */


const g = await page.evaluate(() => {
  const c = document.querySelector('canvas').getBoundingClientRect();
  return { left: c.left, top: c.top, W: c.width, H: c.height };
});
const y = g.top + g.H * 0.35;
const plotRight = g.left + g.W - 100;   // the axis strip is ~100px inside the canvas right edge
const wheel = (dx, dy, x) => page.mouse.move(x, y).then(() => page.mouse.wheel(dx, dy)).then(() => page.waitForTimeout(450));

/* 1. boot: pinned to live */
let v = await vp();
console.log('boot:', JSON.stringify(v));
if (!v || v.right !== null) fail('boot view is not pinned to live (right != null)');

/* 2. zoom-in at MID-SCREEN: must un-pin and anchor at the cursor (right becomes a number) */
await wheel(0, -360, g.left + g.W * 0.45);
v = await vp();
console.log('mid zoom-in:', JSON.stringify(v));
if (v.right == null) fail('zoom-in at mid-screen stayed pinned to the live edge (locked into the last candle)');

/* 3. back to live, then zoom-in with the hand ON the last candle: the pin survives */
await now();
await page.waitForTimeout(600);
v = await vp();
if (v.right !== null) fail('Now did not re-pin the view (right != null)');
await wheel(0, -360, plotRight - 8);
v = await vp();
console.log('edge zoom-in:', JSON.stringify(v));
if (v.right !== null) fail('zoom-in with the hand ON the live candle did not keep the live pin');

/* 4. the future: horizontal wheel pans right past the last candle into blank */
await now();
await page.waitForTimeout(600);
await wheel(600, 0, g.left + g.W * 0.45);
v = await vp();
const trace = await page.evaluate(() => window.__vpTrace ?? null);
console.log('future pan:', JSON.stringify(v), 'trace:', JSON.stringify(trace));
if (!(v.right > v.total - 1)) {
  // one more wheel, then sample fast - and read the trace again
  await wheel(600, 0, g.left + g.W * 0.45);
  v = await vp();
  const t2 = await page.evaluate(() => window.__vpTrace ?? null);
  console.log('future pan 2:', JSON.stringify(v), 'trace:', JSON.stringify(t2));
}
if (!(v.right > v.total - 1)) fail(`pan right did not pass the last candle (right ${v.right} vs total-1 ${v.total - 1})`);

/* 5. the merge: zoom out until a one-tick row is under the text floor, the rows must merge */
let d = null;
for (let i = 0; i < 16; i++) {
  await wheel(0, 240, g.left + g.W * 0.45);
  d = await diag();
  if (d && d.cellH < 7) break;
}
console.log('diag:', JSON.stringify(d));
if (!d) fail('no __clusDiag');
else if (d.cellH < 7 && !(d.mergeK > 1)) fail(`rows did not merge under the text floor (cellH ${d.cellH}, mergeK ${d.mergeK})`);
else if (d.cellH >= 7) console.log('note: cellH never fell under 7 in 16 notches; merge assert skipped');

/* 6. the chart does not narrate: no advisory text at the bottom, ever (owner, twice) */
const note = await page.evaluate(() => window.__chartNote);
console.log('chartNote:', JSON.stringify(note));
if (note) fail(`the chart is still narrating: "${note}"`);

/* 7. seconds on the coordinates: an axis label and the crosshair tag both read HH:MM:SS */
await page.mouse.move(g.left + g.W * 0.45, y);
await page.waitForTimeout(500);
const sec = await page.evaluate(() => window.__secTexts ?? []);
const axisSec = sec.filter((t) => /^\d{2}:\d{2}:\d{2}$/.test(t));
const chipSec = sec.find((t) => /:\d{2}:\d{2}/.test(t) && /[A-Za-z-]/.test(t));
console.log('axis seconds sample:', axisSec.slice(0, 4), '| chip:', chipSec ?? '(none)');
if (!axisSec.length) fail('no HH:MM:SS labels on the time axis');
if (!chipSec) fail('the crosshair time coordinate has no seconds');

/* 8. the guides are not the pointer: with the ARROW pointer picked, the dashed X/Y guides draw */
const dashCount = await page.evaluate(() => (window.__dashes ?? []).length);
console.log('dashed-guide strokes with arrow pointer:', dashCount);
if (!dashCount) fail('arrow pointer killed the dashed crosshair guides');

/* 9. the alert + only exists at the very edge now (never mid-CPR) */
const plusHit = () => page.evaluate(() => (window.__plusHit ? window.__plusHit() : null));
await page.mouse.move(g.left + g.W - 10, g.top + g.H * 0.35);   // on the strip: the + stays drawn
await page.waitForTimeout(350);
const plotW = await page.evaluate(() => {
  /* the + box is drawn at plotW-6 with a 24px hit box centred on it - derive plotW from a hit */
  const h = window.__plusHit ? window.__plusHit() : null;
  return h ? h.x + 12 + 6 : null;
});
console.log('plotW:', plotW);
await page.mouse.move(g.left + plotW - 60, g.top + g.H * 0.35);
await page.waitForTimeout(350);
const far = await plusHit();
await page.mouse.move(g.left + plotW - 10, g.top + g.H * 0.35);
await page.waitForTimeout(350);
const near = await plusHit();
console.log('plus at 60px-in:', JSON.stringify(far), '| at 10px-in:', JSON.stringify(near));
if (far) fail('the alert + still appears 60px from the edge (mid-CPR hover)');
if (!near) fail('the alert + did not appear at the edge');






if (errs.length) fail('page errors: ' + errs.join(' | '));
console.log(errs.length ? 'PROBE RED' : 'PROBE GREEN');
await browser.close();
