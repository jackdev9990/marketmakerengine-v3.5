/* Boot the chart with settings pre-seeded, then shoot it. Working tool, not shipped. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}

export async function boot({ set = {}, width = 1500, height = 950, wait = 8000, path = '/chart.html?panel=p1' } = {}) {
  const browser = await chromium.launch({ executablePath: findChromium() });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((pairs) => {
    try {
      const KEY = 'orderflow.settings.v7';
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      for (const [p, value] of Object.entries(pairs)) {
        const [g, k] = p.split('.');
        raw[g] = raw[g] || {};
        raw[g][k] = value;
      }
      localStorage.setItem(KEY, JSON.stringify(raw));
    } catch { /* private mode */ }
  }, set);
  await page.goto(`http://localhost:8080${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(wait);
  return { browser, page, errors };
}

if (process.argv[1] && process.argv[1].includes('_mrkdrive')) {
  mkdirSync('_mrk', { recursive: true });
  const { browser, page, errors } = await boot({ set: { 'markers.show': true } });
  await page.screenshot({ path: '_mrk/20-markers-on.png' });
  await page.screenshot({ path: '_mrk/21-markers-crop.png', clip: { x: 820, y: 75, width: 680, height: 720 } });
  console.log('show =', await page.evaluate(() => JSON.parse(localStorage.getItem('orderflow.settings.v7')).markers.show));
  await browser.close();
  console.log(errors.length ? `ERRORS: ${errors.slice(0, 6).join(' | ')}` : 'no console errors');
}
