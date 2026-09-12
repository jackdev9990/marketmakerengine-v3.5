/* VERIFY 19s: rest drums BACK, clipped inside the lower tab; the clock wheel keeps the scroll-
   born door, the hairline band (no grey fill), stays open after a spin, dismisses outside. */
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
    return { shown: b.style.display !== 'none', top: Math.round(r.top), bottom: Math.round(r.bottom), barTop: Math.round(bar?.top ?? 0), barBottom: Math.round(bar?.bottom ?? 0) };
  });
});

/* 1. two rest drums, BOTH fully inside the lower tab - nothing rises above it */
await page.waitForFunction(() => document.querySelectorAll('.wp-rest').length === 2, null, { timeout: 20000 }).catch(() => {});
const atRest = await drumState();
console.log('AT-REST:', JSON.stringify(atRest));
ok('two rest drums pre-shown', atRest.length === 2 && atRest.every((d) => d.shown));
ok('both drums sit INSIDE the lower tab', atRest.every((d) => d.top >= d.barTop - 2 && d.bottom <= d.barBottom + 2));
await page.screenshot({ path: '_mrk/s33-rest.png' });

/* 2. tap opens the clock wheel; band has hairlines but NO grey fill */
await page.tap('#tfBtn');
await page.waitForSelector('.wp-panel', { timeout: 6000 });
const band = await page.evaluate(() => {
  const cs = getComputedStyle(document.querySelector('.wp-cursor'));
  return { top: cs.borderTopWidth, fill: cs.backgroundColor };
});
console.log('BAND:', JSON.stringify(band));
ok('band keeps hairlines, grey fill GONE', band.top === '1px' && (band.fill === 'rgba(0, 0, 0, 0)' || band.fill === 'transparent'));
await page.screenshot({ path: '_mrk/s33-wheel.png' });

/* 3. drums hide while the wheel is open */
const drumUp = await drumState();
ok('wheel open: drums step down', drumUp.every((d) => !d.shown));

/* 4. stays open (no auto-fade) */
await page.waitForTimeout(1500);
ok('wheel still open 1.5s after settling', await page.evaluate(() => !!document.querySelector('.wp-panel')));

/* 5. drag spins -> new rung on the chip */
const cdp = await context.newCDPSession(page);
const v = await page.evaluate(() => {
  const g = document.querySelector('.wp-view').getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: v.x, y: v.y }] });
await page.waitForTimeout(60);
for (let i = 1; i <= 5; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: v.x, y: v.y - 26 * i }] });
  await page.waitForTimeout(40);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(2200);
const after = await page.evaluate(() => ({
  open: !!document.querySelector('.wp-panel'),
  chip: document.querySelector('#tfBtn')?.textContent.trim(),
}));
ok('drag settles a new rung the chip wears', after.open && /^(\d+[mhd])/.test(after.chip || ''));

/* 6. outside tap dismisses; drums return, still inside the tab */
await page.evaluate(() => document.querySelector('.wp-back')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await page.waitForTimeout(700);
const back = await drumState();
ok('outside tap dismisses the wheel', await page.evaluate(() => !document.querySelector('.wp-panel')));
ok('drums return after close, inside the tab', back.length === 2 && back.every((d) => d.shown && d.top >= d.barTop - 2 && d.bottom <= d.barBottom + 2));

/* 7. SCROLL-BORN: a vertical drag on the chip opens the wheel mid-gesture */
const chip = await page.evaluate(() => {
  const g = document.querySelector('#tfBtn').getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: chip.x, y: chip.y }] });
await page.waitForTimeout(60);
for (let i = 1; i <= 4; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: chip.x, y: chip.y - 12 * i }] });
  await page.waitForTimeout(45);
}
await page.waitForSelector('.wp-panel', { timeout: 6000 }).catch(() => {});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(400);
ok('chip scroll still opens the wheel mid-gesture', await page.evaluate(() => !!document.querySelector('.wp-panel')));
await page.evaluate(() => document.querySelector('.wp-back')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await page.waitForTimeout(400);

console.log('ERRORS:', errs.length, errs.slice(0, 3).join(' | '));
ok('zero page errors', errs.length === 0);
await browser.close();
