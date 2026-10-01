/* 21b part 2: 2x close-ups + trade panel via the top bar button. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
mkdirSync('_mrk', { recursive: true });
const context = await browser.newContext({ viewport: { width: 1680, height: 950 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const shot = async (name, clip) => {
  await page.waitForTimeout(500);
  const cap = await cdp.send('Page.captureScreenshot', clip
    ? { format: 'png', clip: { ...clip, scale: 2 } }
    : { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
};

await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
await shot('10-topleft-2x', { x: 0, y: 0, width: 800, height: 190 });
await shot('11-topright-2x', { x: 1400, y: 0, width: 280, height: 64 });
await shot('12-raill-2x', { x: 0, y: 30, width: 56, height: 700 });
await shot('13-legend-2x', { x: 60, y: 60, width: 420, height: 130 });

/* the trade panel through the top bar door */
const clicked = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button, .ctl, [class*=btn]')].find((n) => n.textContent.trim() === 'Trade');
  if (b) { b.click(); return true; }
  return false;
});
console.log('trade door:', clicked);
await page.waitForTimeout(4000);
await shot('14-trade-panel');
await shot('15-trade-bottom-2x', { x: 0, y: 640, width: 1680, height: 310 });

console.log('R21B DONE');
await browser.close();
