/* DOM tab audit: the + menu's DOM row must ASK for an instrument (every time, even though the
   fresh tab carries the chart's pair), rename the tab to the picked pair, mount the ladder, and
   a reload must restore the DOM straight back without re-asking. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext()).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 250)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 250)); });
await page.addInitScript(() => {
  /* Only seed on first navigation - re-running on reload would clobber the tabs the pick saved. */
  if (!localStorage.getItem('orderflow.tabs.v2')) {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true }], active: 0 }));
  }
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout'));
await page.waitForTimeout(3000);

/* + opens the chooser; the DOM row must go straight to the instrument ask - even though the
   fresh tab already carries BTCUSD (that inheritance used to skip the ask entirely). */
await page.click('.tab-add');
await page.waitForTimeout(400);
await page.locator('.newtab-mrow', { hasText: 'DOM' }).first().click();
await page.waitForTimeout(600);
console.log('asked first:', await page.evaluate(() => document.querySelector('.newtab-hint')?.textContent ?? 'NO HINT'),
  '| picker open:', await page.evaluate(() => !!document.querySelector('.ip-row')));

/* pick the first pair - the ladder mounts and the tab takes the pair's name */
const sym = await page.evaluate(() => document.querySelector('.ip-row')?.textContent ?? '');
await page.locator('.ip-row').first().click();
await page.waitForTimeout(1500);
const headSym = await page.evaluate(() => document.querySelector('.bookview-sym')?.textContent ?? 'NO BOOK');
const tabNames = await page.evaluate(() => [...document.querySelectorAll('.tab:not(.tab-add)')].map((t) => t.textContent.trim()));
console.log('ladder mounted:', await page.evaluate(() => !!document.querySelector('.bookview .domette, .bookview-body')),
  '| head:', headSym, '| picked:', sym.trim());
console.log('tab names:', JSON.stringify(tabNames), '| tab renamed to pair:', tabNames.some((n) => headSym.startsWith(n.split(' ')[0]) && n !== 'BTCUSD'));

/* reload - the DOM tab restores itself, no chooser in the way */
console.log('saved before reload:', await page.evaluate(() => localStorage.getItem('orderflow.tabs.v2')));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout 2'));
await page.waitForTimeout(3500);
console.log('restored as DOM, no re-ask:', await page.evaluate(() =>
  !!document.querySelector('.bookview') && !document.querySelector('.newtab-menu') && !document.querySelector('.newtab-hint')),
  JSON.stringify(await page.evaluate(() => ({
    kids: [...(document.querySelector('.newtab')?.children ?? [])].map((k) => k.className),
    active: JSON.parse(localStorage.getItem('orderflow.tabs.v2')).active,
    tab0: JSON.parse(localStorage.getItem('orderflow.tabs.v2')).tabs.map((x) => x.name),
  }))));
console.log('page errors:', errs.length, errs.slice(0, 5));
await browser.close();