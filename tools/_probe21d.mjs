/* PROBE 21d: news pills are plain - white text, default type, no odometer, no tone colors. */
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

/* the phone defaults to Symbol-only pills; the owner runs prices on - seed 'both' */
await page.addInitScript(() => localStorage.setItem('orderflow.news.pills.v1', JSON.stringify('both')));
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 320, y: 22.5 }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForSelector('.msheet', { timeout: 10000 });
await page.waitForTimeout(900);
await page.evaluate(() => {
  const leaves = [...document.querySelectorAll('.msheet *')].filter((r) => r.textContent.trim() === 'News');
  let n = leaves[leaves.length - 1];
  for (let k = 0; k < 5 && n.parentElement; k++) { n = n.parentElement; if (n.getBoundingClientRect().height >= 34) break; }
  const r = n.getBoundingClientRect();
  return r;
}).then(async (p) => {
  if (!p) throw new Error('no News row');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
});
await page.waitForSelector('.nw-root', { timeout: 20000 });
/* quotes arrive over the websocket - give them time to fill the pills */
let filled = true;
try {
  await page.waitForFunction(() => document.querySelectorAll('.nw-pill-px:not(.dim)').length > 0, null, { timeout: 25000 });
} catch {
  filled = false;
}
await page.waitForTimeout(3000);
const check = await page.evaluate(() => {
  const px = [...document.querySelectorAll('.nw-pill-px')];
  const odCols = document.querySelectorAll('.od-c').length;
  const tones = document.querySelectorAll('.nw-pill-pct.up, .nw-pill-pct.down, .nw-sympx.up, .nw-sympx.down').length;
  const colored = px.filter((e) => {
    const c = getComputedStyle(e).color;
    const [r, g, b] = c.match(/\d+/g).map(Number);
    return Math.abs(r - g) > 40 || Math.abs(g - b) > 40;   // anything not white/grey
  }).length;
  const sample = px.slice(0, 3).map((e) => e.textContent);
  return { pills: px.length, filledCount: px.filter((e) => !e.classList.contains('dim')).length, odCols, tones, colored, sample };
});
console.log('filled:', filled, '| news pills:', JSON.stringify(check));
console.log((check.pills > 0 && check.odCols === 0 && check.tones === 0 && check.colored === 0) ? 'PLAIN OK' : 'FAIL');
const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
writeFileSync('_mrk/s46-21d-news-plain.png', Buffer.from(cap.data, 'base64'));
console.log('errors:', errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
console.log('PROBE21D DONE');
