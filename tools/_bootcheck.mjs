import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const b = await chromium.launch({ executablePath: findChromium() });
const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e)));
await page.goto(process.argv[2] || 'http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
console.log('ready:', await page.evaluate(() => document.body.classList.contains('chart-ready')));
console.log(errs.slice(0, 12).join('\n') || 'no errors');
await b.close();
