/* Open one of the liquidation views from the new-tab menu and shoot it. */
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
const OUT = process.argv[2] ?? '_mk9/liq.png';
const ROW = process.argv[3] ?? 'Liquidation map';
const WAIT = Number(process.argv[4] ?? 9000);
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
await page.mouse.click(162, 15);
await page.waitForTimeout(1200);
let clicked = false;
for (const f of page.frames()) {
  const got = await f.evaluate((label) => {
    const rows = [...document.querySelectorAll('.newtab-mrow')];
    const hit = rows.find((r) => r.textContent.trim().startsWith(label));
    if (hit) { hit.click(); return true; }
    return rows.length ? rows.map((r) => r.textContent.trim()) : null;
  }, ROW).catch(() => null);
  if (got === true) { clicked = true; break; }
  if (Array.isArray(got)) console.log('rows in frame:', JSON.stringify(got));
}
if (!clicked) console.log('ROW NOT CLICKED');

await page.waitForTimeout(WAIT);
await page.screenshot({ path: OUT });
console.log('ERRORS', errs.slice(0, 5).join(' | ') || 'none');
await browser.close();
