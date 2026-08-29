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
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
await page.goto((process.argv[2] || 'http://localhost:8080') + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2000);
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(500);
await page.locator('.msheet-row', { hasText: 'Liquidation map' }).click();
await page.waitForTimeout(4000);
console.log(await page.evaluate(() => {
  const out = [];
  for (const n of document.querySelectorAll('.lv-toprow')) {
    const r = n.getBoundingClientRect();
    const st = getComputedStyle(n);
    out.push({ cls: n.className, box: `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.y)}`,
      scrollW: n.scrollWidth, overflow: st.overflow, wrap: st.flexWrap,
      kids: [...n.children].map((c) => `${c.className}:${Math.round(c.getBoundingClientRect().width)}`) });
  }
  return out;
}));
await b.close();
