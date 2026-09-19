/* 21k.7 probe: full-page shot of the landing rewrite (no screenshot figure, terse copy). */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto('https://liquiditycharts.xyz/?cb=' + Date.now(), { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
await page.waitForTimeout(2500);
await page.screenshot({ path: join('_mrk', 'r21k7-landing.png'), fullPage: true });
console.log('saved _mrk/r21k7-landing.png');
await browser.close();
