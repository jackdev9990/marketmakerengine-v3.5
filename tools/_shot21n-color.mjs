/* 21n: color-run check - the page's own top furniture against the canvas black (seam gone?). */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const page = await context.newPage();
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
await page.screenshot({ path: join('_mrk', 'r21n-colorrun.png'), clip: { x: 0, y: 0, width: 900, height: 160 } });
const bg = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--bg').trim());
console.log('dom --bg:', bg);
await browser.close();
