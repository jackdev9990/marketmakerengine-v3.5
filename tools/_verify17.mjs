/* VERIFY session 17: one close per tab, picker sheet bounded + internal scroll + flat ground,
   venue-rank sort, tick colour pulse, news text tabs, TPO history loads, liq map renders.
   Screenshots _mrk/s17v-*.png. */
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
  localStorage.setItem('orderflow.favourites.v1', JSON.stringify(['bybit:BTCUSDT', 'hyperliquid:BTC']));
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);
const cdp = await context.newCDPSession(page);
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const tapRow = async (label) => {
  const hit = await page.evaluate((label) => {
    const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => b.textContent.trim().includes(label));
    if (!r) return null;
    r.scrollIntoView({ block: 'center' });
    const g = r.getBoundingClientRect();
    return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
  }, label);
  if (hit) await tap(hit.x, hit.y);
  return !!hit;
};
const vis = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const closeTab = async () => {
  const hit = await page.evaluate(() => {
    const x = document.querySelector('.mtab.on .mtab-x') || document.querySelector('.mtab-x');
    if (!x) return null;
    const g = x.getBoundingClientRect();
    return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
  });
  if (hit) await tap(hit.x, hit.y);
  await page.waitForTimeout(700);
};
const openPlus = async () => { await page.tap('.mtabs-add').catch(() => {}); await page.waitForTimeout(700); };
const pickBTC = async () => {
  const hit = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.iprow')];
    const r = rows.find((b) => /BTC/i.test(b.textContent)) || rows[0];
    if (!r) return null;
    const g = r.getBoundingClientRect();
    return { x: g.x + Math.min(g.width / 2, 120), y: g.y + g.height / 2 };
  });
  if (hit) await tap(hit.x, hit.y);
  return !!hit;
};
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);

/* 1. chooser: the page X is gone; the tab X is the only close */
await openPlus();
await tapRow('New chart');
await page.waitForSelector('.newtab', { timeout: 15000 });
await page.waitForTimeout(600);
const ch = await page.evaluate(() => {
  const vis = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  return {
    closes: [...document.querySelectorAll('.newtab-close')].filter(vis).length,
    tabX: [...document.querySelectorAll('.mtab-x')].filter(vis).length,
  };
});
ok('chooser: page X gone', ch.closes === 0);
ok('chooser: tab X is the one close', ch.tabX === 1);
await page.screenshot({ path: '_mrk/s17v-chooser.png' });

/* 2. web page: page X gone */
const webHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.newtab-mrow')].find((b) => /Web/i.test(b.textContent));
  if (!r) return null;
  r.scrollIntoView({ block: 'center' });
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (webHit) {
  await tap(webHit.x, webHit.y);
  await page.waitForTimeout(1100);
  const w = await page.evaluate(() => {
    const vis = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    return {
      closes: [...document.querySelectorAll('.newtab-close')].filter(vis).length,
    };
  });
  ok('web: page X gone', w.closes === 0);
  await page.screenshot({ path: '_mrk/s17v-web.png' });
}
await closeTab();

/* 3. watchlist: back chevron gone, prices tick with the colour pulse */
await openPlus();
if (await tapRow('Watchlist')) {
  await page.waitForTimeout(4500);
  const wl = await page.evaluate(() => {
    const vis = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const backs = [...document.querySelectorAll('.panel-head .newtab-back')].filter(vis).length;
    const price = document.querySelector('.wlp-price');
    price.classList.remove('flash-up');
    void price.offsetWidth;
    price.classList.add('flash-up');
    const anim = getComputedStyle(price).animationName;
    price.classList.remove('flash-up');
    const rows = [...document.querySelectorAll('.wlp-row')];
    return {
      backs,
      anim,
      prices: rows.map((r) => (r.querySelector('.wlp-price')?.textContent || '').trim()).slice(0, 3),
    };
  });
  ok('watchlist: back chevron gone', wl.backs === 0);
  ok('watchlist: tick animates colour, not a box', wl.anim === 'wlpTickUp');
  ok('watchlist: prices filled', wl.prices.length > 0 && wl.prices.every((p) => p && !/^[–—-]+$/.test(p)));
  await page.screenshot({ path: '_mrk/s17v-watchlist.png' });
}

/* 4. picker: bounded sheet, internal scroll, flat ground, venue rank */
const add = await page.locator('.wlp-addbtn').first().boundingBox();
if (add) {
  await tap(add.x + add.width / 2, add.y + add.height / 2);
  await page.waitForTimeout(1800);
  const pk = await page.evaluate(() => {
    const root = document.querySelector('.ipp-root');
    const list = document.querySelector('.ipp-list');
    if (!root || !list) return { open: false };
    const rr = root.getBoundingClientRect();
    const headBg = getComputedStyle(document.querySelector('.ipp-head')).backgroundColor;
    const tabsBg = getComputedStyle(document.querySelector('.ipp-tabs')).backgroundColor;
    const rootBg = getComputedStyle(root).backgroundColor;
    const sheetBt = getComputedStyle(document.querySelector('.win.sheet')).borderTopWidth;
    list.scrollTop = 400;
    const scrolled = list.scrollTop > 100;
    list.scrollTop = 0;
    const firstVenue = document.querySelector('.iprow .iprow-venue')?.textContent?.trim();
    const venues = [...document.querySelectorAll('.iprow .iprow-venue')].slice(0, 8).map((n) => n.textContent.trim());
    return {
      open: true,
      rootH: Math.round(rr.height),
      vh: window.innerHeight,
      headBg, tabsBg, rootBg, sheetBt,
      scrolled,
      firstVenue, venues,
    };
  });
  console.log('PICKER:', JSON.stringify(pk));
  ok('picker: root bounded to the screen', pk.open && pk.rootH <= pk.vh + 2);
  ok('picker: list scrolls internally', pk.scrolled === true);
  ok('picker: one flat ground (head=tabs=root)', pk.headBg === pk.tabsBg && pk.tabsBg === pk.rootBg);
  ok('picker: no top border line', pk.sheetBt === '0px');
  ok('picker: popular venues first (no Hyperliquid wall)', pk.venues.slice(0, 4).some((v) => /Bybit|Binance/i.test(v)));
  await page.screenshot({ path: '_mrk/s17v-picker.png' });
}
await closeTab();
/* 5. TPO: the door dresses the CURRENT instrument (no picker) - his exact case. Drag left. */
await openPlus();
if (await tapRow('TPO Flow')) {
  await page.waitForTimeout(6500);
  const before = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.name.includes('/api/bars')).length);
  const cv = await page.locator('.stage canvas').first().boundingBox();
  if (cv) {
    for (let i = 0; i < 4; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cv.x + cv.width * 0.25, y: cv.y + cv.height / 2 }] });
      for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cv.x + cv.width * 0.25 + k * 35, y: cv.y + cv.height / 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(650);
    }
  }
  await page.waitForTimeout(2000);
  const tpo = await page.evaluate(() => ({
    after: performance.getEntriesByType('resource').filter((r) => r.name.includes('/api/bars')).length,
    tf: document.querySelector('.mobilebar .stepper .val')?.textContent?.trim(),
    tab: document.querySelector('.mtab.on')?.textContent?.trim()?.slice(0, 24),
  }));
  console.log('TPO:', JSON.stringify({ before, ...tpo }));
  ok('TPO: panning left fetches history', tpo.after > before);
  await page.screenshot({ path: '_mrk/s17v-tpo.png' });
} else ok('TPO: sheet row tapped', false);
await closeTab();

/* 6. Liquidation map: dresses the current instrument too - chart + dock on the phone */
await openPlus();
if (await tapRow('Liquidation map')) {
  await page.waitForTimeout(6500);
  const liq = await page.evaluate(() => {
    const cv = [...document.querySelectorAll('canvas')].map((c) => { const r = c.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }).filter((c) => c.w > 50 && c.h > 50);
    const text = document.body.textContent || '';
    return {
      canvases: cv.length,
      totalTxt: /Total liquidations|Top long|Top short/i.test(text),
      tf: document.querySelector('.mobilebar .stepper .val')?.textContent?.trim(),
      tab: document.querySelector('.mtab.on')?.textContent?.trim()?.slice(0, 24),
    };
  });
  console.log('LIQMAP:', JSON.stringify(liq));
  ok('liq map: a real chart canvas on screen', liq.canvases > 0);
  await page.screenshot({ path: '_mrk/s17v-liqmap.png' });
} else ok('liq: sheet row tapped', false);
await closeTab();

/* 7. news: text tabs, no pills */
await openPlus();
if (await tapRow('News')) {
  await page.waitForTimeout(2500);
  const nw = await page.evaluate(() => {
    const chip = document.querySelector('.nw-chip');
    if (!chip) return { found: false };
    const c = getComputedStyle(chip);
    return { found: true, bg: c.backgroundColor, rad: c.borderRadius, h: Math.round(chip.getBoundingClientRect().height) };
  });
  ok('news: chips are text tabs (no pill box)', nw.found && (nw.bg === 'rgba(0, 0, 0, 0)' || nw.bg === 'transparent'));
  await page.screenshot({ path: '_mrk/s17v-news.png' });
}
await closeTab();

/* 8. TPO model dump: build profile.js's model over the same bars the tab uses */
const modelDump = await page.evaluate(async () => {
  const m = await import('/lib/profile.js');
  const out = [];
  for (const span of [{ from: '2026-09-05', to: '2026-09-08' }]) {
    const r = await fetch('/api/bars?symbol=BTCUSD&venue=bybit&tf=30&tick=80&from=' + span.from + '&to=' + span.to).then((x) => x.json());
    const bars = r.bars || [];
    const model = m.tpo(bars, {
      periodMs: 30 * 60_000, tickSize: 80, ticksPerBar: 1,
      splitBy: 'Session', session: 'Default UTC',
    });
    out.push({
      bars: bars.length,
      firstBar: bars[0] ? new Date(bars[0].timeStart).toISOString().slice(5, 16) : null,
      sessions: model.sessions.map((s) => ({
        key: new Date(s.key).toISOString().slice(5, 10),
        rows: s.rows.length,
        bars: s.barCount,
        firstIdx: s.firstIndex,
      })),
    });
  }
  return out;
});
console.log('TPOMODEL:', JSON.stringify(modelDump));
ok('0 page errors', errs.length === 0);
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await browser.close();
console.log('VERIFY17 DONE');
