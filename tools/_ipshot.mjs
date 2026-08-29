/* Look at the instrument picker. Throwaway: `node tools/_ipshot.mjs <out.png> [query] [url]` */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'ip.png';
const query = process.argv[3] ?? 'usdt';
const URL = process.argv[4] ?? 'http://localhost:8098/';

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

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 })).newPage();
page.on('pageerror', (e) => console.log('  pageerror:', e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') console.log('  console:', m.text().slice(0, 200)); });

await page.goto(URL, { waitUntil: 'domcontentloaded' });
let fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(500);
}
await fr.waitForTimeout(3000);
await fr.click('#symBtn');
await fr.waitForSelector('.ip-root', { timeout: 15_000 });
await fr.fill('.im-search', query);
await fr.waitForTimeout(4000);
const stat = await fr.evaluate(() => ({
  rows: document.querySelectorAll('.ip-row').length,
  art: document.querySelectorAll('.ip-logo').length,
}));
const box = await fr.locator('.win').first().boundingBox();
await page.screenshot({ path: out, clip: box });
console.log(JSON.stringify(stat), '->', out);
await browser.close();
