/* The long / short position instrument, shot twice: node tools/_posshot.mjs <outdir> <tag> [base] */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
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
const OUT = process.argv[2] || '_pos';
const TAG = process.argv[3] || 'pos';
const BASE = process.argv[4] || 'http://localhost:8080';
mkdirSync(OUT, { recursive: true });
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
await frame.locator('canvas').first().click({ position: { x: 900, y: 800 } });
const draw = async (key, pts) => {
  await page.keyboard.press(key);
  await page.waitForTimeout(250);
  for (const [x, y] of pts) { await page.mouse.click(x, y); await page.waitForTimeout(220); }
  await page.waitForTimeout(500);
};
/* long: entry, target above, stop below - three clicks */
await draw('o', [[520, 520], [820, 330], [820, 620]]);
/* ...and a short beside it, so the outward labels can be read both ways round. */
await draw('o', [[1000, 430], [1280, 620], [1280, 330]]);
await page.keyboard.press('Escape');
await page.mouse.move(1550, 980);
await page.waitForTimeout(800);
writeFileSync(join(OUT, `${TAG}-long.png`), await page.screenshot({ clip: { x: 380, y: 220, width: 700, height: 560 } }));
writeFileSync(join(OUT, `${TAG}-full.png`), await page.screenshot());
/* ...and its settings window, which is where the account, the risk and the leverage are typed. */
await page.mouse.dblclick(670, 520);
await page.waitForTimeout(900);
writeFileSync(join(OUT, `${TAG}-dialog.png`), await page.screenshot());
console.log('errors', errs.slice(0, 6));
await browser.close();
