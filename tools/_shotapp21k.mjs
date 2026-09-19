/* 21k.3: capture a real chart screenshot from prod for the landing page. */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const page = await ctx.newPage();
await page.goto('https://app.liquiditycharts.xyz/', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(9000);   // let the chart paint + tape fill
await page.screenshot({ path: 'deploy/site/img/app.png' });
console.log('saved deploy/site/img/app.png');
await browser.close();
