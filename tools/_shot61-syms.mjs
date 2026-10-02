/* 21z.61: the picker's venue pills + the collapse "blank" - open the liq map's instrument
   picker on prod, photograph the pills, collapse, photograph, restore, photograph. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);

/* new tab -> the tiles page -> Liquidation map */
const plus = page.locator('.tabs-add, .tab-add, [data-act="add"], .newtab-btn').first();
await plus.click({ timeout: 8000 }).catch(() => {});
await page.waitForTimeout(700);
await page.getByText(/^Liquidation map$/i).first().click({ timeout: 8000 }).catch(async () => {
  await page.locator('.newtab-mitem, .newtab-mrow, .newtab-tile').filter({ hasText: 'Liquidation map' }).first().click({ timeout: 6000 });
});
await page.waitForTimeout(2500);

/* the map's landing asks for an instrument - either the picker is already up or a button opens it */
let picker = page.locator('.win').filter({ has: page.locator('.win-title', { hasText: 'Select Instrument' }) }).first();
if (!(await picker.isVisible().catch(() => false))) {
  await page.getByText(/^Select instrument$/i).first().click({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(1200);
}
picker = page.locator('.win').filter({ has: page.locator('.win-title', { hasText: 'Select Instrument' }) }).first();
const visible = await picker.isVisible().catch(() => false);
console.log('picker visible:', visible);
if (visible) {
  const pills = await picker.locator('.ip-pill').allTextContents();
  console.log('venue pills:', JSON.stringify(pills));
  await page.screenshot({ path: join(P, 'r21z61-picker.png') });

  /* collapse */
  const bMin = picker.locator('.win-head .win-btn').first();
  await bMin.click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(500);
  const collapsedBox = await picker.boundingBox();
  const st1 = await picker.evaluate((w) => ({ cls: w.className, h: w.style.height, btns: [...w.querySelectorAll('.win-btn')].map((b) => b.title) }));
  console.log('after collapse:', JSON.stringify(st1));
  const headHtml = await picker.locator('.win-head').first().evaluate((h) => h.outerHTML);
  console.log('head:', headHtml.slice(0, 600));
  console.log('collapsed box:', JSON.stringify(collapsedBox));
  await page.screenshot({ path: join(P, 'r21z61-picker-collapsed.png'), clip: { x: Math.max(0, collapsedBox.x - 10), y: Math.max(0, collapsedBox.y - 10), width: Math.min(1000, collapsedBox.width + 20), height: Math.min(240, collapsedBox.height + 20) } });

  /* restore */
  await bMin.click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(500);
  const backBox = await picker.boundingBox();
  const st2 = await picker.evaluate((w) => ({ cls: w.className, h: w.style.height, btns: [...w.querySelectorAll('.win-btn')].map((b) => b.title) }));
  console.log('after restore:', JSON.stringify(st2));
  console.log('restored box:', JSON.stringify(backBox));
  await page.screenshot({ path: join(P, 'r21z61-picker-restored.png'), clip: { x: Math.max(0, backBox.x - 10), y: Math.max(0, backBox.y - 10), width: Math.min(1000, backBox.width + 20), height: Math.min(400, backBox.height + 20) } });
}
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
