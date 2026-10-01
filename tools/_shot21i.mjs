/* 21f prod check: the price axis spells the instrument's decimals at every zoom.
 * SOL (tick 0.01) wants "106.36", BTC (tick 0.1) "78,090.1" - zoomed ALL the way out. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
mkdirSync('_mrk', { recursive: true });
const cdpOf = async (page) => page.context().newCDPSession(page);
async function axisShot(sym, ven, name) {
  const context = await browser.newContext({ viewport: { width: 1680, height: 950 } });
  const page = await context.newPage();
  const cdp = await cdpOf(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));
  await page.goto(`https://liquiditycharts.xyz/chart.html?panel=1&symbol=${sym}&venue=${ven}&tf=15`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await page.waitForTimeout(7000);
  /* zoom OUT hard: 14 wheel-downs at the chart centre */
  await page.mouse.move(700, 430);
  for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(50); }
  await page.waitForTimeout(800);
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log(name, 'errors:', errors.length, errors.slice(0, 2));
  await context.close();
}
await axisShot('SOLUSD', 'bybit', 'h1-sol-axis');
await axisShot('BTCUSD', 'bybit', 'h2-btc-axis');
await browser.close();
