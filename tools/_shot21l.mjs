/* 21i prod check: automarker plates nudged right, smooth peel on the way back in time. */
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
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
};
await shot('i1-markers-live');
/* zoom OUT first so a screen is many bars, then drag RIGHT ~2.5 screens: the newest candle
 * slides past the right frame and the dashes should peel (tips sliding right, lines shortening) */
await page.mouse.move(840, 430);
for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(50); }
await page.waitForTimeout(400);
for (let pass = 0; pass < 1; pass++) {
  await page.mouse.move(500, 430);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(500 + i * 55, 430, { steps: 2 }); await page.waitForTimeout(30); }
  await page.mouse.up();
  await page.waitForTimeout(250);
}
await page.waitForTimeout(900);
await shot('i3-markers-midpeel');
console.log('page errors:', errs.length, errs.slice(0, 2));
await browser.close();

