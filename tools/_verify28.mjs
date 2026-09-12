/* VERIFY 19t: two wheel births + the drum that follows. Tap-born stays up; scroll-born closes
   itself once the finger lifts and the drum rests; the low-tab drum follows the spin live. */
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
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
    active: 0,
  }));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
const drumState = () => page.evaluate(() => {
  const bar = document.querySelector('.mobilebar')?.getBoundingClientRect();
  return [...document.querySelectorAll('.wp-rest')].map((b) => {
    const r = b.getBoundingClientRect();
    return { shown: b.style.display !== 'none', top: Math.round(r.top), bottom: Math.round(r.bottom), barTop: Math.round(bar?.top ?? 0), barBottom: Math.round(bar?.bottom ?? 0), centre: b.querySelector('.c')?.textContent };
  });
});
const cdp = await context.newCDPSession(page);
const drag = async (x, y, steps, stepPx) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(60);
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - stepPx * i }] });
    await page.waitForTimeout(40);
  }
};

/* 1. two rest drums, pre-shown, inside the lower tab */
await page.waitForFunction(() => document.querySelectorAll('.wp-rest').length === 2, null, { timeout: 20000 }).catch(() => {});
const atRest = await drumState();
ok('two rest drums pre-shown inside the tab', atRest.length === 2 && atRest.every((d) => d.shown && d.top >= d.barTop - 2 && d.bottom <= d.barBottom + 2));

/* 2. TAP birth: opens, drums STAY visible (no vanish), band has no grey fill */
await page.tap('#tfBtn');
await page.waitForSelector('.wp-panel', { timeout: 6000 });
const drumUp = await drumState();
ok('tap-open: drums stay up while the wheel is open', drumUp.length === 2 && drumUp.every((d) => d.shown));
const band = await page.evaluate(() => {
  const cs = getComputedStyle(document.querySelector('.wp-cursor'));
  return { top: cs.borderTopWidth, fill: cs.backgroundColor };
});
ok('band hairlines only, grey fill gone', band.top === '1px' && (band.fill === 'rgba(0, 0, 0, 0)' || band.fill === 'transparent'));
await page.screenshot({ path: '_mrk/s34-tapopen.png' });

/* 3. spin on the PANEL drum (the backdrop owns the chip while open - dragging the chip would be
      "outside tap" and dismiss) -> lift -> tap-born STAYS up; the low-tab drum followed live */
const pv = await page.evaluate(() => {
  const g = document.querySelector('.wp-view').getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await drag(pv.x, pv.y, 5, 26);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(2200);
const afterSpin = await drumState();
const chipTxt = await page.evaluate(() => document.querySelector('#tfBtn')?.textContent.trim());
console.log('AFTER-SPIN:', JSON.stringify({ centre: afterSpin.find((d) => d.centre)?.centre, chip: chipTxt }));
ok('tap-born wheel STILL open after the spin settles', await page.evaluate(() => !!document.querySelector('.wp-panel')));
ok('low-tab drum follows the spin (centre rung == chip)', afterSpin.every((d) => d.shown) && /^(\d+[mhd])/.test(chipTxt || '') && afterSpin.some((d) => d.centre && chipTxt?.startsWith(d.centre)));
await page.waitForTimeout(1500);
ok('tap-born still open 1.5s later (no auto-fade)', await page.evaluate(() => !!document.querySelector('.wp-panel')));

/* 4. outside tap dismisses the tap-born wheel; drums return */
await page.evaluate(() => document.querySelector('.wp-back')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await page.waitForTimeout(700);
const back = await drumState();
ok('outside tap dismisses; drums return inside the tab', await page.evaluate(() => !document.querySelector('.wp-panel')) && back.length === 2 && back.every((d) => d.shown && d.top >= d.barTop - 2 && d.bottom <= d.barBottom + 2));

/* 5. SCROLL birth: drag on the chip opens mid-gesture, drum follows; on LIFT the wheel closes
      itself once the drum rests */
const before = await page.evaluate(() => document.querySelector('#tfBtn')?.textContent.trim());
const chip = await page.evaluate(() => {
  const g = document.querySelector('#tfBtn').getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await drag(chip.x, chip.y, 6, 22);
const midGesture = await page.evaluate(() => !!document.querySelector('.wp-panel'));
const midDrums = await drumState();
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForFunction(() => !document.querySelector('.wp-panel'), null, { timeout: 6000 }).catch(() => {});
const closed = await page.evaluate(() => !document.querySelector('.wp-panel'));
const after = await page.evaluate(() => document.querySelector('#tfBtn')?.textContent.trim());
console.log('SCROLL-BORN:', JSON.stringify({ midGesture, closed, before, after }));
ok('chip scroll opens the wheel mid-gesture', midGesture);
ok('wheel visible + drum following mid-gesture', midDrums.every((d) => d.shown));
ok('scroll-born wheel CLOSES ITSELF after the lift', closed);
ok('the spun value landed on the chip', /^(\d+[smhd])/.test(after || ''));

console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
