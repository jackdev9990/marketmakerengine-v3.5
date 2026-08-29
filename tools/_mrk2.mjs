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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);

// turn markers on via localStorage-backed settings then reload
await page.evaluate(async () => {
  const m = await import('/lib/settings.js');
  const S = m.loadSettings();
  S.markers.fields.show.value = true;
  m.saveSettings(S);
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
await page.screenshot({ path: '_mrk/10-chart-markers-on.png' });

// crop the price area
await page.screenshot({ path: '_mrk/11-chart-markers-crop.png', clip: { x: 900, y: 70, width: 600, height: 600 } });

// rail: find the Mrk button and right-click / click gear
const railInfo = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button,div')].filter((b) => (b.textContent||'').trim() === 'Mrk');
  return btns.map((b) => ({ cls: b.className, id: b.id, rect: b.getBoundingClientRect().toJSON() }));
});
console.log('Mrk rail candidates:', JSON.stringify(railInfo));
await browser.close();
console.log(errors.length ? 'ERRORS: ' + errors.slice(0,6).join(' | ') : 'no console errors');
