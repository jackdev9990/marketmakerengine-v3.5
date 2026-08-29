/* A VIEW CELL HANDED AN INSTRUMENT MUST STOP BEING BARE.
 *
 * Bare is what a view cell boots as - no toolbar, no rail, no tab strip - and the layout brings it
 * back that way on every reload. Handing that cell an instrument used to leave it bare for ever:
 * a chart with nothing at the top or down the left and no control on screen to change it, because
 * the controls are exactly what bare removes.
 *
 *   node tools/_barecheck.mjs out.png [url]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'bare.png';
const URL = process.argv[3] ?? 'https://liquiditycharts.xyz/chart.html?bare=1&panel=p1';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
    for (const sub of readdirSync(join(root, d))) {
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return null;
}

const browser = await chromium.launch({ executablePath: findChromium() ?? undefined });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);

const before = await page.evaluate(() => ({
  bare: document.body.classList.contains('bare-chart'),
  toolbar: !!document.getElementById('symBtn')?.offsetParent,
}));

/* The keyboard door to Select Instrument, which is the one control bare leaves reachable. */
await page.keyboard.press('Control+f');
await page.waitForSelector('.ip-root', { timeout: 15000 });
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const row = document.querySelector('.ip-row');
  if (row) row.click();
});
await page.waitForTimeout(5000);

const after = await page.evaluate(() => ({
  bare: document.body.classList.contains('bare-chart'),
  toolbar: !!document.getElementById('symBtn')?.offsetParent,
  symbol: document.getElementById('symBtn')?.textContent,
}));
await page.screenshot({ path: OUT });
console.log('before', JSON.stringify(before), '-> after', JSON.stringify(after));
console.log(!after.bare && after.toolbar
  ? 'ok  - the cell stopped being bare and its chrome is back'
  : 'FAIL - the cell is still bare after being handed an instrument');
if (errors.length) console.log('page errors:', errors.slice(0, 4).join(' | '));
await browser.close();
process.exit(!after.bare && after.toolbar ? 0 : 1);
