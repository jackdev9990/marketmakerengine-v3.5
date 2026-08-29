/* Capture the reference surfaces rather than inventing one. */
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
const OUT = process.argv[2];
const URL = process.argv[3];
const NAME = process.argv[4] || 'ref';
const WAIT = Number(process.argv[5] || 14000);
const b = await chromium.launch({
  executablePath: findChromium(),
  args: ['--disable-blink-features=AutomationControlled'],
});
const ctx = await b.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  locale: 'en-US',
});
await ctx.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => undefined }); });
const p = await ctx.newPage();
await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => console.log('nav', e.message));
await p.waitForTimeout(WAIT);
const SCROLL = Number(process.argv[6] || 0);
if (SCROLL) { await p.evaluate((y) => window.scrollTo(0, y), SCROLL); await p.waitForTimeout(2500); }
await p.screenshot({ path: join(OUT, `${NAME}.png`), fullPage: false });
console.log(NAME, '|', await p.title());
await b.close();
