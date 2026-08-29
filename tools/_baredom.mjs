import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse())
    for (const sub of readdirSync(join(root, d))) {
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  return null;
}
const browser = await chromium.launch({ executablePath: findChromium() ?? undefined });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto(process.argv[2], { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
console.log(JSON.stringify(await page.evaluate(() => ({
  bare: document.body.classList.contains('bare-chart'),
  visibleButtons: [...document.querySelectorAll('button')]
    .filter((b) => b.offsetParent).map((b) => b.id || b.className).slice(0, 25),
  newtabOpen: !!document.querySelector('.newtab, .nt-root'),
})), null, 1));
await page.screenshot({ path: process.argv[3] });
await browser.close();
