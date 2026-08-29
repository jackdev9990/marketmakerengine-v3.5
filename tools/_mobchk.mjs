/* Pressing the empty part of a settings row must toggle its checkbox. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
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
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('THROW', String(e).slice(0, 130)));
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(2000);
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(500);
await page.locator('.msheet-row', { hasText: 'Chart settings' }).click();
await page.waitForTimeout(1500);
/* A SINGLE-control checkbox row, not a multi row: the two shapes answer to different rules and
   testing the wrong one proves nothing about either. */
const row = page.locator('.fld:not(:has(.fld-multi))', { has: page.locator('input[type="checkbox"]') }).first();
const box = row.locator('input[type="checkbox"]');
const before = await box.isChecked();
console.log('row html', (await row.evaluate((n) => n.outerHTML)).slice(0, 300));
console.log('label box', JSON.stringify(await row.locator('.fld-label').boundingBox()));
console.log('box box  ', JSON.stringify(await box.boundingBox()));
/* Through the locator, so the row is scrolled into view first - a raw mouse click at a rect
   read before scrolling lands wherever that point happens to be now, which is how this test
   reported a failure on a row that works. */
await row.scrollIntoViewIfNeeded();
const r = await row.boundingBox();
await page.mouse.click(r.x + r.width * 0.55, r.y + r.height / 2);
await page.waitForTimeout(500);
const after = await box.isChecked();
console.log('row press toggles the box:', before, '->', after, before !== after ? 'OK' : 'FAIL');
/* and a number field must still take the caret rather than being swallowed */
const num = page.locator('.fld', { has: page.locator('input[type="number"], input.fld-input:not([type="checkbox"])') }).first();
if (await num.count()) {
  const inp = num.locator('input').first();
  await inp.click();
  await page.waitForTimeout(300);
  console.log('a number field still focuses:', await page.evaluate(() => document.activeElement.tagName + '/' + document.activeElement.type));
}
const multi = page.locator('.fld:has(.fld-multi)', { has: page.locator('input[type="checkbox"]') }).first();
if (await multi.count()) {
  const mbox = multi.locator('input[type="checkbox"]').first();
  const was = await mbox.isChecked();
  await multi.locator('.fld-label').click();
  await page.waitForTimeout(400);
  console.log('multi-row label toggles its switch:', was, '->', await mbox.isChecked(), was !== await mbox.isChecked() ? 'OK' : 'FAIL');
}
await b.close();
