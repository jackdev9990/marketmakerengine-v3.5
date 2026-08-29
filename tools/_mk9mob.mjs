/* The settings window on a phone, and the search dropdown inside it. */
import { chromium, devices } from 'playwright-core';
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
const OUT = process.argv[2] ?? '_mk9/mob.png';
const QUERY = process.argv[3] ?? '';
const BASE = process.env.URL || 'http://localhost:8080';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
});
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
await page.evaluate(() => { location.hash = '#settings/mrk'; });
await page.waitForTimeout(1600);
if (QUERY) {
  const box = await page.$('.set-search');
  if (box) { await box.click(); await box.type(QUERY, { delay: 25 }); }
  await page.waitForTimeout(900);
}
await page.screenshot({ path: OUT });
console.log('ERRORS', errs.slice(0, 4).join(' | ') || 'none');
await browser.close();
