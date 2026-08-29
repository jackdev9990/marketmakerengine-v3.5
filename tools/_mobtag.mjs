/* What is actually painted near the top-right of the plot, and with what box. */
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
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const out = await page.evaluate(() => {
  const cv = document.getElementById('chart');
  const c = cv.getContext('2d');
  const log = [];
  const realMeasure = c.measureText.bind(c);
  c.measureText = (t) => {
    const m = realMeasure(String(t));
    if (/^(d|pd|w|pw|m|pm)(High|Low|Open|Close|VWAP|EQ|POC|VAH|VAL)$/.test(String(t))) {
      log.push({ kind: 'measure', t: String(t), font: c.font, w: +m.width.toFixed(1) });
    }
    return m;
  };
  const realFill = c.fillText.bind(c);
  c.fillText = (t, x, y, ...rest) => {
    if (/^(d|pd|w|pw|m|pm)(High|Low|Open|Close|VWAP|EQ|POC|VAH|VAL)$/.test(String(t))) log.push({ kind: 'draw', t: String(t), x: +x.toFixed(1), font: c.font });
    return realFill(t, x, y, ...rest);
  };
  globalThis.__redraw?.();
  return new Promise((res) => setTimeout(() => {
    c.fillText = realFill; c.measureText = realMeasure;
    res({ log, plotW: cv.clientWidth, axis: null });
  }, 1200));
});
console.log(JSON.stringify(out, null, 1).slice(0, 3000));
await b.close();
