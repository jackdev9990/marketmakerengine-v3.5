/* 21j verify: settings dialog (checkbox row + rhythm), Auto-Markers tab, trade panel */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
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
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
};
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
/* the chart-settings gear sits top-right of the toolbar */
await page.mouse.click(1581, 42);
await page.waitForTimeout(1200);
await shot('j4-settings-cluster');
/* the Auto-Markers tab in the dialog's top strip */
const am = await page.$$eval('.set-tab', (ts) => { const t = ts.find((x) => /auto-markers/i.test(x.textContent)); if (t) t.click(); return !!t; });
console.log('auto-markers tab:', am);
await page.waitForTimeout(900);
await shot('j5-settings-automarkers');
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
/* trade panel */
await page.mouse.click(931, 40);
await page.waitForTimeout(1800);
await shot('j6-trade-panel');
console.log('page errors:', errs.length, errs.slice(0, 3));
await browser.close();
