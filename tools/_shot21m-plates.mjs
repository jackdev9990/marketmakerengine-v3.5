/* 21m: plates ON the dash tip - live view, left half of the plot where the left-end plates sit. */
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
const r = await page.evaluate(() => { const b = document.getElementById('chart').getBoundingClientRect(); return { left: b.left, top: b.top }; });
await page.screenshot({ path: join('_mrk', 'r21m-plates.png'), clip: { x: r.left, y: r.top + 30, width: 980, height: 620 } });
console.log('plate shot saved');
await browser.close();
