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
const BASE = process.env.URL || 'http://localhost:8080';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
await page.goto(`${BASE}/chart.html?panel=p1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
await page.click('#settingsBtn');
await page.waitForTimeout(1200);
const out = await page.evaluate(() => {
  const pick = (sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    const cs = getComputedStyle(n);
    return { sel, w: +r.width.toFixed(1), h: +r.height.toFixed(1), pad: cs.padding, border: cs.borderWidth, radius: cs.borderRadius, bg: cs.backgroundColor };
  };
  return [
    pick('.set-page .cf-swatch'),
    pick('.set-page input[type=checkbox]'),
    pick('.set-page .fld-pick'),
    pick('.set-search'),
    pick('.set-tab'),
    pick('.set-crumb'),
    pick('.set-page .fld'),
  ].filter(Boolean);
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
