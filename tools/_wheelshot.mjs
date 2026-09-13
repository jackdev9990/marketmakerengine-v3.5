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
  /* A returning reader already holds the art index (logo-cache hydrates it synchronously) - the
     common case the wheel must paint in its first frame. */
  localStorage.setItem('orderflow.logoart.v1', JSON.stringify({ t: Date.now(), have: ['BTC', 'ETH', 'SOL', 'XRP'] }));
  /* THE DRUM IS THE WATCHLIST: a returning reader with three saved pairs - the wheel shows
     exactly these, in saved order, and nothing else (no catalogue fallback any more). */
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSDT', 'bybit:ETHUSDT', 'bybit:SOLUSDT']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => console.log('boot timeout'));
await page.waitForTimeout(4000);
/* THE GLUED TRIPLE: sym + tf + tick pinned in .mb-start, never scroll; the strip to their right does. */
console.log('bar pin:', JSON.stringify(await page.evaluate(() => {
  const start = document.querySelector('.mobilebar .mb-start');
  return {
    symPinned: !!start?.querySelector('#symBtn'),
    tfPinned: !!start?.querySelector('#tfBtn'),
    stepperPinned: !!start?.querySelector('.stepper'),
    strip: [...document.querySelectorAll('#mbScroll > *')].map((n) => n.dataset.act || n.className),
  };
})));
{
  const before = await page.locator('#symBtn').boundingBox();
  await page.evaluate(() => { document.getElementById('mbScroll').scrollLeft = 80; });
  await page.waitForTimeout(300);
  const after = await page.locator('#symBtn').boundingBox();
  console.log('glued check (strip moved 80, chip stayed):',
    JSON.stringify({ chipMoved: Math.abs(after.x - before.x) > 1, scrollLeft: await page.evaluate(() => document.getElementById('mbScroll').scrollLeft) }));
  await page.evaluate(() => { document.getElementById('mbScroll').scrollLeft = 0; });
}
mkdirSync('_mrk', { recursive: true });

const centre = () => page.evaluate(() => {
  /* The row's own text only - the logo mark's initials are a separate node now. */
  const n = document.querySelector('.wp-item.on');
  if (!n) return null;
  return [...n.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join('') || n.textContent;
});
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

/* THE CHIP IS THE DOOR (gesture-bound wheel): a plain tap opens nothing - the wheel is born of
   the SCROLL on the chip, lives while the gesture lives, and fades itself out once the drum
   comes to rest after the release. */
const tb = await page.locator('#tfBtn').boundingBox();
const cx = tb.x + tb.width / 2, cy = tb.y + tb.height / 2;

/* chip flick: the wheel opens mid-gesture, spins, and the release coasts into a settle */
await touchFlick(cx, cy, cy - 160, 110, 0);
await page.waitForTimeout(350);          /* mid-coast - the wheel is up, the mini with it */
console.log('open during gesture+coast:', await open(), '| centred:', await centre());
await page.screenshot({ path: '_mrk/wheel-01-period.png' });
await page.waitForFunction(() => !document.querySelector('.wp-back'), null, { timeout: 6000 });
console.log('faded itself after the drum rested:', !(await open()),
  '| tfBtn label:', await page.evaluate(() => document.querySelector('#tfBtn')?.textContent.trim()),
  '| chip mini drum:', await page.evaluate(() => document.querySelector('.wp-mini span.c')?.textContent ?? 'NONE'));

/* slow short drag on the chip (no flick velocity) - must still snap to a valid row, never stop
   between; read the gap while the wheel is still up, just before its own fade */
await touchFlick(cx, cy, cy - 60, 400, 0);
await page.waitForTimeout(220);          /* 20i: rest lands ~90ms after the lift - measure before the ~440ms fade */
const snapped = await page.evaluate(() => {
  const on = document.querySelector('.wp-item.on');
  const cursor = document.querySelector('.wp-cursor');
  if (!on || !cursor) return { gap: -1, value: 'WHEEL GONE' };
  const c = cursor.getBoundingClientRect();
  const r = on.getBoundingClientRect();
  return { gap: Math.abs((r.top + r.height / 2) - (c.top + c.height / 2)), value: on.textContent };
});
console.log('snap check (centre gap px):', JSON.stringify(snapped));
await page.waitForFunction(() => !document.querySelector('.wp-back'), null, { timeout: 6000 });

/* the symbol wheel, same grammar */
const sb = await page.locator('#symBtn').boundingBox();
const sx = sb.x + sb.width / 2, sy = sb.y + sb.height / 2;
await touchFlick(sx, sy, sy - 100, 150, 0);
await page.waitForTimeout(150);   /* 20i: the wheel fades ~440ms after the lift - click while it lives */
console.log('symbol open after chip scroll:', await open(),
  '| unique rows (saved pairs):', await page.evaluate(() => new Set([...document.querySelectorAll('.wp-item')].map((n) => n.textContent)).size),
  '| strip rows:', await page.evaluate(() => document.querySelectorAll('.wp-item').length),
  '| pair marks:', await page.evaluate(() => document.querySelectorAll('.wp-item .ip-mark').length),
  '| marks with art:', await page.evaluate(() => document.querySelectorAll('.wp-item .ip-logo').length));

/* pick the row one step down: tap an item below centre, let it snap, check the ticker */
console.log('art after first ask:', await page.evaluate(() => document.querySelectorAll('.wp-item .ip-logo').length));
await page.evaluate(() => {
  const items = [...document.querySelectorAll('.wp-item')];
  const on = items.findIndex((n) => n.classList.contains('on'));
  (items[on + 1] || items[0])?.click();   /* 20i: the tap path is a real click on the label */
});
await page.waitForTimeout(260);          /* 20i: the glide rests ~90ms; measure before the fade */
console.log('symbol wheel centred after tap-pick:', await centre());
await page.screenshot({ path: '_mrk/wheel-03-symbol.png' });
await page.waitForFunction(() => !document.querySelector('.wp-back'), null, { timeout: 6000 });
console.log('picked symbol applied + wheel gone:',
  await page.evaluate(() => document.querySelector('#symBtn .tk-base')?.textContent), !(await open()));

console.log('page errors:', errs.length, errs.slice(0, 5));

/* THE EMPTY WATCHLIST (owner's rule): nothing saved = an EMPTY drum - one dim hint rung, the
   "All instruments..." door still under it, and the chip never wears the hint. */
{
  const ctx2 = await browser.newContext({ ...devices['iPhone 13'] });
  const p2 = await ctx2.newPage();
  const errs2 = [];
  p2.on('pageerror', (e) => errs2.push(String(e)));
  await p2.addInitScript(() => {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true }], active: 0 }));
  });
  await p2.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
  await p2.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await p2.waitForTimeout(2500);
  const cdp2 = await ctx2.newCDPSession(p2);
  const sb2 = await p2.locator('#symBtn').boundingBox();
  await cdp2.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sb2.x + sb2.width / 2, y: sb2.y + sb2.height / 2 }] });
  for (let i = 1; i <= 5; i++) { await cdp2.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sb2.x + sb2.width / 2, y: sb2.y + sb2.height / 2 - i * 9 }] }); await p2.waitForTimeout(20); }
  await cdp2.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p2.waitForTimeout(250);            /* 20i: measure while the transient wheel is still up */
  console.log('empty watchlist drum:', JSON.stringify(await p2.evaluate(() => ({
    open: !!document.querySelector('.wp-back:not(.wp-out)'),
    rungs: document.querySelectorAll('.wp-item').length,
    hint: document.querySelector('.wp-item.wp-hint')?.textContent?.trim() ?? null,
    door: document.querySelector('.wp-browse')?.textContent?.trim() ?? null,
    chipUnchanged: document.querySelector('#symBtn .tk-base')?.textContent,
    mini: !!document.querySelector('.wp-mini'),
  }))));
  await p2.screenshot({ path: '_mrk/wheel-04-empty.png' });
  console.log('empty-case page errors:', errs2.length, errs2.slice(0, 3));
  await ctx2.close();
}

await browser.close();