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
await page.evaluate(() => { location.hash = '#settings/mrk'; });
await page.waitForTimeout(1500);
const out = await page.evaluate(() => {
  const theme = document.documentElement.getAttribute('data-appearance') || document.documentElement.className;
  const cb = document.querySelector('.win input[type="checkbox"]');
  const r = cb && cb.getBoundingClientRect();
  const cs = cb && getComputedStyle(cb);
  const btn = document.querySelector('.win .set-btn, .win button.set-btn');
  const br = btn && btn.getBoundingClientRect();
  return {
    theme,
    cbClass: cb && cb.className,
    cb: r && { w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
    cbStyle: cs && { w: cs.width, h: cs.height, appearance: cs.appearance, align: cs.alignSelf },
    btn: btn && { cls: btn.className, w: br.width, h: br.height, border: getComputedStyle(btn).border, bg: getComputedStyle(btn).backgroundColor },
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
