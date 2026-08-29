/* The search flow end to end: focus (empty), type, Enter to the full results page. */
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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
await page.click('#settingsBtn');
await page.waitForTimeout(1200);

await page.click('.set-search');
await page.waitForTimeout(700);
await page.screenshot({ path: '_mk9/flow-empty.png' });

await page.type('.set-search', 'value area', { delay: 25 });
await page.waitForTimeout(800);
await page.screenshot({ path: '_mk9/flow-typed.png' });

/* Enter with the first row selected: it should LAND on that page. */
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
await page.screenshot({ path: '_mk9/flow-jumped.png' });
console.log('after jump, crumb =', await page.evaluate(() => {
  const c = document.querySelector('.set-crumb');
  return c ? c.textContent : 'none';
}));

/* And the full results page, reached by Enter with nothing highlighted. */
await page.click('.set-search');
await page.type('.set-search', 'opacity', { delay: 20 });
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
await page.screenshot({ path: '_mk9/flow-results.png' });
console.log('results crumb =', await page.evaluate(() => {
  const c = document.querySelector('.set-crumb');
  return c ? c.textContent : 'none';
}));
console.log('ERRORS', errs.slice(0, 5).join(' | ') || 'none');
await browser.close();
