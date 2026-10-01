/* Screenshot the Select-Instrument window: + -> Chart -> picker. Saves full-page shots so
   design passes are made against what is actually rendered, not what the CSS implies.
   node tools/_pickshot2.mjs https://app.liquiditycharts.xyz _pick2 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
const OUT = process.argv[3] ?? '_pick2';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: join(OUT, '0-app.png') });

/* open a new tab: the + control (try the common shapes) */
const plus = page.locator('[title*="new tab" i], [aria-label*="new tab" i], .newtab-btn, .tab-add').first();
if (await plus.count()) {
  await plus.click().catch(() => {});
  await page.waitForTimeout(900);
} else {
  const plusText = page.locator('button', { hasText: '+' }).first();
  await plusText.click().catch(() => {});
  await page.waitForTimeout(900);
}
await page.screenshot({ path: join(OUT, '1-newtab.png') });

/* choose Chart -> the picker auto-opens */
const chartBtn = page.locator('button.newtab-mrow', { hasText: 'Chart' }).first();
if (await chartBtn.count()) {
  await chartBtn.click().catch(() => {});
  await page.waitForTimeout(1200);
}
await page.waitForSelector('.ip-root', { timeout: 15_000 }).catch(() => errors.push('picker did not open'));
await page.screenshot({ path: join(OUT, '2-picker.png') });
await page.waitForTimeout(4000);
await page.screenshot({ path: join(OUT, '3-picker-loaded.png') });

/* news view, for the search-field comparison: + -> News */
const plus2 = page.locator('.newtab-btn, .tab-add').first();
if (await plus2.count()) { await plus2.click().catch(() => {}); await page.waitForTimeout(900); }
const newsBtn = page.locator('button.newtab-mrow', { hasText: 'News' }).first();
if (await newsBtn.count()) { await newsBtn.click().catch(() => {}); await page.waitForTimeout(3000); }
await page.screenshot({ path: join(OUT, '4-news.png') });

console.log('rows: ' + await page.locator('.ip-row').count());
console.log('pills: ' + await page.locator('.ip-pill').count());
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'zero errors');
await browser.close();
