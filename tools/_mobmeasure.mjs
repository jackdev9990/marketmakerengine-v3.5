/* Measure the phone chrome: every control in the top bars, with its box. */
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
const W = Number(process.argv[2] || 390);
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: W, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
const rows = await page.evaluate(() => {
  const out = [];
  for (const sel of ['#mtabs', '#mtabs .mtab', '#mtabs .mtabs-add', 'header.bar', 'header.bar > *', '.stepper > *', '.stage']) {
    for (const n of document.querySelectorAll(sel)) {
      const r = n.getBoundingClientRect();
      const st = getComputedStyle(n);
      if (st.display === 'none') continue;
      out.push({ sel, el: n.id ? '#' + n.id : n.className || n.tagName,
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    }
  }
  out.push({ sel: 'DOC', el: 'scrollWidth', x: 0, y: 0, w: document.documentElement.scrollWidth, h: 0 });
  out.push({ sel: 'BAR', el: 'scrollWidth', x: 0, y: 0, w: document.querySelector('header.bar').scrollWidth, h: 0 });
  return out;
});
for (const r of rows) console.log(String(r.sel).padEnd(20), String(r.el).slice(0, 30).padEnd(32), `x${r.x} y${r.y} ${r.w}x${r.h}`);
await b.close();
