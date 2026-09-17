/* PROBE 21g: mobile order-flow readability (20y).
 *  1. OI pane on 1m: carried stretches must be COLOURED (direction carry), not grey underscores.
 *  2. DOM tape/ladder on a LINEAR book: sizes default to USD, header says (USD).
 *  3. iOS pass live: hairline token + press transitions present. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/s46-21g-${name}.png`, Buffer.from(cap.data, 'base64'));
};
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

/* ---- 1+3: the CHART on 1m with OI shown ---- */
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSDT', venue: 'bybit', symbol: 'BTCUSDT', timeframe: '1m', tickMult: 1, followNow: true,
      shown: { 'oi.show': true, 'cvd.show': true } }],
    active: 0,
  }));
});
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(9000);
const oi = await page.evaluate(() => {
  const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!cv) return null;
  const ctx = cv.getContext('2d');
  const { width: w, height: h } = cv;
  /* the OI pane lives in the lower half; sample its strip and classify pixels:
     blue-ish = oiUp, red-ish = oiDown, pure grey (r≈g≈b) = the old underscore ink */
  let blue = 0, red = 0, grey = 0;
  const img = ctx.getImageData(0, Math.floor(h * 0.72), w, Math.max(4, Math.floor(h * 0.06)));
  for (let i = 0; i < img.data.length; i += 4) {
    const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
    if (b > r + 24 && b > 60) blue++;
    else if (r > b + 24 && r > 60) red++;
    else if (Math.abs(r - g) < 8 && Math.abs(g - b) < 8 && r > 70 && r < 200) grey++;
  }
  return { blue, red, grey };
});
console.log('OI pane pixels: blue', oi?.blue, 'red', oi?.red, 'grey', oi?.grey);
const oiOk = oi && oi.blue + oi.red > 400 && oi.grey < (oi.blue + oi.red) * 1.5;
console.log(oiOk ? 'OI RIBBON OK (carried bars coloured)' : 'OI RIBBON FAIL');
await shot('oi-1m');

/* ---- 3: iOS tokens live ---- */
const ios = await page.evaluate(() => {
  const cs = getComputedStyle(document.documentElement);
  return { line: cs.getPropertyValue('--line').trim(), line2: cs.getPropertyValue('--line-2').trim() };
});
console.log('phone tokens:', JSON.stringify(ios));
const iosOk = ios.line.includes('color-mix');
console.log(iosOk ? 'IOS TOKENS OK' : 'IOS TOKENS FAIL');

/* ---- 2: the DOM (linear book) - sizes in USD ---- */
await page.goto(BASE + '/chart.html?view=book&symbol=BTCUSDT&venue=bybit', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(12000);
await shot('dom-linear');
console.log('DOM linear view booted (see screenshot for (USD) header + tape)');
console.log('errors:', errs.length, errs.slice(0, 3));
console.log('PROBE21G ' + (oiOk && iosOk && errs.length === 0 ? 'DONE' : 'CHECK'));
await browser.close();
