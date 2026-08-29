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
for (const phone of [true, false]) {
  const ctx = await b.newContext(phone
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } }
    : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  let dailyAt = null; const t0 = Date.now();
  page.on('request', (r) => { if (r.url().includes('tf=1440') && dailyAt === null) dailyAt = Date.now() - t0; });
  await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
  const ready = Date.now() - t0;
  await page.waitForTimeout(6000);
  /* The day levels must be ON the chart: their axis tags are drawn from markerTags. */
  const tags = await page.evaluate(() => {
    const cv = document.getElementById('chart');
    const c = cv.getContext('2d');
    const found = [];
    const real = c.fillText.bind(c);
    c.fillText = (t, x, y, ...rest) => { if (/^(d|pd)(High|Low|Open|Close|VWAP|EQ|POC|VAH|VAL)$/.test(String(t))) found.push(String(t)); return real(t, x, y, ...rest); };
    globalThis.dispatchEvent(new Event('resize'));
    return new Promise((res) => setTimeout(() => { c.fillText = real; res([...new Set(found)]); }, 1400));
  });
  console.log((phone ? 'phone  ' : 'desktop'), 'chart-ready', ready + 'ms', '| daily series asked at', dailyAt + 'ms', '| day levels drawn:', tags.join(' ') || 'NONE');
  await ctx.close();
}
await b.close();
