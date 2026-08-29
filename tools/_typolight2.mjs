import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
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
mkdirSync('_typo/light', { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 700 }, deviceScaleFactor: 3 });
await page.addInitScript(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  s.appearance = { ...(s.appearance || {}), theme: 'TradingView Light' };
  localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
  localStorage.setItem('orderflow.chromeLight', '1');
});
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 }).catch(() => {});
await page.waitForTimeout(4000);
await page.evaluate(() => { document.documentElement.dataset.chromeLight = '1'; });
await page.waitForTimeout(300);
console.log('chromeLight =', await page.evaluate(() => document.documentElement.dataset.chromeLight),
  '| smoothing =', await page.evaluate(() => getComputedStyle(document.body).webkitFontSmoothing));
await page.click('#symBtn').catch(() => {});
await page.waitForTimeout(1200);
const box = await page.locator('.ip-root').boundingBox().catch(() => null);
if (box) await page.screenshot({ path: '_typo/light/picker.png', clip: { x: box.x - 12, y: box.y - 44, width: Math.min(680, box.width + 24), height: 280 } });
await page.screenshot({ path: '_typo/light/toolbar.png', clip: { x: 0, y: 0, width: 700, height: 90 } });
await browser.close();
