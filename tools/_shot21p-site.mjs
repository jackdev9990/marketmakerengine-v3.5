/* 21p: visual check of the new landing page. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto('https://liquiditycharts.xyz/', { waitUntil: 'networkidle', timeout: 60000 });
await page.screenshot({ path: new URL('../_mrk/r21p-site.png', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true });
console.log('site shot saved');
await browser.close();