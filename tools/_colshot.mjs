/* The colour controller: the surface itself, and the owner's report reproduced.
   node tools/_colshot.mjs <outdir> <tag> [base] */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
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
const OUT = process.argv[2] || '_col';
const TAG = process.argv[3] || 'now';
const BASE = process.argv[4] || 'http://localhost:8080';
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1200);
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('orderflow.drawings.')) localStorage.removeItem(k); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();
await frame.locator('canvas').first().click({ position: { x: 900, y: 760 } });
await page.keyboard.press('r');
await page.waitForTimeout(200);
await page.mouse.click(520, 300); await page.waitForTimeout(250);
await page.mouse.click(880, 560); await page.waitForTimeout(600);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.mouse.click(700, 300);          // grab it by its top edge
await page.waitForTimeout(700);

const crop = async (sel, name, pad = 8) => {
  const b = await frame.locator(sel).first().boundingBox().catch(() => null);
  if (!b) { console.log('missing', sel); return; }
  await page.screenshot({ path: join(OUT, `${TAG}-${name}.png`),
    clip: { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + pad * 2, height: b.height + pad * 2 } });
};

// 1. the fill pop, open
await frame.locator('.dw-bar .dw-btn[data-k="fill"]').click();
await page.waitForTimeout(450);
await crop('.cc-pop', 'pop');
// pick a colour and take the fill to full
await frame.locator('.cc-pop .cc-sw').nth(14).click();      // a saturated green
await page.waitForTimeout(250);
await frame.locator('.cc-pop .cc-pct').fill('100');
await frame.locator('.cc-pop .cc-pct').press('Enter');
await frame.locator('.cc-pop .cc-label').click();   // blur it, so the field is shown at rest
await page.waitForTimeout(350);
await crop('.cc-pop', 'pop-set');
// 2. the owner's case: no line at all, fill at 100
await frame.locator('.dw-bar .dw-btn[data-k="line"]').click();
await page.waitForTimeout(350);
await frame.locator('.cc-pop .cc-none').click();
await page.waitForTimeout(400);
await crop('.cc-pop', 'pop-none');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await crop('.dw-bar', 'bar', 10);
await page.screenshot({ path: join(OUT, `${TAG}-chart.png`) });
// 3. the same control in the drawing's own window
await page.mouse.dblclick(700, 300);
await page.waitForTimeout(800);
await crop('.win', 'dialog', 6);
console.log('errors', errs.slice(0, 6));
await browser.close();
