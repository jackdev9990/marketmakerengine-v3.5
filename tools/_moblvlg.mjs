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
const W = Number(process.argv[2] || 360);
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: W, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: W, height: 780 } });
const page = await ctx.newPage();
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2000);
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(500);
await page.locator('.msheet-row', { hasText: 'Liquidation map' }).click();
await page.waitForTimeout(4500);
console.log(await page.evaluate(() => {
  const lg = document.querySelector('[class*="lv-lg"]')?.parentElement;
  const out = { vw: innerWidth, band: null, kids: [] };
  if (lg) {
    const r = lg.getBoundingClientRect();
    out.band = `${lg.className} ${Math.round(r.x)}..${Math.round(r.right)} scrollW=${lg.scrollWidth} clientW=${lg.clientWidth}`;
    for (const c of lg.children) { const b2 = c.getBoundingClientRect(); out.kids.push(`${c.className}:"${(c.textContent||'').trim().slice(0,20)}" ${Math.round(b2.x)}..${Math.round(b2.right)}`); }
    const p = lg.parentElement;
    const pr = p.getBoundingClientRect();
    out.parent = `${p.className} ${Math.round(pr.x)}..${Math.round(pr.right)}`;
    out.siblings = [...p.children].map((c) => `${c.className.slice(0,24)}:${Math.round(c.getBoundingClientRect().width)}`);
  }
  return out;
}));
await page.screenshot({ path: '_eye/lvlegend.png', clip: { x: 0, y: 90, width: W, height: 120 } });
await b.close();
