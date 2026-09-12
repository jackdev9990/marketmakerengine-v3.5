/* PROBE 19x: theme consistency + settings-sheet look.
   1. dark: hub screenshot, OI settings sheet screenshot
   2. light: same two, to show what ignores the theme */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });

async function pass(theme, tag) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 160)));
  await page.addInitScript((theme) => {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true,
        shown: { 'vol.show': true, 'oi.show': true } }],
      active: 0,
    }));
    localStorage.setItem('orderflow.settings.v7', JSON.stringify({ appearance: { chromeTheme: theme } }));
  }, theme);
  await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await page.waitForTimeout(4000);

  /* 1. the menu hub */
  await page.tap('#dock .dock-btn:nth-child(3)').catch(() => {});
  await page.waitForSelector('.ahub-sheet', { timeout: 8000 }).catch(() => console.log(tag + ': NO HUB'));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `_mrk/s37-hub-${tag}.png` });
  const hubBg = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('.ahub-sheet'));
    return s.backgroundColor;
  });
  const pageBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  console.log(`${tag}: hub bg=${hubBg} page bg=${pageBg}`);
  await page.tap('.ahub-x').catch(() => {});
  await page.waitForTimeout(500);

  /* 2. the OI pane's settings sheet, via the real tap path: find the gear hit, pointerdown it */
  const gear = await page.evaluate(() => {
    const panes = globalThis.__panes().list;
    const pane = panes.find((p) => p.id === 'oi') || panes[0];
    for (let x = 2; x <= 60; x += 3) {
      for (let y = pane.y + 2; y <= pane.y + 18; y += 2) {
        const h = globalThis.__hit(x, y);
        if (h && h.type === 'settings') return { x, y, id: pane.id };
      }
    }
    return null;
  });
  console.log(tag + ': gear hit for', gear && gear.id, JSON.stringify(gear));
  if (gear) {
    await page.evaluate(({ x, y }) => {
      const cv = document.querySelector('#chart');
      const r = cv.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, pointerId: 1, clientX: r.left + x, clientY: r.top + y };
      cv.dispatchEvent(new PointerEvent('pointerdown', opts));
      cv.dispatchEvent(new PointerEvent('pointerup', opts));
    }, gear);
    await page.waitForTimeout(1200);
    const sheetInfo = await page.evaluate(() => {
      const w = [...document.querySelectorAll('.win, dialog[open], .ips-sheet')].map((n) => n.className || n.tagName);
      const cls = new Set();
      for (const n of document.querySelectorAll('.win [class]')) for (const c of n.classList) cls.add(c);
      return { wins: w, classes: [...cls] };
    });
    console.log(tag + ': open sheets:', JSON.stringify(sheetInfo.wins));
    console.log(tag + ': sheet classes:', JSON.stringify(sheetInfo.classes));
    await page.screenshot({ path: `_mrk/s37-settings-${tag}.png` });
  }
  console.log(tag + ' errors:', errs.length, errs.slice(0, 3).join(' | '));
  await context.close();
}

await pass('Dark', 'dark');
await pass('Light', 'light');
await browser.close();
console.log('PROBE19X DONE');
