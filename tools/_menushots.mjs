/* Screenshot every menu surface: the toolbar, the + chooser, the chart context menu, settings,
   indicators, and the overflow (more) menu. One run = the full menu system on record.
   node tools/_menushots.mjs [base] [outdir] */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
const OUT = process.argv[3] ?? '_menus';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium found');
}
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const shot = (n) => page.screenshot({ path: join(OUT, n + '.png') });
const step = async (label, fn) => {
  try { await fn(); } catch (e) { console.log(label, 'ERR', String(e).slice(0, 90)); }
  await page.waitForTimeout(900);
  await shot(label);
  console.log(label, 'captured');
};

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await step('0-boot', () => Promise.resolve());

/* close the default tab chooser if it opened, so each menu is shot from a clean chart */
const esc = () => page.keyboard.press('Escape');
await esc(); await page.waitForTimeout(400);

await step('1-toolbar-left', () => Promise.resolve());

await step('2-newtab-chooser', async () => {
  await page.locator('.newtab-btn, .tab-add').first().click();
});

await esc(); await page.waitForTimeout(400);
await step('3-context-menu', async () => {
  await page.locator('#chart').click({ button: 'right', position: { x: 700, y: 400 } });
});

await esc(); await page.waitForTimeout(400);
await step('4-settings', async () => { await page.locator('#settingsBtn').click(); });

await esc(); await page.waitForTimeout(400);
await step('5-indicators', async () => { await page.locator('#indicatorsBtn').click(); });

await esc(); await page.waitForTimeout(400);
await step('6-symbol', async () => { await page.locator('#symBtn').click(); });

await esc(); await page.waitForTimeout(400);
await step('7-candle-menu', async () => { await page.locator('#candleBtn').click(); });

await esc(); await page.waitForTimeout(400);
await step('8-more', async () => { await page.locator('#moreBtn').click(); });

await esc(); await page.waitForTimeout(400);
await step('9-keys', async () => { await page.locator('#keysBtn').click(); });

await esc(); await page.waitForTimeout(400);
await step('10-venue', async () => { await page.locator('#venueBtn').click(); });

await browser.close();
console.log('done');
