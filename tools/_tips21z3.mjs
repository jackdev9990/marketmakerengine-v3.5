/* 21z.3 AUTOMARKER-TIP probe - the name plate must ride the dash's left tip when the chart pans.
 *
 * Owner's report: "the labels like dPOC detach from the left end of the dashlines like a glitch
 * when i scroll left". This variant hooks fillText BEFORE app.js boots and records the canvas x
 * of every level-name plate it paints, so the answer comes from the draw calls, not from eyeballs.
 *
 *   node tools/_tips21z3.mjs
 * Shots -> _mrk/21z3-tips/
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) return join(root, d, sub, 'chrome.exe');
  }
  throw new Error('no chromium');
}

const OUT = '_mrk/21z3-tips';
mkdirSync(OUT, { recursive: true });
const errors = [];

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.25 });
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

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
    try { if (m && this.__dash && Math.abs(m[1] - y) < 0.5 && window.__seg.length < 500) window.__seg.push([Math.round(m[0]), Math.round(x), Math.round(y), this.__dashp || '']); } catch {}
    return oLT.call(this, x, y);
  };
});

await page.goto('https://app.liquiditycharts.xyz/chart.html?static=25', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('canvas', { timeout: 30000 });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(9000);

/* 1. live-pinned baseline */
await page.screenshot({ path: `${OUT}/1-live.png` });
await page.evaluate(() => { window.__txt = []; window.__seg = []; });

/* 2. drag 200px LEFT - panning into the future; the dash's left tip slides away from the axis */
await page.mouse.move(900, 450);
await page.mouse.down();
await page.mouse.move(700, 450, { steps: 20 });
await page.mouse.up();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/2-future-pan.png` });
const dump = await page.evaluate(() => ({ txt: window.__txt, seg: window.__seg }));
const txt = dump.txt, seg = dump.seg;
const names = txt.filter((r) => /^(dPOC|dVAH|dVAL|dHigh|dLow|dOpen|pdHigh|pdLow|pdVAH|pdVAL|pdOpen|ndPOC)/.test(r[0]));
console.log('level-name fillText after future-pan (canvas device x) + their dashed runs:');
let attached = 0, judged = 0;
const seen = new Map();
for (const n of names) seen.set(n[0], n);   // keep only the LAST frame per name (settled state)
seen.delete('dOpen');                        // its row is shared with other-period lines that
                                             // legitimately start at 0 - not judgeable by y alone
for (const [name, n] of seen) {
  const runs = seg.filter((s) => Math.abs(s[2] - n[2]) < 6 && s[3] !== '3,3' && s[3] !== '3+3');
  const tips = runs.map((s) => s[0]).filter((x) => x >= 100);   // automarker dashes start mid-plot;
  if (!tips.length) continue;                                   // 0-starts are other furniture
  const tip = Math.min(...tips);                    // the dash's left end
  const gap = tip - n[1];                           // plate text sits PAD_X left of its box's right edge
  judged++;
  if (gap > 0 && gap < 70) attached++; else console.log('  DETACHED:', name, 'text@x', n[1], 'dash tip', tip);
  console.log('  ', name, 'text@x', n[1], ' y', n[2], ' dash tip', tip, ' gap', gap);
}
console.log(`attached ${attached}/${judged} plates to their dash's left end`);

/* 3. drag 700px RIGHT - back into history; the candle sinks past the frame, plates dock there */
await page.evaluate(() => { window.__txt = []; window.__seg = []; });
await page.mouse.move(500, 450);
await page.mouse.down();
await page.mouse.move(1300, 450, { steps: 28 });
await page.mouse.up();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/3-history-pan.png` });
const dump3 = await page.evaluate(() => ({ txt: window.__txt, seg: window.__seg }));
const names3 = dump3.txt.filter((r) => /^(dPOC|dVAH|dVAL|dHigh|dLow|dOpen|pdHigh|pdLow|pdVAH|pdVAL|pdOpen|ndPOC)/.test(r[0]));
console.log('level-name fillText after history-pan + their dashed runs:');
const seen3 = new Map();
for (const n of names3) seen3.set(n[0], n);
let attached3 = 0, judged3 = 0;
for (const [name, n] of seen3) {
  const runs = dump3.seg.filter((s) => Math.abs(s[2] - n[2]) < 6 && s[3] !== '3,3' && s[3] !== '3+3');
  const tips = runs.map((s) => s[0]).filter((x) => x >= 100);
  if (!tips.length) { console.log('  ', name, 'text@x', n[1], ' y', n[2], ' dash: (none)'); continue; }
  const tip = Math.min(...tips);
  const gap = tip - n[1];
  judged3++;
  if (gap > 0 && gap < 70) attached3++; else console.log('  DETACHED:', name, 'text@x', n[1], 'dash tip', tip);
  console.log('  ', name, 'text@x', n[1], ' y', n[2], ' dash tip', tip, ' gap', gap);
}
console.log(`history: attached ${attached3}/${judged3}`);
console.log(`page errors: ${errors.length}`);
for (const e of errors.slice(0, 6)) console.log('  ' + e);
console.log(judged > 0 && attached === judged ? 'PASS: every plate rides its dash left end' : 'FAIL: detached plates remain');

await browser.close();
