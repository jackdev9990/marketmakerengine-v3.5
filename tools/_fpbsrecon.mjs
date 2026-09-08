/* RECON: why did the fpbs.show seed not take? Dump localStorage settings + pane list. */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true, tpoMode: false, liqMode: false, shown: { 'fpbs.show': true } }],
    active: 0,
  }));
  localStorage.setItem('orderflow.settings.v7', JSON.stringify({ fpbs: { show: true } }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
const cdp = await context.newCDPSession(page);
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const st = await page.evaluate(() => {
  const cs = [...document.querySelectorAll('canvas')].map((c) => ({ cls: c.className, id: c.id, top: Math.round(c.getBoundingClientRect().top), h: Math.round(c.getBoundingClientRect().height) }));
  return { cs, panes: globalThis.__panes ? globalThis.__panes().list.map((p) => p.id) : null };
});
console.log('RECON0:', JSON.stringify(st));
const fp = st.panes.includes('fpbs') ? (await page.evaluate(() => {
  const c = document.querySelector('canvas');
  return { offY: c.getBoundingClientRect().top, y: globalThis.__panes().list.find((p) => p.id === 'fpbs').y };
})) : null;
if (!fp) { console.log('no fpbs'); await browser.close(); process.exit(1); }
await tap(14, fp.offY + fp.y + 8);
await page.waitForTimeout(800);
const mid = await page.evaluate(() => ({
  dbgDown: globalThis.__dbgDown,
  wins: document.querySelectorAll('.win').length,
  fpbRoot: !!document.querySelector('.fpb-root'),
}));
console.log('RECON1-CDP:', JSON.stringify(mid));
/* synthetic pointer events straight at the canvas, both pointer types */
const syn = await page.evaluate(({ x, y }) => {
  const cv = document.getElementById('chart');
  const fire = (type, pt) => cv.dispatchEvent(new PointerEvent(type, {
    clientX: x, clientY: y, pointerId: 9, pointerType: pt, isPrimary: true, button: 0, buttons: 1, bubbles: true,
  }));
  fire('pointerdown', 'mouse');
  return new Promise((res) => setTimeout(() => res({
    wins: document.querySelectorAll('.win').length,
    fpbRoot: !!document.querySelector('.fpb-root'),
    heads: [...document.querySelectorAll('.win-head')].map((n) => n.textContent.trim().slice(0, 30)),
    elemAt: (document.elementFromPoint(x, y) || {}).id || (document.elementFromPoint(x, y) || {}).tagName,
  }), 600));
}, { x: 14, y: fp.offY + fp.y + 8 });
console.log('RECON2-SYNTH-MOUSE:', JSON.stringify(syn));
/* reload-free retry: close whatever opened, then synthetic TOUCH at the same point */
const syn2 = await page.evaluate(({ x, y }) => {
  document.querySelectorAll('.win [data-close], .win .win-x').forEach((n) => n.click());
  const cv = document.getElementById('chart');
  const wasOpen = !!document.querySelector('.fpb-root');
  const fire = (type, pt) => cv.dispatchEvent(new PointerEvent(type, {
    clientX: x, clientY: y, pointerId: 11, pointerType: pt, isPrimary: true, button: 0, buttons: 1, bubbles: true,
  }));
  fire('pointerdown', 'touch');
  fire('pointerup', 'touch');
  return new Promise((res) => setTimeout(() => res({
    wasOpen,
    wins: document.querySelectorAll('.win').length,
    fpbRoot: !!document.querySelector('.fpb-root'),
    dbgDown: globalThis.__dbgDown,
  }), 600));
}, { x: 14, y: fp.offY + fp.y + 8 });
console.log('RECON3-SYNTH-TOUCH:', JSON.stringify(syn2));
/* reload fresh, record raw pointer coords the canvas receives from a CDP tap, then page.tap */
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
await page.evaluate(() => {
  globalThis.__pt = [];
  document.getElementById('chart').addEventListener('pointerdown', (e) => globalThis.__pt.push({ x: Math.round(e.clientX), y: Math.round(e.clientY), pt: e.pointerType }), true);
});
const fp3 = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  return { offY: c.getBoundingClientRect().top, y: globalThis.__panes().list.find((p) => p.id === 'fpbs').y };
});
await page.evaluate(() => {
  globalThis.__openLog = [];
  globalThis.__iv = setInterval(() => { globalThis.__openLog.push(!!document.querySelector('.fpb-root')); if (globalThis.__openLog.length > 60) clearInterval(globalThis.__iv); }, 50);
});
await tap(14, fp3.offY + fp3.y + 8);
await page.waitForTimeout(3200);
const pt1 = await page.evaluate(() => ({ log: globalThis.__openLog.join(''), pts: globalThis.__pt, open: !!document.querySelector('.fpb-root') }));
console.log('RECON4-CDP-POLL:', JSON.stringify(pt1));
await page.tap(14, fp3.offY + fp3.y + 8).catch(() => {});
await page.waitForTimeout(600);
const pt2 = await page.evaluate(() => ({
  pts: globalThis.__pt,
  open: !!document.querySelector('.fpb-root'),
  hitAt: globalThis.__hit ? globalThis.__hit(14, globalThis.__panes().list.find((p) => p.id === 'fpbs').y + 8) : 'no hook',
  hits: globalThis.__dbgHits || null,
}));
console.log('RECON5-PAGETAP:', JSON.stringify(pt2));
/* what actually fits: measure the tier strings at each font size in the app's own canvas font */
const m = await page.evaluate(() => {
  const c = document.getElementById('chart');
  const ctx = c.getContext('2d');
  const out = [];
  for (const px of [10, 9, 8, 7, 6]) {
    ctx.font = `600 ${px}px ${getComputedStyle(document.body).fontFamily}`;
    out.push({ px, '200k': +ctx.measureText('200k').width.toFixed(1), '-26k': +ctx.measureText('-26k').width.toFixed(1), '1M': +ctx.measureText('1M').width.toFixed(1), '95k': +ctx.measureText('95k').width.toFixed(1) });
  }
  return out;
});
console.log('MEASURE:', JSON.stringify(m));
/* the row decision itself: turn the hook on, pinch out, read it */
await page.evaluate(() => { globalThis.__fpbsOn = true; });
for (let i = 0; i < 2; i++) { await tap(200, 200); await page.waitForTimeout(120); }
const cdp2 = await context.newCDPSession(page);
const pinch2 = async () => {
  await cdp2.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 300 }, { x: 280, y: 300 }] });
  for (let j = 1; j <= 6; j++) {
    const d = j * 22;
    await cdp2.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100 + d, y: 300 }, { x: 280 - d, y: 300 }] });
  }
  await cdp2.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
await pinch2();
await page.waitForTimeout(700);
const sweep = [];
for (let s = 0; s < 5; s++) {
  const d = await page.evaluate(() => (globalThis.__fpbsDbg || []).map((r) => ({ n: r.name, barW: r.barW, px: r.rowPx, st: r.showText, atf: r.anyTextFits, t6: r.t6 })));
  sweep.push(d);
  await pinch2();
  await page.waitForTimeout(700);
}
console.log('SWEEP:', JSON.stringify(sweep));
/* which revision is the page actually running? */
const rev = await page.evaluate(async () => {
  const src = await (await fetch('/lib/panes.js?v=20260907w', { cache: 'no-store' })).text();
  return {
    hasAir: src.includes('const air'),
    hasTiers: src.includes('fmtTiers'),
    hasAbs: src.includes('sig === 1'),
    hasHook: src.includes('__fpbsDbg'),
    len: src.length,
  };
});
console.log('REV:', JSON.stringify(rev));
/* measure with the app's exact font stack + weight */
const m2 = await page.evaluate(() => {
  const c = document.getElementById('chart');
  const ctx = c.getContext('2d');
  const out = [];
  for (const px of [8, 7, 6]) {
    ctx.font = `400 ${px}px "Plex Sans Tabular", "Plex Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    out.push({ px, '600k': +ctx.measureText('600k').width.toFixed(1), '200k': +ctx.measureText('200k').width.toFixed(1), '1M': +ctx.measureText('1M').width.toFixed(1), '1.3M': +ctx.measureText('1.3M').width.toFixed(1), '30k': +ctx.measureText('30k').width.toFixed(1) });
  }
  return out;
});
console.log('MEASURE2:', JSON.stringify(m2));
await browser.close();
