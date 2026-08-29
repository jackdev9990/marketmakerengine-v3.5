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
const DIR = process.argv[2] ?? '_typo/before';
mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 4 });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 }).catch(() => {}); await page.waitForTimeout(6000);
await page.screenshot({ path: join(DIR, 'z-toolbar.png'), clip: { x: 0, y: 0, width: 700, height: 90 } });
await page.screenshot({ path: join(DIR, 'z-legend.png'), clip: { x: 50, y: 95, width: 760, height: 70 } });
await page.screenshot({ path: join(DIR, 'z-axis.png'), clip: { x: 1240, y: 60, width: 260, height: 420 } });
await page.screenshot({ path: join(DIR, 'z-status.png'), clip: { x: 0, y: 940, width: 900, height: 60 } });
await page.screenshot({ path: join(DIR, 'z-cells.png'), clip: { x: 300, y: 200, width: 420, height: 300 } });
await page.click('#symBtn');
await page.waitForTimeout(1500);
const box = await page.locator('.ip-root').boundingBox();
await page.screenshot({ path: join(DIR, 'z-picker.png'), clip: { x: box.x - 14, y: box.y - 44, width: Math.min(700, box.width + 28), height: 300 } });
await browser.close();
console.log('ok');
