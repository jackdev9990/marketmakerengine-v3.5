/* SWEEP 21: menus + settings on the phone - hub, indicator settings, alerts, period, tick, app settings. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
const shot = async (name) => {
  await page.waitForTimeout(700);
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/sw2-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
};
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const tapSel = async (sel, text) => {
  const p = await page.evaluate(([sel, text]) => {
    let els = [...document.querySelectorAll(sel)];
    if (text) els = els.filter((e) => e.textContent.trim() === text || e.textContent.includes(text));
    els = els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4; });
    const r = els[0]?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, [sel, text ?? null]);
  if (!p) throw new Error('tapSel miss: ' + sel + ' ' + (text ?? ''));
  await tap(p.x, p.y);
};
const wake = async () => { await tap(195, 836); await page.waitForTimeout(900); };
const openHub = async () => {
  await wake();
  await tapSel('.dock > *', 'Menu');
  await page.waitForSelector('.ahub-body', { timeout: 8000 });
  await page.waitForTimeout(800);
};
const closeOverlays = async () => {
  for (let k = 0; k < 3; k++) {
    const any = await page.evaluate(() => {
      const x = document.querySelector('.ahub-x');
      const win = [...document.querySelectorAll('.win.sheet .win-close, .win .win-x')].find((w) => {
        const r = w.getBoundingClientRect(); return r.width > 4;
      });
      const back = document.querySelector('.ipp-back');
      if (x && document.querySelector('.ahub-body')) { x.click(); return true; }
      if (win) { win.click(); return true; }
      if (back) { back.click(); return true; }
      return false;
    });
    if (!any) break;
    await page.waitForTimeout(700);
  }
};

await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);

await openHub();
await shot('01-hub');

/* indicator settings */
try {
  await tapSel('.ahub-grid button', 'Indicators');
  await page.waitForTimeout(2000);
  await shot('02-indicators');
  await closeOverlays();
} catch (e) { console.log('ind:', String(e).slice(0, 90)); await closeOverlays(); }

/* price alert */
try {
  await openHub();
  await tapSel('.ahub-grid button', 'Price alert');
  await page.waitForTimeout(2000);
  await shot('03-alert');
  await closeOverlays();
} catch (e) { console.log('alert:', String(e).slice(0, 90)); await closeOverlays(); }

/* period sheet */
try {
  await wake();
  await tapSel('#tfBtn');
  await page.waitForTimeout(1600);
  await shot('04-period');
  await closeOverlays();
} catch (e) { console.log('period:', String(e).slice(0, 90)); await closeOverlays(); }

/* tick ladder */
try {
  await wake();
  await tapSel('#tickVal');
  await page.waitForTimeout(1600);
  await shot('05-tick');
  await closeOverlays();
} catch (e) { console.log('tick:', String(e).slice(0, 90)); await closeOverlays(); }

/* app settings via the more (…) tab button */
try {
  await wake();
  await tapSel('.mtabs-more');
  await page.waitForTimeout(1600);
  await shot('06-more');
  await closeOverlays();
} catch (e) { console.log('more:', String(e).slice(0, 90)); await closeOverlays(); }

/* symbol picker */
try {
  await wake();
  await tapSel('#symBtn');
  await page.waitForTimeout(2000);
  await shot('07-symbol');
  await closeOverlays();
} catch (e) { console.log('symbol:', String(e).slice(0, 90)); await closeOverlays(); }

console.log('errors:', errs.length, errs.slice(0, 3));
console.log('SWEEP2 DONE');
await browser.close();
