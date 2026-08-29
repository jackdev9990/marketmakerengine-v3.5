import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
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
const SRC = resolve(process.argv[2]);
const OUT = process.argv[3];
const W = Number(process.argv[4] ?? 1420);
const H = Number(process.argv[5] ?? 1200);
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: Number(process.argv[7] ?? 2) });
await page.goto(pathToFileURL(SRC).href + (process.argv[6] ? '?f=' + process.argv[6] : ''));
await page.waitForTimeout(1200);
await page.screenshot({ path: OUT, fullPage: true });
await browser.close();
console.log('ok', OUT);
