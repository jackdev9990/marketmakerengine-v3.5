/* 21z.29: the chrome audit - top toolbar, left rail, bottom strip at 2x detail, plus the full
   pane for context. usage: node tools/_shot21z29-chrome.mjs [tag] [base] */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'before';
const BASE = process.argv[3] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 950 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
await page.screenshot({ path: join(P, `r21z29-full-${tag}.png`) });
await page.screenshot({ path: join(P, `r21z29-top-${tag}.png`), clip: { x: 0, y: 0, width: 1680, height: 56 } });
await page.screenshot({ path: join(P, `r21z29-left-${tag}.png`), clip: { x: 0, y: 56, width: 58, height: 760 } });
await page.screenshot({ path: join(P, `r21z29-bottom-${tag}.png`), clip: { x: 0, y: 820, width: 1680, height: 130 } });
console.log('shots done. page errors:', errs.length ? errs : 'none');
await browser.close();
