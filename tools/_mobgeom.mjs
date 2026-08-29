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
await page.waitForTimeout(7000);
console.log(await page.evaluate(() => {
  const cv = document.getElementById('chart');
  const c = cv.getContext('2d');
  const g = globalThis.__toolGeom || null;
  // measure what the marker font would give for 'dHigh'
  const out = { canvasCss: Math.round(cv.clientWidth), geom: null, measure: {} };
  for (const size of [10, 11, 12]) {
    for (const fam of ['Plex Sans', 'ui-monospace', 'monospace']) {
      c.font = `${size}px ${fam}`;
      out.measure[`${size}px ${fam}`] = +c.measureText('dHigh').width.toFixed(1);
    }
  }
  return out;
}));
await b.close();
