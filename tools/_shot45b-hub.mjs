/* 21z.44 AUDIT part B: the hub page, in its own browser. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 860 }, deviceScaleFactor: 2 })).newPage();
await page.goto(process.argv[2] ?? 'https://liquiditycharts.xyz/', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
await page.waitForTimeout(2000);
await page.screenshot({ path: '_mrk/r21z44-hub.png', fullPage: false });
await browser.close();
console.log('hub shot done');
