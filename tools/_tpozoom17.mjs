/* _tpozoom17: on the TPO tab, zoom OUT (pinch) - do older sessions' profiles appear? */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const cdp = await context.newCDPSession(page);
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(700);
const hit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => b.textContent.trim().includes('TPO Flow'));
  if (!r) return null;
  r.scrollIntoView({ block: 'center' });
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (hit) await tap(hit.x, hit.y);
await page.waitForTimeout(6500);
await page.screenshot({ path: '_mrk/s17z-tpo-before.png' });
const cv = await page.locator('.stage canvas').first().boundingBox();
const cx = cv.x + cv.width / 2;
const cy = cv.y + cv.height / 2;
/* PINCH TOGETHER = zoom out: fingers start 150px apart, close to 20px. */
for (let i = 0; i < 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: cx - 75, y: cy }, { x: cx + 75, y: cy }],
  });
  for (let k = 1; k <= 6; k++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: cx - 75 + k * 9, y: cy }, { x: cx + 75 - k * 9, y: cy }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(450);
}
await page.waitForTimeout(1500);
const res = await page.evaluate(() => ({
  barsReqs: performance.getEntriesByType('resource').filter((r) => r.name.includes('/api/bars')).length,
}));
console.log('ZOOM:', JSON.stringify(res));
await page.screenshot({ path: '_mrk/s17z-tpo-after.png' });
/* liq dock as a phone bottom sheet: chart visible above, summary below */
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(700);
const liqHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => b.textContent.trim().includes('Liquidation map'));
  if (!r) return null;
  r.scrollIntoView({ block: 'center' });
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (liqHit) {
  await tap(liqHit.x, liqHit.y);
  await page.waitForTimeout(6500);
  const liq = await page.evaluate(() => {
    const aside = document.querySelector('.liqpanel');
    const cvv = document.querySelector('.stage canvas');
    if (!aside || !cvv) return { aside: !!aside };
    const ar = aside.getBoundingClientRect();
    const cr = cvv.getBoundingClientRect();
    return {
      aside: true,
      sheet: { top: Math.round(ar.top), h: Math.round(ar.height), w: Math.round(ar.width) },
      chart: { top: Math.round(cr.top), w: Math.round(cr.width), h: Math.round(cr.height) },
      chartVisible: cr.height > 200 && cr.width > 300,
    };
  });
  console.log('LIQSHEET:', JSON.stringify(liq));
  await page.screenshot({ path: '_mrk/s17z-liqsheet.png' });
}
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 6)));
await browser.close();
console.log('TPOZOOM DONE');
