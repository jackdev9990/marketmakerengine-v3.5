/* 21k.5 prod check: (1) automarker plates centred on their dash, (2) plates riding the peel,
 * (3) the future scroll is UNBOUNDED - the axis strip must keep changing well past where the
 * old 10-screen wall sat (10 * plotW px of drag), then a full shot of the deep-future blank. */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
const cdp = await context.newCDPSession(page);
mkdirSync('_mrk', { recursive: true });
const shot = async (name, clip) => {
  const cap = await cdp.send('Page.captureScreenshot', clip
    ? { format: 'png', clip: { ...clip, scale: 1 } }
    : { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  return Buffer.from(cap.data, 'base64');
};
const AXIS = { x: 160, y: 920, width: 1300, height: 28 };
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
await shot('m1-markers-live');
/* zoom OUT so a drag pass covers many bars */
await page.mouse.move(840, 430);
for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(50); }
await page.waitForTimeout(400);
/* UNBOUNDED FUTURE: 26 left-drag passes of ~900px each (~23,400px total; the old wall sat at
 * 10 * plotW ~= 15,600px). Compare the axis strip deep past the wall vs later - old code had
 * clamped both to the same view (identical bytes); unbounded keeps panning. */
const dragLeft = async () => {
  await page.mouse.move(1200, 430);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) { await page.mouse.move(1200 - i * 150, 430, { steps: 2 }); await page.waitForTimeout(20); }
  await page.mouse.up();
  await page.waitForTimeout(120);
};
for (let p = 1; p <= 18; p++) await dragLeft();
await page.waitForTimeout(500);
const pastWall = await shot('m2-axis-past-wall', AXIS);
for (let p = 19; p <= 26; p++) await dragLeft();
await page.waitForTimeout(500);
const deeper = await shot('m3-axis-deeper', AXIS);
await shot('m4-deep-future');
const stillMoving = !pastWall.equals(deeper);
console.log('past-wall vs deeper axis strip changed:', stillMoving ? 'YES - scroll is unbounded' : 'NO - still walled');
/* HISTORY: back to live, then drag right ~1.2 screens for the mid-peel state */
await page.getByText('Now', { exact: true }).first().click().catch(() => {});
await page.waitForTimeout(800);
await page.mouse.move(500, 430);
await page.mouse.down();
for (let i = 1; i <= 9; i++) { await page.mouse.move(500 + i * 70, 430, { steps: 2 }); await page.waitForTimeout(25); }
await page.mouse.up();
await page.waitForTimeout(600);
await shot('m5-midpeel');
console.log('page errors:', errs.length, errs.slice(0, 2));
await browser.close();
