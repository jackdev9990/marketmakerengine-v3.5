import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'before';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1680, height: 950 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
await page.click('#symBtn');
await page.waitForTimeout(2500);
const win = await page.evaluate(() => { const w = document.querySelector('.ip-root')?.closest('.win'); if (!w) return null; const r = w.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 620) }; });
console.log('picker win:', JSON.stringify(win));
if (win) {
  await page.screenshot({ path: new URL(`../_mrk/r21z22-ip-${tag}.png`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), clip: win });
}
console.log('errors:', errs.length);
await browser.close();
