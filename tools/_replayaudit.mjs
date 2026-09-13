/* 20l replay audit: seed the whole orderflow bench on a past day, arm replay from a bar,
 * drive the transport, and read back what rendered - future withheld, panes up, zero errors. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{
      name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100,
      date: '2026-09-12', followNow: false, tpoMode: false, liqMode: false,
      /* the tab's own dress: what is SHOWN belongs to the tab, not the settings tree */
      shown: {
        'fpbs.show': true, 'vol.show': true, 'tc.show': true, 'oi.show': true, 'nl.show': true,
        'ns.show': true, 'vwap.show': true, 'markers.show': true, 'btMarket.show': true,
        'rekt.show': true, 'va.showVa': true, 'va.showPoc': true, 'va.showNakedPoc': true,
        'va.showStackedImbalances': true, 'va.showImbalanceBoxes': true,
        'cpl.show': true, 'cprSettings.show': true, 'profile.show': true, 'cs.show': true,
      },
    }],
    active: 0,
  }));
  /* seed BEFORE boot - the app's own saveSettings would clobber a post-load write */
  const K = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(K) || '{}');
  const setp = (p, v) => { const ks = p.split('.'); let c = s; while (ks.length > 1) { c[ks[0]] = c[ks[0]] || {}; c = c[ks[0]]; ks.shift(); } c[ks[0]] = v; };
  for (const p of ['oi.show', 'nl.show', 'ns.show', 'vwap.show', 'vol.show', 'fpbs.show', 'markers.show', 'data.enableOiData']) setp(p, true);
  localStorage.setItem(K, JSON.stringify(s));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(9000);
await page.screenshot({ path: '_mrk/rp-00-loaded.png' });

const before = await page.evaluate(() => {
  const v7 = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  const get = (p) => p.split('.').reduce((c, k) => (c == null ? c : c[k]), v7);
  return {
    keys: { oi: get('oi.show'), vwap: get('vwap.show'), fpbs: get('fpbs.show'), vol: get('vol.show') },
    oiHits: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\/api\/oi/.test(n)).slice(0, 3),
  };
});
console.log('seeded:', JSON.stringify(before));

/* arm replay from a bar mid-window: right-click the canvas, pick the menu row */
const cv = page.locator('canvas').first();
const box = await cv.boundingBox();
await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.5, { button: 'right' });
await page.waitForTimeout(600);
const menuHit = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('body *')].filter((n) => n.textContent?.trim() === 'Replay from here' && n.offsetHeight > 0 && n.childElementCount === 0);
  if (!rows.length) return false;
  rows[rows.length - 1].click();
  return true;
});
await page.waitForTimeout(1000);
const armed = await page.evaluate(() => ({
  pos: document.querySelector('.rb-pos')?.textContent ?? null,
  at: document.querySelector('.rb-at')?.textContent ?? null,
}));
console.log('menu hit:', menuHit, 'armed:', JSON.stringify(armed));

/* drive it: scrub to 40% of the window, play for two seconds at the default 600x, pause */
await page.evaluate(() => {
  const scrub = document.querySelector('.rb-scrub');
  const r = scrub.getBoundingClientRect();
  scrub.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width * 0.4, clientY: r.top + r.height / 2, pointerId: 1 }));
  scrub.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + r.width * 0.4, clientY: r.top + r.height / 2, pointerId: 1 }));
});
await page.waitForTimeout(400);
await page.click('.rb-play');
await page.waitForTimeout(2000);
await page.click('.rb-play');
await page.waitForTimeout(800);
await page.screenshot({ path: '_mrk/rp-01-replay.png' });
const driven = await page.evaluate(() => ({
  pos: document.querySelector('.rb-pos')?.textContent ?? null,
  at: document.querySelector('.rb-at')?.textContent ?? null,
  speed: document.querySelector('.rb-speed-val')?.textContent ?? null,
}));
console.log('driven:', JSON.stringify(driven));
await browser.close();
console.log('page errors:', errs.length, errs.slice(0, 5));
