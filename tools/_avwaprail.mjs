/* The rail flyout that offers the anchored VWAP. node tools/_avwaprail.mjs <out> <tag> */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) { const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  }
  throw new Error('no chromium');
}
const OUT = process.argv[2];
const TAG = process.argv[3] || 'rail';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();
const info = await frame.locator('.rail button').evaluateAll((ns) => ns.map((n, i) => ({
  i, cls: n.className, g: n.dataset.g || null, t: n.dataset.t || null, title: n.getAttribute('aria-label') })));
console.log(JSON.stringify(info));
// the group whose flyout carries the anchored VWAP is the fourth group's side arrow
const side = frame.locator('.rail button.tool-side').nth(2);
await side.click();
await page.waitForTimeout(600);
writeFileSync(join(OUT, `${TAG}-flyout.png`), await page.screenshot({ clip: { x: 0, y: 80, width: 520, height: 560 } }));
await browser.close();
