/* PROBE 21h: the DOM tape on a LINEAR book reads USD (20y). Seed the old stored default
 * ('Venue'), drive the phone + -> sheet -> DOM -> picker flow, then check the migration
 * flipped the stored unit to USD and shoot the ladder. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/s46-21h-${name}.png`, Buffer.from(cap.data, 'base64'));
};
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

/* the owner's stored state: the old shipped default 'Venue' (linear -> BTC on the tape) */
await page.addInitScript(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  s.domWin = Object.assign(s.domWin || {}, { sizeUnit: 'Venue' });
  localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
});
await page.goto(BASE + '/chart.html?view=book&symbol=BTCUSDT&venue=bybit', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);

let plus = null;
for (let k = 0; k < 12 && !plus; k++) {
  plus = await page.evaluate(() => {
    const b = document.querySelector('.mtabs-add');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const cs = getComputedStyle(b);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, disp: cs.display, vis: cs.visibility };
  });
  if (plus && plus !== 'missing' && plus.w > 4 && plus.disp === 'flex' && plus.vis === 'visible') break;
  plus = null;
  await tap(195, 836);
  await page.waitForTimeout(1000);
}
if (!plus) throw new Error('no + button');
await tap(plus.x, plus.y);
await page.waitForSelector('.msheet', { timeout: 10000 });
await page.waitForTimeout(900);
const domRow = await page.evaluate(() => {
  const leaves = [...document.querySelectorAll('.msheet *')].filter((r) => r.textContent.trim() === 'DOM');
  if (!leaves.length) return null;
  let n = leaves[leaves.length - 1];
  for (let k = 0; k < 5 && n.parentElement; k++) {
    n = n.parentElement;
    if (n.getBoundingClientRect().height >= 34) break;
  }
  const r = n.getBoundingClientRect();
  return r.height > 20 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
});
if (!domRow) throw new Error('no DOM row');
await tap(domRow.x, domRow.y);
const pickerShown = await page.waitForSelector('.ipp-root', { state: 'visible', timeout: 8000 }).then(() => true, () => false);
if (pickerShown) {
  await page.waitForFunction(() => document.querySelectorAll('.ipp-root .iprow').length > 0, null, { timeout: 20000 });
  await page.fill('.ipp-input', 'BTCUSDT');
  await page.waitForTimeout(1200);
  const pick = await page.evaluate(() => {
    const r = [...document.querySelectorAll('.ipp-root .iprow')]
      .find((x) => /BTCUSDT/i.test(x.textContent) && /bybit/i.test(x.textContent));
    const b = r?.getBoundingClientRect();
    return b ? { x: b.left + Math.min(80, b.width / 2), y: b.top + b.height / 2 } : null;
  });
  if (!pick) throw new Error('no BTCUSDT bybit row');
  await tap(pick.x, pick.y);
}
await page.waitForSelector('.bookview canvas', { state: 'attached', timeout: 20000 });
await page.waitForTimeout(6000);
const unit = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return { stored: s?.domWin?.sizeUnit, migrated: localStorage.getItem('orderflow.dom.unitDefault20y') };
});
console.log('stored unit after ladder mount:', JSON.stringify(unit));
const usdOk = unit.stored === 'USD' && unit.migrated === '1';
console.log(usdOk ? 'UNIT USD OK' : 'UNIT FAIL');
await shot('ladder-linear');
console.log('errors:', errs.length, errs.slice(0, 3));
console.log('PROBE21H ' + (usdOk && errs.length === 0 ? 'DONE' : 'CHECK'));
await browser.close();
