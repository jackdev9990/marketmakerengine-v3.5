/* Shoot the Select Instrument window on a chosen venue and asset class.
 *
 *   node tools/_pickshot.mjs out.png [venue] [class] [url] [width] [height]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'pick.png';
const VENUE = process.argv[3] ?? 'Hyperliquid';
const CLASS = process.argv[4] ?? 'Crypto';
const URL = process.argv[5] ?? 'https://liquiditycharts.xyz/';
const W = Number(process.argv[6] ?? 1680);
const H = Number(process.argv[7] ?? 1050);

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return null;
}

const browser = await chromium.launch({ executablePath: findChromium() ?? undefined });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);

/* The picker opens off the symbol button in the toolbar. */
const opened = await page.evaluate(() => {
  const btn = document.getElementById('symBtn');
  if (!btn) return false;
  btn.click();
  return true;
});
if (!opened) { console.log('could not find the symbol button'); await browser.close(); process.exit(1); }
await page.waitForSelector('.ip-root', { timeout: 15000 });
await page.waitForTimeout(1200);

await page.evaluate((v) => {
  const pill = [...document.querySelectorAll('.ip-pill')].find((b) => b.textContent.trim() === v);
  if (pill) pill.click();
}, VENUE);
await page.waitForTimeout(600);
await page.evaluate((c) => {
  const tab = [...document.querySelectorAll('.ip-tab')].find((b) => b.textContent.trim() === c);
  if (tab) tab.click();
}, CLASS);
await page.waitForTimeout(2500);

const win = await page.$('.win, .window, .ip-root');
await (win ?? page).screenshot({ path: OUT });
const counts = await page.evaluate(() => ({
  rows: document.querySelectorAll('.ip-row').length,
  cols: [...document.querySelectorAll('.ip-colhead')].map((h) => h.textContent),
  dim: [...document.querySelectorAll('.ip-pill.soon')].map((p) => p.textContent),
}));
console.log(OUT, JSON.stringify(counts));
if (errors.length) console.log('console errors:', errors.slice(0, 5).join(' | '));
await browser.close();
