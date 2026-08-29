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
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type()==='error') errs.push(m.text()); });
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
await page.evaluate(async () => {
  const m = await import('/lib/settings.js');
  const S = m.loadSettings();
  S.markers.fields.show.value = true;
  m.saveSettings(S);
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
const out = await page.evaluate(async () => {
  const m = await import('/lib/settings.js');
  const S = m.loadSettings();
  const info = document.getElementById('info');
  return {
    show: S.markers.fields.show.value,
    infoText: info ? info.textContent.slice(0,200) : null,
    overlay: [...document.querySelectorAll('.overlay-error,.err,.banner')].map(e=>e.textContent.slice(0,120)),
  };
});
console.log(JSON.stringify(out, null, 1));
await page.screenshot({ path: '_mrk/12-on.png' });
await browser.close();
console.log(errs.length ? 'ERRORS:\n' + errs.slice(0,8).join('\n') : 'no console errors');
