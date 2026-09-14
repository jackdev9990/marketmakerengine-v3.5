/* PROBE 20r: the DOM reaches 80k+.
 * 1. server: the combined book (venue=combined&coin=BTC) must carry asks at/above 80000.
 * 2. phone: + -> DOM -> the ladder mounts with the REACH pill; a tap on it flips domWin.combine
 *    and swaps the stream; a drag then pans up through price. CDP screenshots throughout.
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';

/* ---- 1. the combined book reaches 80k (sample frames for a while - the aggregate builds
        as each venue's tiers land, so the FIRST frame is the shallowest one) ---- */
{
  const res = await fetch(BASE + '/api/dom?venue=combined&coin=BTC', { headers: { accept: 'text/event-stream' } });
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let best = { hi: 0, band: 0, over80: [] };
  const stop = Date.now() + 6000;
  while (Date.now() < stop) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    for (;;) {
      const i = buf.indexOf('data: ');
      if (i < 0) break;
      const j = buf.indexOf('\n', i);
      if (j < 0) { buf = buf.slice(i); break; }
      try {
        const f = JSON.parse(buf.slice(i + 6, j));
        const over = (f.a ?? []).filter((a) => a[0] >= 80000);
        if (f.hi > best.hi) best = { hi: f.hi, band: f.band, over80: over };
      } catch { /* partial */ }
      buf = buf.slice(j);
    }
  }
  await reader.cancel();
  console.log('1 combined book: band', best.band, '| max hi', best.hi, '| asks>=80k', best.over80.length,
    best.over80.slice(-2).map((a) => a[0] + 'x' + Math.round(a[1])));
  console.log('   ' + ((best.band ?? 0) >= 0.05 && best.hi >= 80000 ? 'OK' : 'FAIL'));
}

/* ---- 2. the pill on the phone ---- */
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
let shotN = 0;
const shot = async (name) => {
  const vis = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/s44-20r-${name}.png`, Buffer.from(cap.data, 'base64'));
  shotN++;
  return vis;
};
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const combineStored = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  return s?.domWin?.combine;
});

/* the ?view= query makes the phone chrome build the tab strip on a fresh boot */
await page.goto(BASE + '/chart.html?view=book&symbol=BTCUSD&venue=bybit', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);

/* the + that opens the view sheet - the strip auto-hides, so poll for a real rect and wake it */
let plus = null;
for (let k = 0; k < 12 && !plus; k++) {
  plus = await page.evaluate(() => {
    const b = document.querySelector('.mtabs-add');
    if (!b) return 'missing';
    const r = b.getBoundingClientRect();
    const cs = getComputedStyle(b);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, disp: cs.display, vis: cs.visibility };
  });
  if (plus && plus !== 'missing' && plus.w > 4 && plus.disp === 'flex' && plus.vis === 'visible') break;
  console.log('poll', k, JSON.stringify(plus));
  plus = null;
  await tap(195, 836);   /* wake the chrome (bottom-centre of the 390x844 viewport) */
  await page.waitForTimeout(1000);
}
console.log('+ button:', JSON.stringify(plus));
if (!plus) throw new Error('no + button');
await tap(plus.x, plus.y);
await page.waitForSelector('.msheet', { timeout: 10000 });
await page.waitForTimeout(900);   /* the sheet slides in; read the row once it has landed */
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
console.log('DOM row:', JSON.stringify(domRow));
if (!domRow) throw new Error('no DOM row');
await tap(domRow.x, domRow.y);
/* since 20s the door asks: if the picker appears, answer it with the Bybit BTCUSD row */
const pickerShown = await page.waitForSelector('.ipp-root', { state: 'visible', timeout: 8000 }).then(() => true, () => false);
if (pickerShown) {
  await page.waitForFunction(() => document.querySelectorAll('.ipp-root .iprow').length > 0, null, { timeout: 20000 });
  await page.fill('.ipp-input', 'BTCUSD');
  await page.waitForTimeout(1200);
  const pick = await page.evaluate(() => {
    const r = [...document.querySelectorAll('.ipp-root .iprow')]
      .find((x) => /BTCUSD/i.test(x.textContent) && /bybit/i.test(x.textContent) && /inverse/i.test(x.textContent));
    const b = r?.getBoundingClientRect();
    return b ? { x: b.left + Math.min(80, b.width / 2), y: b.top + b.height / 2 } : null;
  });
  console.log('picker answered (BTCUSD Bybit):', JSON.stringify(pick));
  if (!pick) throw new Error('no BTCUSD bybit row');
  await tap(pick.x, pick.y);
}
await page.waitForSelector('.bookview canvas', { state: 'attached', timeout: 20000 });
await page.waitForTimeout(5000);
const cv = await page.evaluate(() => {
  const c = document.querySelector('.bookview canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { left: r.left, top: r.top, w: r.width, h: r.height };
});
console.log('ladder canvas:', JSON.stringify(cv));
if (!cv) throw new Error('no ladder canvas');
await shot('dom-this');
const under = await page.evaluate(([x, y]) => {
  const e = document.elementFromPoint(x, y);
  return e ? `${e.tagName}.${String(e.className).slice(0, 40)}` : 'none';
}, [cv.left + cv.w * 0.66 - 46, cv.top + 13]);
console.log('element at pill-zone centre:', under);

/* the pill lives at the ladder header's right edge; sweep the band and watch the setting flip */
const before = await combineStored();
let flippedAt = null;
for (const off of [20, 32, 46, 58, 70]) {
  const x = cv.left + cv.w - off;   /* the pill hugs the header's right edge */
  await tap(x, cv.top + 13);
  await page.waitForTimeout(700);
  if (await combineStored() !== before) { flippedAt = off; break; }
}
const after = await combineStored();
console.log('2 pill: combine', JSON.stringify(before), '->', JSON.stringify(after), '| flipped at offset', flippedAt,
  before !== after ? 'OK' : 'FAIL');
await shot('dom-after-sweep');

/* if the pill missed: long-press opens the same ladder menu the right-click does */
if (before === after) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cv.left + 120, y: cv.top + 200 }] });
  await page.waitForTimeout(750);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(600);
  await shot('dom-menu');
  const menuRow = await page.evaluate(() => {
    const leaves = [...document.querySelectorAll('body *')].filter((r) =>
      /all exchanges combined/i.test(r.textContent) && r.children.length <= 2);
    if (!leaves.length) return null;
    const r = leaves[leaves.length - 1].getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  console.log('menu row:', JSON.stringify(menuRow));
  if (menuRow) {
    await tap(menuRow.x, menuRow.y);
    await page.waitForTimeout(2500);
  }
  const viaMenu = await combineStored();
  console.log('3 menu combine:', JSON.stringify(viaMenu), viaMenu === true ? 'OK' : 'FAIL');
}

/* panned up through price: drag the ladder body DOWN (content down = centre up in price) */
for (let k = 0; k < 3; k++) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cv.left + 120, y: cv.top + 180 }] });
  for (let s = 1; s <= 6; s++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cv.left + 120, y: cv.top + 180 + s * 40 }] });
    await page.waitForTimeout(40);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
}
await page.waitForTimeout(800);
await shot('dom-all-panned');
console.log('errors:', errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
console.log('PROBE20R DONE (screenshots:', shotN + ')');

