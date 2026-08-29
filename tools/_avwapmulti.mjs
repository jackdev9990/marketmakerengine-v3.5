/* Three anchored VWAPs at once, dark and light. node tools/_avwapmulti.mjs <out> <tag> */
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
const TAG = process.argv[3] || 'multi';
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
await frame.locator('canvas').first().click({ position: { x: 900, y: 700 } });
for (const x of [220, 560, 980]) {
  await page.keyboard.press('w');
  await page.waitForTimeout(200);
  await page.mouse.click(x, 500);
  await page.waitForTimeout(600);
}
await page.keyboard.press('Escape');
await page.mouse.move(1400, 980);
await page.waitForTimeout(900);
writeFileSync(join(OUT, `${TAG}-dark.png`), await page.screenshot());

// TV Light
await frame.locator('#themeBtn').click();
await page.waitForTimeout(600);
writeFileSync(join(OUT, `${TAG}-panel.png`), await page.screenshot());
const btn = frame.locator('button', { hasText: 'TV Light' }).first();
if (await btn.count()) await btn.click();
await page.waitForTimeout(1200);
const close = frame.locator('.win .win-close, .win-btn.close').first();
if (await close.count()) await close.click();
await page.waitForTimeout(1200);
writeFileSync(join(OUT, `${TAG}-light.png`), await page.screenshot());
console.log('errors', errs.slice(0, 5));
await browser.close();
