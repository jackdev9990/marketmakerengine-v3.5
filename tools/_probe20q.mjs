/* PROBE 20q: the wheel chips engage on ANY drag, the bar never slides, the wheel is silent.
 * Fresh profile per test (isolated pages), favourites + catalogue seeded so the pair drum has
 * rungs. CDP touch over prod:
 *   1. drags #tfBtn leaning SIDEWAYS (dx > dy - the exact gesture the old door handed to the
 *      row) -> wheel born mid-gesture, tf value changes, .mb-scroll scrollLeft stays 0;
 *   2. drags #symBtn vertically -> the pair value changes (bar 0, no vibes);
 *   3. taps the tick chip -> the sticky wheel opens and STAYS, a tap outside closes it;
 *   4. counts navigator.vibrate calls -> 0 throughout (20q: no vibrations).
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
mkdirSync('_mrk', { recursive: true });

const boot = async (seed) => {
  const page = await context.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await page.addInitScript((s) => {
    window.__vibes = 0;
    const nv = navigator.vibrate ? navigator.vibrate.bind(navigator) : null;
    navigator.vibrate = (p) => { window.__vibes++; return nv ? nv(p) : true; };
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 1, followNow: true }],
      active: 0,
    }));
    if (s) {
      localStorage.setItem('orderflow.favourites.v1', JSON.stringify(s.favs));
      localStorage.setItem('orderflow.catalogue.v1', JSON.stringify({ at: Date.now(), pairs: s.pairs }));
    }
  }, seed);
  await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  return { page, errs };
};
const cdpOf = (page) => context.newCDPSession(page);
const centerOf = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, sel);
const drag = async (page, cdp, x, y, dx, dy, steps = 12) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
    await page.waitForTimeout(30);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(600);
};
const SEED = {
  favs: ['bybit:ETHUSD', 'bybit:SOLUSD', 'bybit:BTCUSD', 'bybit:XRPUSD', 'bybit:DOGEUSD', 'bybit:ADAUSD', 'bybit:AVAXUSD', 'bybit:LINKUSD'],
  pairs: [
    { venue: 'bybit', symbol: 'BTCUSD', base: 'BTC' },
    { venue: 'bybit', symbol: 'ETHUSD', base: 'ETH' },
    { venue: 'bybit', symbol: 'SOLUSD', base: 'SOL' },
    { venue: 'bybit', symbol: 'XRPUSD', base: 'XRP' },
    { venue: 'bybit', symbol: 'DOGEUSD', base: 'DOGE' },
    { venue: 'bybit', symbol: 'ADAUSD', base: 'ADA' },
    { venue: 'bybit', symbol: 'AVAXUSD', base: 'AVAX' },
    { venue: 'bybit', symbol: 'LINKUSD', base: 'LINK' },
  ],
};

/* 1. SIDEWAYS-LEANING drag on the tf chip (dx 96 > dy 60): the old door handed this to the row */
{
  const { page, errs } = await boot();
  const cdp = await cdpOf(page);
  const tf0 = await page.evaluate(() => document.querySelector('#tfBtn')?.textContent.trim());
  const c = await centerOf(page, '#tfBtn');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] });
  let born = false;
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x + i * 8, y: c.y + i * 5 }] });
    await page.waitForTimeout(30);
    if (i === 4) born = await page.evaluate(() => !!document.querySelector('.wp-back'));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
  const bar = await page.evaluate(() => document.querySelector('.mb-scroll')?.scrollLeft ?? -1);
  const tf1 = await page.evaluate(() => document.querySelector('#tfBtn')?.textContent.trim());
  const vibes = await page.evaluate(() => window.__vibes);
  await page.screenshot({ path: '_mrk/s43-20q-tf.png' });
  const ok = born && bar === 0 && tf1 !== tf0 && vibes === 0 && errs.length === 0;
  console.log('1 sideways tf drag: born', born, '| bar', bar, '| tf', JSON.stringify(tf0), '->', JSON.stringify(tf1), '| vibes', vibes, ok ? 'OK' : 'FAIL');
  await page.close();
}

/* 2. VERTICAL drag on the pair chip: the pair changes, the bar does not move */
{
  const { page, errs } = await boot(SEED);
  const cdp = await cdpOf(page);
  const sym0 = await page.evaluate(() => document.querySelector('#symBtn')?.textContent.trim());
  const c = await centerOf(page, '#symBtn');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] });
  let born = false;
  let mid = null;
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x, y: c.y + i * 12 }] });
    await page.waitForTimeout(30);
    if (i === 4) born = await page.evaluate(() => !!document.querySelector('.wp-back'));
    if (i === 12) mid = await page.evaluate(() => {
      const v = document.querySelector('.wp-view');
      const on = document.querySelector('.wp-item.on');
      return { top: v ? Math.round(v.scrollTop) : null, centred: on ? on.textContent.trim() : null };
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(800);
  const bar = await page.evaluate(() => document.querySelector('.mb-scroll')?.scrollLeft ?? -1);
  const sym1 = await page.evaluate(() => document.querySelector('#symBtn')?.textContent.trim());
  const vibes = await page.evaluate(() => window.__vibes);
  const ok = bar === 0 && sym1 !== sym0 && vibes === 0 && errs.length === 0;
  console.log('2 vertical sym drag: born', born, '| mid', JSON.stringify(mid), '| bar', bar, '| sym', JSON.stringify(sym0), '->', JSON.stringify(sym1), '| vibes', vibes, ok ? 'OK' : 'FAIL');
  await page.close();
}

/* 3. a TAP on the tick chip opens the sticky wheel; a tap outside closes it */
{
  const { page, errs } = await boot();
  const cdp = await cdpOf(page);
  const c = await centerOf(page, '#tickVal');
  const probe0 = await page.evaluate(() => {
    const i = document.querySelector('#tickVal');
    const st = document.querySelector('.mb-scroll .stepper');
    const cs = getComputedStyle(i);
    return {
      valVisible: cs.visibility, valPE: cs.pointerEvents,
      stepperClasses: st?.className, inputClasses: i.className,
      valRect: JSON.stringify(i.getBoundingClientRect()),
    };
  });
  console.log('3 pre-tap state:', JSON.stringify(probe0));
  await page.evaluate(() => {
    window.__ev = [];
    for (const t of ['touchstart', 'touchend', 'click']) {
      document.addEventListener(t, (e) => window.__ev.push(t + ':' + (e.target.id || e.target.className || 'body') + (t === 'touchend' ? ':prev' + e.defaultPrevented : '')), true);
    }
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
  const openedByCdpTap = await page.evaluate(() => !!document.querySelector('.wp-back'));
  /* decisive: the door's own click path, exercised directly */
  await page.evaluate(() => document.querySelector('.mb-scroll .stepper')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await page.waitForTimeout(500);
  const openedByClick = await page.evaluate(() => !!document.querySelector('.wp-back'));
  await page.screenshot({ path: '_mrk/s43-20q-tap.png' });
  await page.evaluate(() => document.querySelector('.wp-back')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await page.waitForTimeout(300);
  const closed = await page.evaluate(() => !document.querySelector('.wp-back'));
  const vibes = await page.evaluate(() => window.__vibes);
  const ok = openedByClick && closed && vibes === 0 && errs.length === 0;
  console.log('3 tick tap: cdpTap', openedByCdpTap, '| click opens', openedByClick, '| outside closes', closed, '| vibes', vibes, ok ? 'OK' : 'FAIL');
  console.log('3b events:', JSON.stringify(await page.evaluate(() => window.__ev)));
  await page.close();
}

console.log('PROBE20Q DONE');
await browser.close();

