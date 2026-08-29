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
const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, screen: { width: 360, height: 780 } });
const page = await ctx.newPage();
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2500);
console.log(await page.evaluate(() => {
  const vw = innerWidth;
  const inScroller = (n) => { for (let p = n.parentElement; p; p = p.parentElement) { const st = getComputedStyle(p); if (/(auto|scroll)/.test(st.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const out = [];
  for (const n of document.querySelectorAll('body *')) {
    const r = n.getBoundingClientRect();
    const st = getComputedStyle(n);
    if (st.display === 'none' || st.visibility === 'hidden' || !r.width || !r.height) continue;
    if (r.right > vw + 1 && !inScroller(n) && r.width < vw * 2) {
      out.push(`${n.tagName}${n.id ? '#' + n.id : ''}.${String(n.className).slice(0, 30)} right=${Math.round(r.right)} w=${Math.round(r.width)}`);
    }
  }
  return { vw, out };
}));
await b.close();
