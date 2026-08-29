/* Surface smoke: open every major window/surface in a real browser and demand a clean console.
 *
 * The unit gates catch logic; this catches the seams BETWEEN surfaces - an import that only one
 * window pulls, CSS that only one dialog exercises, a listener that throws on open. After a day
 * of churn this is the five-minute answer to "did anything crack".
 *
 *   node tools/surface-smoke.mjs   (dev server must be running on :8080)
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (sub.startsWith('chrome-')) {
        const exe = join(root, d, sub, 'chrome.exe');
        if (existsSync(exe)) return exe;
      }
    }
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 1050 } });
await ctx.addInitScript(() => {
  localStorage.setItem('orderflow.settings.v7', JSON.stringify({ liqmap: { show: true } }));
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
const frame = page.frames().find((f) => f !== page.mainFrame()) ?? page.mainFrame();

let failed = 0;
const step = async (name, fn) => {
  const before = errors.length;
  try {
    await fn();
    await page.waitForTimeout(600);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  } catch (e) {
    errors.push(`${name}: ${e.message.slice(0, 120)}`);
  }
  const oops = errors.slice(before);
  if (oops.length) { failed++; console.error(`  FAIL ${name}: ${oops[0]}`); }
  else console.log(`  ok   ${name}`);
};

await step('settings window', () => frame.locator('#settingsBtn').click());
await step('indicators window', () => frame.locator('#indicatorsBtn').click());
await step('alert dialog', () => frame.locator('#alertBtn').click());
await step('period picker', () => frame.locator('#tfBtn').click());
await step('instrument picker', () => frame.locator('#symBtn').click());
await step('shortcut card', () => frame.locator('#keysBtn').click());
await step('flat menu', () => frame.locator('#moreBtn').click());
await step('theme panel', () => frame.locator('#themeBtn').click());
await step('new tab page', async () => {
  await frame.locator('.tab-add').click();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape'); // instrument picker, if step 2 auto-opened
  const back = frame.locator('.newtab-close');
  if (await back.count()) await back.click();
});
await step('liq summary panel', async () => {
  // the legend row for the liq map sits under the OHLC rows
  const cv = frame.locator('canvas').first();
  const b = await cv.boundingBox();
  await page.mouse.click(b.x + 120, b.y + 78);
});
await step('wallet inspector', async () => {
  await frame.locator('#moreBtn').click();
  await page.waitForTimeout(300);
  await frame.locator('.ctx-item', { hasText: 'Track a wallet' }).click();
  await page.waitForTimeout(400);
  await frame.locator('.ask-input').fill('0xf17de447fdfa1778db06111e3cbdc878332adab2');
  await frame.locator('.win .btn.primary', { hasText: 'OK' }).click();
  await page.waitForTimeout(3000);
});
await step('liq map view', async () => {
  await frame.locator('.tab-add').click();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  /* the fresh-tab page became the corner MENU (.newtab-mrow) in the reference redesign */
  await frame.locator('.newtab-mrow', { hasText: 'Liq Map' }).click();
  await page.waitForTimeout(3500);
  const n = await frame.locator('.lv-canvas').count();
  if (!n) throw new Error('map canvas missing');
  await frame.locator('.newtab-back').click(); // back to the menu
  await page.waitForTimeout(300);
  /* land back on the CHART tab - view pages hide the toolbar, and the next step needs it */
  await frame.locator('.tab').first().click();
  await page.waitForTimeout(600);
});
await step('workspaces', async () => {
  await frame.locator('#moreBtn').click();
  await page.waitForTimeout(300);
  await frame.locator('.ctx-item', { hasText: 'Workspaces' }).click();
});

await browser.close();
console.log(failed ? `${failed} surface(s) FAILED` : 'every surface opened clean');
process.exit(failed ? 1 : 0);
