/* Settings dialog screenshots: open it (optionally at a group), optionally type a search, shoot. */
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
const OUT = process.argv[2] ?? '_mk9/set.png';
const QUERY = process.argv[3] ?? '';
const GROUP = process.argv[4] ?? '';        // e.g. mrk, mrkDay, va
const WIDE = process.argv[5] === 'wide';
const BASE = process.env.URL || 'http://localhost:8080';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: WIDE ? 1700 : 1500, height: 950 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
if (GROUP) {
  await page.evaluate((g) => { location.hash = `#settings/${g}`; }, GROUP);
} else {
  const gear = await page.$('#settingsBtn');
  if (gear) await gear.click();
}
await page.waitForTimeout(1600);
if (QUERY) {
  const box = await page.$('.set-search');
  if (!box) console.log('NO SEARCH BOX FOUND');
  else { await box.click(); await box.type(QUERY, { delay: 25 }); }
  await page.waitForTimeout(1000);
}
await page.screenshot({ path: OUT });
const win = await page.$('.win');
if (win) await win.screenshot({ path: OUT.replace(/\.png$/, '-win.png') });
console.log('ERRORS', errs.slice(0, 6).join(' | ') || 'none');
await browser.close();
