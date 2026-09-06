/* Wheel picker audit: open the period wheel, flick it, check snap + apply, dismiss, symbol wheel. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 250)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 250)); });

await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true, tpoMode: false, liqMode: false }], active: 0 }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout'));
await page.waitForTimeout(4000);
mkdirSync('_mrk', { recursive: true });

const centre = () => page.evaluate(() => document.querySelector('.wp-item.on')?.textContent ?? null);
const open = () => page.evaluate(() => !!document.querySelector('.wp-back'));
const cdp = await ctx.newCDPSession(page);

/* a REAL touch drag through CDP, so the browser synthesises genuine pointer events:
   down at (x,y0), moves, then lift with the last few moves close together = a flick */
const touchFlick = async (x, y0, y1, ms, liftHold) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  const steps = Math.max(2, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const y = y0 + (y1 - y0) * (i / steps);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await page.waitForTimeout(ms / steps);
  }
  if (liftHold) await page.waitForTimeout(liftHold);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

/* open the period wheel (press on the chip - the temp surface appears on pointerdown) */
await page.tap('#tfBtn');
await page.waitForTimeout(600);
console.log('period wheel open:', await open(), '| centred:', await centre());
await page.screenshot({ path: '_mrk/wheel-01-period.png' });

/* flick up hard - the wheel should coast, decelerate, snap, and apply */
const vr = await page.evaluate(() => { const r = document.querySelector('.wp-view').getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, h: r.height }; });
await touchFlick(vr.x, vr.top + vr.h * 0.75, vr.top + vr.h * 0.15, 120, 0);
await page.waitForTimeout(1400);   /* coast + snap + settle - inside the 1.1s post-settle fade */
const afterFlick = await centre();
console.log('after flick centred:', afterFlick,
  '| chip in sync:', await page.evaluate(() => document.querySelector('#tfBtn')?.firstChild?.textContent?.trim()),
  '| chip mini drum:', await page.evaluate(() => document.querySelector('.wp-mini-strip span.c')?.textContent ?? 'NONE'),
  '| tfBtn label:', await page.evaluate(() => document.querySelector('#tfBtn')?.textContent.trim()));
await page.screenshot({ path: '_mrk/wheel-02-flicked.png' });

/* slow short drag (no flick) - must still snap to a valid row, never stop between */
await touchFlick(vr.x, vr.top + 70, vr.top + 110, 400, 0);
await page.waitForTimeout(650);   /* snap done (~300ms) - read inside the 1.1s post-settle window */
console.log('after slow drag centred:', await centre());
const snapped = await page.evaluate(() => {
  const on = document.querySelector('.wp-item.on');
  const cursor = document.querySelector('.wp-cursor');
  if (!on || !cursor) return { gap: -1, value: 'WHEEL GONE' };
  const c = cursor.getBoundingClientRect();
  const r = on.getBoundingClientRect();
  return { gap: Math.abs((r.top + r.height / 2) - (c.top + c.height / 2)), value: on.textContent };
});
console.log('snap check (centre gap px):', JSON.stringify(snapped));

/* tap outside dismisses */
await page.touchscreen.tap(20, 400);
await page.waitForTimeout(300);
console.log('dismissed by outside tap:', !(await open()));

/* the symbol wheel */
await page.tap('#symBtn');
await page.waitForTimeout(400);
console.log('symbol open @400:', await open(), await centre());
await page.waitForTimeout(1100);
console.log('symbol open @1500:', await open(), '| centred:', await centre());
const nItems = await page.evaluate(() => document.querySelectorAll('.wp-item').length);
console.log('symbol wheel rows:', nItems);
await page.screenshot({ path: '_mrk/wheel-03-symbol.png' });

/* pick the row one step down: tap an item below centre, let it snap, check the ticker */
await page.evaluate(() => {
  const items = [...document.querySelectorAll('.wp-item')].filter((n) => n.style.display !== 'none');
  const on = items.find((n) => n.classList.contains('on'));
  const below = items.filter((n) => parseInt(n.style.transform) > parseInt(on?.style.transform || '0'));
  (below[0] || items[0])?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 3, pointerType: 'touch', isPrimary: true, clientY: 300 }));
  (below[0] || items[0])?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 3, pointerType: 'touch', isPrimary: true, clientY: 300 }));
});
await page.waitForTimeout(1200);
console.log('symbol wheel centred after tap-pick:', await centre());
await page.screenshot({ path: '_mrk/wheel-04-symbol-picked.png' });
await page.touchscreen.tap(20, 400);
await page.waitForTimeout(300);

console.log('page errors:', errs.length, errs.slice(0, 5));
await browser.close();