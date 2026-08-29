/* Open the Anchored VWAP settings window and shoot each tab. node tools/_avwapdlg.mjs <out> <tag> */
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
const TAG = process.argv[3] || 'dlg';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1000);
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('orderflow.drawings.')) localStorage.removeItem(k); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();
await frame.locator('canvas').first().click({ position: { x: 900, y: 900 } });
await page.keyboard.press('w');
await page.waitForTimeout(250);
await page.mouse.click(500, 620);
await page.waitForTimeout(900);
// the selected drawing's own bar: More > Settings...

const more = frame.locator(String.raw`.dw-btn[data-k="more"]`).first();
console.log('more found', await more.count());
await more.click();
await page.waitForTimeout(400);
writeFileSync(join(OUT, `${TAG}-menu.png`), await page.screenshot());
const item = frame.locator('.dw-mrow', { hasText: 'Settings' }).first();
if (await item.count()) await item.click();
await page.waitForTimeout(700);
writeFileSync(join(OUT, `${TAG}-inputs.png`), await page.screenshot());
for (const t of ['Style', 'Visibility']) {
  const tab = frame.locator('.dd-tab', { hasText: t }).first();
  if (await tab.count()) { await tab.click(); await page.waitForTimeout(400);
    writeFileSync(join(OUT, `${TAG}-${t.toLowerCase()}.png`), await page.screenshot()); }
}
console.log('errors', errs.slice(0, 5));
await browser.close();
