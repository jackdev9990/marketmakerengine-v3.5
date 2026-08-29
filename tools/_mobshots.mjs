/* The phone build, surface by surface, against whichever host is given. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const BASE = process.argv[2] || 'https://liquiditycharts.xyz';
const OUT = process.argv[3] || '_mobfinal';
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: findChromium() });
const shot = async (name, drive) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 100)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 100)); });
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  try { if (drive) await drive(page); } catch (e) { errs.push('DRIVE ' + String(e).split('\n')[0].slice(0, 90)); }
  await page.screenshot({ path: join(OUT, `${name}.png`), ...(process.env.CLIP ? { clip: JSON.parse(process.env.CLIP) } : {}) });
  console.log(name.padEnd(16), errs.length ? 'ERR ' + errs.slice(0, 2).join(' | ') : 'clean');
  await ctx.close();
};
const tile = (page, text) => page.locator('.mobilebar [data-act="more"]').click()
  .then(() => page.waitForTimeout(500))
  .then(() => page.locator('.msheet-row', { hasText: text }).first().click())
  .then(() => page.waitForTimeout(3500));

await shot('chart');
await shot('menu', (p) => tile(p, 'Period').catch(() => {}).then(() => p.keyboard.press('Escape')).then(() => p.locator('.mobilebar [data-act="more"]').click()).then(() => p.waitForTimeout(600)));
await shot('style', (p) => p.locator('.mobilebar [data-act="style"]').click().then(() => p.waitForTimeout(600)));
await shot('tick', (p) => p.locator('#tickVal').click().then(() => p.waitForTimeout(600)));
await shot('period', (p) => p.locator('#tfBtn').click().then(() => p.waitForTimeout(600)));
await shot('indicators', (p) => p.locator('.mobilebar [data-act="indicators"]').click().then(() => p.waitForTimeout(1200)));
await shot('theme', (p) => p.locator('#themeBtn').click().then(() => p.waitForTimeout(900)));
await shot('views', (p) => p.locator('.mtabs-add').click().then(() => p.waitForTimeout(600)));
await shot('liquidations', (p) => tile(p, 'Liquidations feed'));
await shot('book', (p) => tile(p, 'Order book'));
await shot('news', (p) => tile(p, 'News'));
await shot('liqmap', (p) => tile(p, 'Liquidation map'));
await b.close();
