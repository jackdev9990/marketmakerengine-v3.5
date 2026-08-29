/* The indicator picker, with a query typed into it. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const BASE = process.env.URL || 'http://localhost:8080';
const OUT = process.argv[2] ?? '_mk9/pick.png';
const Q = process.argv[3] ?? '';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
await page.click("text=Indicators");
  await page.waitForTimeout(500);
await page.waitForTimeout(1200);
if (Q) { await page.click('.im-search'); await page.type('.im-search', Q, { delay: 25 }); await page.waitForTimeout(600); }
await page.screenshot({ path: OUT });
const win = await page.$('.win');
if (win) await win.screenshot({ path: OUT.replace(/\.png$/, '-win.png') });
console.log('ERRORS', errs.slice(0, 4).join(' | ') || 'none');
await browser.close();
