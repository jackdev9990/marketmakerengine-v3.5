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
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 }).catch(() => {});
await page.waitForTimeout(4000);
console.log(JSON.stringify(await page.evaluate(() => {
  const b = document.getElementById('symBtn');
  const cs = getComputedStyle(b);
  const kids = [...b.children].map((k) => {
    const r = k.getBoundingClientRect();
    const s = getComputedStyle(k);
    return { cls: k.className, text: k.textContent, left: r.left, right: r.right, ls: s.letterSpacing, ws: s.whiteSpace, mr: s.marginRight };
  });
  return { html: b.innerHTML, display: cs.display, gap: cs.columnGap, ls: cs.letterSpacing, kids };
}), null, 1));
await browser.close();
