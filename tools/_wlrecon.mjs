/* RECON: what does the phone hub sheet actually list, and what opens the watchlist? */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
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
await page.tap('.mtabs-more').catch((e) => console.log('more tap fail', String(e).slice(0, 80)));
await page.waitForTimeout(900);
const rows = await page.evaluate(() => [...document.querySelectorAll('.msheet .msheet-row')].map((r) => r.textContent.trim().slice(0, 30)));
console.log('HUB:', JSON.stringify(rows));
/* try the watch row */
/* the row must sit INSIDE the sheet's clipped box, centred by its own scroller */
await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => /watch/i.test(b.textContent));
  let n = r;
  while (n && n.scrollHeight <= n.clientHeight + 2) n = n.parentElement;
  if (n && r) {
    const rr = r.getBoundingClientRect();
    const nr = n.getBoundingClientRect();
    n.scrollTop += rr.top - (nr.top + nr.height / 2);
  }
});
await page.waitForTimeout(300);
let hit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => /watch/i.test(b.textContent));
  if (!r) return null;
  const g = r.getBoundingClientRect();
  const n = document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2);
  return n && r.contains(n) ? { x: g.x + g.width / 2, y: g.y + g.height / 2 } : null;
});
console.log('HIT:', JSON.stringify(hit));
if (hit == null || hit.y < 60 || hit.y > 800) {
  /* scrollIntoView lied (fixed sheet): scroll the row's own scroller until the row is centred */
  await page.evaluate(() => {
    const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => /watch/i.test(b.textContent));
    let n = r;
    while (n && n.scrollHeight <= n.clientHeight + 2) n = n.parentElement;
    if (n && r) {
      const rr = r.getBoundingClientRect();
      const nr = n.getBoundingClientRect();
      n.scrollTop += rr.top - (nr.top + nr.height / 2);
    }
  });
  await page.waitForTimeout(300);
  hit = await page.evaluate(() => {
    const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => /watch/i.test(b.textContent));
    if (!r) return null;
    const g = r.getBoundingClientRect();
    if (g.y < 60 || g.y > 800) return null;
    return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
  });
  console.log('RESCROLLED:', JSON.stringify(hit));
}
if (hit) {
  await page.evaluate(() => {
    globalThis.__rowClicks = 0;
    const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => /watch/i.test(b.textContent));
    if (r) r.addEventListener('click', () => { globalThis.__rowClicks++; }, true);
  });
  const at = await page.evaluate(() => {
    const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => /watch/i.test(b.textContent));
    if (!r) return { tag: 'row gone' };
    const g = r.getBoundingClientRect();
    const n = document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2);
    const sheet = document.querySelector('.msheet');
    const sr = sheet ? sheet.getBoundingClientRect() : null;
    return {
      rowY: Math.round(g.y), rowH: Math.round(g.height), vis: r.offsetParent !== null || g.width > 0,
      at: n ? n.tagName + '.' + (n.className || '') : 'none',
      sheetY: sr ? Math.round(sr.y) : null, sheetH: sr ? Math.round(sr.height) : null,
    };
  });
  console.log('AT-POINT:', JSON.stringify(at));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hit.x, y: hit.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(2000);
  const st = await page.evaluate(() => ({
    clicks: globalThis.__rowClicks,
    wlRows: document.querySelectorAll('.wl-row').length,
    tabs: [...document.querySelectorAll('.mtab')].map((t) => t.textContent.trim().slice(0, 16)),
  }));
  console.log('TAP:', JSON.stringify(st));
} else console.log('no watch row');
await browser.close();
