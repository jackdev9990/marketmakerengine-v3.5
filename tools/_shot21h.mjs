/* 21e prod check: boot with zero page errors, and the touch HOLD deploys the dashed crosshair
 * (via CDP touch events - Playwright's touchscreen can only tap). __crossState is the 20n hook. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
const cdp = await context.newCDPSession(page);
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
console.log('page errors:', errors.length, errors.slice(0, 3));

const cv = await page.locator('canvas').first().boundingBox();
const tx = cv.x + cv.width * 0.5;
const ty = cv.y + cv.height * 0.45;
const cross = () => page.evaluate(() => globalThis.__crossState ? globalThis.__crossState() : null);

/* plain tap: down, lift quickly - the cross must NOT park */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] });
await page.waitForTimeout(60);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(200);
console.log('after plain tap (lifted):', await cross(), '(want false - nothing parks)');

/* hold: down and WAIT past the 380ms timer - the cross deploys */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] });
await page.waitForTimeout(650);
const held = await cross();
/* drag while held: the cross follows, and stays deployed */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx - 80, y: ty + 40 }] });
await page.waitForTimeout(150);
const carried = await cross();
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(200);
console.log('after 650ms hold:', held, '(want true)');
console.log('carried while moving held:', carried, '(want true)');
console.log('after lift:', await cross(), '(want false - no parking)');

/* a moving finger never deploys it: down then immediately travel */
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] });
for (let i = 0; i < 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx - i * 30, y: ty }] });
  await page.waitForTimeout(60);
}
await page.waitForTimeout(500);
const movedHold = await cross();
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
console.log('pan never deploys the cross:', movedHold, '(want false)');
console.log('errors at close:', errors.length);
await browser.close();
