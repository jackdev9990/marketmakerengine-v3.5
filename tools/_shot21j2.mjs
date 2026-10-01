/* 21j prod check: capture the four surfaces the owner wants cleaned - instruments menu
 * (the clean reference), the Auto-Markers settings dialog, the trade panel (ticket +
 * lower tabs), and the phone trade sheet. */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
const cdp = await context.newCDPSession(page);
mkdirSync('_mrk', { recursive: true });
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
};
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
/* 1. the symbol button in the topbar opens the instrument picker */
await page.mouse.click(90, 40);
await page.waitForTimeout(1200);
await shot('j1-instruments-ref');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
/* 2. the pane gear -> auto markers settings: right-click the pane label area instead:
   the settings gear sits on the pane frame top-right */
await page.mouse.click(1595, 42).catch(() => {});
await page.waitForTimeout(900);
await shot('j2-settings-open');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
/* 3. trade panel via the top-rail Trade button */
const tradeBtn = await page.$('button[aria-label*="rade" i], #tradeBtn, .tradeBtn');
if (tradeBtn) { await tradeBtn.click(); } else { await page.mouse.click(931, 40); }
await page.waitForTimeout(1500);
await shot('j3-trade-panel');
console.log('page errors:', errs.length, errs.slice(0, 3));
await browser.close();
