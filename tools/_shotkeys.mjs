/* The reference card, photographed - the panel gestures are new rows on it and a card is a thing
   people read, so it gets looked at rather than assumed.

     node tools/_shotkeys.mjs out.png [width] [height] */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
const W = Number(process.argv[3] ?? 1500);
const H = Number(process.argv[4] ?? 950);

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

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:8080/chart.html?static=6', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
await page.keyboard.press('?');
await page.waitForTimeout(900);
const win = page.locator('.win').first();
if (await win.count()) await win.screenshot({ path: OUT });
else await page.screenshot({ path: OUT });
console.log(`${OUT} ${W}x${H}`);
if (errors.length) for (const e of [...new Set(errors)].slice(0, 5)) console.log('  ' + e);
await browser.close();
