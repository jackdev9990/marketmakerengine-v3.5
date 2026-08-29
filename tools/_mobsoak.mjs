/* A THUMB'S SESSION. Everything a phone user does in ten minutes, in order, with the console
   watched the whole way - the failures this catches are the ones that only appear in sequence. */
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
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('THROW ' + String(e).slice(0, 140)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 140)); });
const step = async (name, fn, wait = 900) => {
  const before = errs.length;
  try { await fn(); } catch (e) { errs.push(`STEP ${name}: ${String(e).split('\n')[0]}`); }
  await page.waitForTimeout(wait);
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.mtab')]
    .map((n) => (n.className.includes('on') ? '[' : '') + n.textContent.trim() + (n.className.includes('on') ? ']' : '')).join(' | '));
  const fresh = errs.slice(before);
  console.log(String(name).padEnd(30), tabs.slice(0, 60).padEnd(62), fresh.length ? 'NEW: ' + fresh.join(' ; ') : '');
};
const outside = () => page.mouse.click(195, 24);

await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6500);
await step('boot', async () => {});
await step('tick down x3', async () => { for (let i = 0; i < 3; i++) { await page.locator('#tickDown').click(); await page.waitForTimeout(500); } }, 1200);
await step('period -> 5m', async () => { await page.locator('#tfBtn').click(); await page.waitForTimeout(500); await page.locator('.ps-tf', { hasText: /^5m$/ }).click(); }, 2500);
await step('chart style -> text', async () => { await page.locator('.mobilebar [data-act="style"]').click(); await page.waitForTimeout(400); await page.locator('.msheet-row', { hasText: 'Cluster text' }).click(); await page.waitForTimeout(500); await page.locator('.ctx-item', { hasText: /^Volume$/ }).first().click(); }, 1800);
await step('indicators -> toggle', async () => { await page.locator('.mobilebar [data-act="indicators"]').click(); await page.waitForTimeout(700); await page.locator('.im-row', { hasText: 'Delta Bars' }).first().click(); await page.waitForTimeout(700); await page.keyboard.press('Escape'); }, 1600);
await step('draw rail open', async () => { await page.locator('.mobilebar [data-act="draw"]').click(); }, 700);
await step('draw rail close', async () => { await page.locator('.mobilebar [data-act="draw"]').click(); }, 700);
await step('open liquidations', async () => { await page.locator('.mtabs-add').click(); await page.waitForTimeout(400); await page.locator('.msheet-row', { hasText: 'Liquidations' }).click(); }, 3000);
await step('open news', async () => { await page.locator('.mtabs-add').click(); await page.waitForTimeout(400); await page.locator('.msheet-row', { hasText: 'News' }).click(); }, 3000);
await step('back to chart', async () => { await page.locator('.mtab').first().click(); }, 2500);
await step('reload on chart', async () => { await page.reload({ waitUntil: 'domcontentloaded' }); }, 6500);
await step('switch to news', async () => { await page.locator('.mtab').nth(2).click(); }, 2500);
await step('reload on news', async () => { await page.reload({ waitUntil: 'domcontentloaded' }); }, 6500);
await page.screenshot({ path: '_mob/soak-news-reload.png' });
await step('close news tab', async () => { await page.locator('.mtab.on .mtab-x').click(); }, 2500);
await step('close liqs tab', async () => { await page.locator('.mtab.on .mtab-x').click(); }, 2500);
await step('close last tab', async () => { await page.locator('.mtab.on .mtab-x').click(); }, 2500);
await page.screenshot({ path: '_mob/soak-lasttab.png' });
await step('theme -> Light', async () => { await page.locator('#themeBtn').click(); await page.waitForTimeout(500); await page.locator('.th-preset', { hasText: /^Light$/ }).click(); await page.waitForTimeout(700); await page.locator('.th-foot .btn').click(); }, 1500);
await step('theme -> Dark', async () => { await page.locator('#themeBtn').click(); await page.waitForTimeout(500); await page.locator('.th-preset', { hasText: /^Dark$/ }).click(); await page.waitForTimeout(700); await page.locator('.th-foot .btn').click(); }, 1500);
await page.screenshot({ path: '_mob/soak-end.png' });
console.log('\nALL ERRORS:', errs.length ? '\n  ' + errs.join('\n  ') : 'none');
await b.close();
