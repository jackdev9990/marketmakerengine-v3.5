/* Open the liquidation page and click one of its tabs. */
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
const OUT = process.argv[2] ?? '_mk9/liqtab.png';
const ROW = process.argv[3] ?? 'Liquidation map';
const TAB = process.argv[4] ?? '';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
await page.mouse.click(162, 15);
await page.waitForTimeout(1200);
for (const f of page.frames()) {
  const got = await f.evaluate((label) => {
    const rows = [...document.querySelectorAll('.newtab-mrow')];
    const hit = rows.find((r) => r.textContent.trim().startsWith(label));
    if (hit) { hit.click(); return true; }
    return null;
  }, ROW).catch(() => null);
  if (got === true) break;
}
await page.waitForTimeout(10000);
if (TAB) {
  for (const f of page.frames()) {
    const got = await f.evaluate((t) => {
      const btns = [...document.querySelectorAll('button, .lp-tab, .lm-tab')];
      const hit = btns.find((b) => b.textContent.trim() === t);
      if (hit) { hit.click(); return true; }
      return null;
    }, TAB).catch(() => null);
    if (got === true) break;
  }
  await page.waitForTimeout(6000);
}
await page.screenshot({ path: OUT });
console.log('ERRORS', errs.slice(0, 5).join(' | ') || 'none');
await browser.close();
