/* The phone chrome in every appearance the theme sheet offers, and in landscape. */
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
if (!existsSync('_mob')) mkdirSync('_mob');
const b = await chromium.launch({ executablePath: findChromium() });
for (const preset of ['Light', 'TV Light', 'Dark']) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6500);
  await page.locator('#themeBtn').click();
  await page.waitForTimeout(500);
  await page.locator('.th-preset', { hasText: new RegExp('^' + preset + '$') }).first().click();
  await page.waitForTimeout(900);
  await page.locator('.win .win-close, .th-foot .btn').last().click().catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join('_mob', `theme-${preset.replace(/\W/g, '')}.png`) });
  console.log(preset, 'errors:', errs.slice(0, 3).join(' | ') || 'none');
  await ctx.close();
}
// landscape
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });

await page.waitForTimeout(6500);
await page.screenshot({ path: '_mob/landscape.png' });
console.log('landscape phone-mode?', await page.evaluate(() => document.documentElement.hasAttribute('data-mobile')));
await b.close();
