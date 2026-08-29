/* The chart's optional COLUMNS on a phone: the docked tape, the DOM ladder, CPL and CPR.
   Each is a vertical strip beside the plot, and a 390-point plot has no room to give. */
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
for (const name of (process.argv.slice(2).length ? process.argv.slice(2) : ['Time & Sales', 'DOM', 'Composite Profile Right', 'Composite Profile Left'])) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 110)));
  await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(2200);
  await page.locator('.mobilebar [data-act="indicators"]').click();
  await page.waitForTimeout(900);
  const row = page.locator('.im-row', { hasText: name }).first();
  if (!(await row.count())) { console.log(name.padEnd(26), 'NOT IN THE MENU'); await ctx.close(); continue; }
  await row.click();
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape');
  await page.mouse.click(195, 24);
  await page.waitForTimeout(2200);
  const geo = await page.evaluate(() => {
    const r = (s) => { const n = document.querySelector(s); if (!n) return null; const st = getComputedStyle(n); if (st.display === 'none' || n.hidden) return 'hidden'; const bb = n.getBoundingClientRect(); return `${Math.round(bb.width)}x${Math.round(bb.height)}@${Math.round(bb.x)}`; };
    return { tape: r('#tape'), objects: r('#objects'), canvas: r('#chart'), over: document.documentElement.scrollWidth - innerWidth,
      scaled: window.visualViewport ? Math.round(innerWidth - window.visualViewport.width) : 0 };
  });
  console.log(name.padEnd(26), JSON.stringify(geo), errs.length ? 'ERR ' + errs[0] : '');
  await page.screenshot({ path: `_eye/col-${name.replace(/[^\w]+/g, '-').toLowerCase()}.png` });
  await ctx.close();
}
await b.close();
