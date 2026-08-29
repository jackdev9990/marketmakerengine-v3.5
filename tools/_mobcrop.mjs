/* Crop the top N pixels of a PNG-ish screenshot by re-shooting at a smaller viewport is easier;
   instead just re-shoot and clip with playwright's clip option. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const [, , sel, out, clipY] = process.argv;
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
if (sel) { await page.locator(sel).first().click(); await page.waitForTimeout(900); }
await page.screenshot({ path: out, clip: { x: 0, y: 760, width: 390, height: 84 } });
await b.close();
