/* 21g prod check: the wheel ticks are back.
 * - stub navigator.vibrate BEFORE load and count pulses: a drum drag must fire one per rung
 *   crossing (the Android click-wheel tick), a rung tap must fire the armed-switch pulse.
 * - the rungs must be armed labels (for= + .haptic-switch child), the close-icon mechanism.
 * - the iOS NATIVE tick cannot be measured from a browser; the mechanism is the one the close
 *   buttons already prove on the owner's phone. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
await page.addInitScript(() => {
  window.__buzz = [];
  try {
    Object.defineProperty(navigator, 'vibrate', { value: (p) => { window.__buzz.push(p); return true; }, configurable: true });
  } catch { /* older engine: fall through, the count will say so */ }
});
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
const cdp = await context.newCDPSession(page);
mkdirSync('_mrk', { recursive: true });
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const tapSel = async (sel) => {
  const p = await page.evaluate((sel) => {
    const els = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4; });
    const r = els[0]?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, sel);
  if (!p) throw new Error('tapSel miss: ' + sel);
  await tap(p.x, p.y);
};
/* wake, then open the tick wheel */
await tap(195, 836); await page.waitForTimeout(900);
await tapSel('#tickVal');
await page.waitForTimeout(1600);
/* armed rungs? */
const armed = await page.evaluate(() => {
  const rungs = [...document.querySelectorAll('.wp-item')];
  return {
    rungs: rungs.length,
    labels: rungs.filter((n) => n.tagName === 'LABEL' && n.getAttribute('for')).length,
    switches: document.querySelectorAll('.wp-item .haptic-switch').length,
  };
});
console.log('armed rungs:', JSON.stringify(armed), '(labels == switches == rungs wanted)');
/* DRAG the drum: down through several rungs - each crossing should pulse */
await page.evaluate(() => { window.__buzz = []; });
const view = await page.evaluate(() => {
  const r = document.querySelector('.wp-view').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: view.x, y: view.y }] });
for (let i = 1; i <= 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: view.x, y: view.y - i * 26 }] });
  await page.waitForTimeout(70);
}
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(600);
const dragBuzz = await page.evaluate(() => window.__buzz.length);
console.log('buzzes during a 6-rung drag:', dragBuzz, '(> 0 wanted - the click-wheel tick)');
/* TAP a neighbouring rung: the armed switch should fire its pulse (the close-icon path) */
await page.evaluate(() => { window.__buzz = []; });
const rung = await page.evaluate(() => {
  const rs = [...document.querySelectorAll('.wp-item')];
  const on = rs.findIndex((n) => n.classList.contains('on'));
  const t = rs[(on + 2 + rs.length) % rs.length].getBoundingClientRect();
  return { x: t.left + t.width / 2, y: t.top + t.height / 2 };
});
await tap(rung.x, rung.y);
await page.waitForTimeout(600);
const tapBuzz = await page.evaluate(() => window.__buzz.length);
console.log('buzzes after a rung tap:', tapBuzz, '(> 0 wanted - the armed-switch pulse)');
const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
writeFileSync('_mrk/r21-g1-wheel.png', Buffer.from(cap.data, 'base64'));
console.log('page errors:', errs.length, errs.slice(0, 2));
await browser.close();
