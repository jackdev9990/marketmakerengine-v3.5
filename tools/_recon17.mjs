/* RECON session 17: + sheet, chooser closes, Web, Wallets, Liquidation map, TPO history,
   picker strip/hairline, New chart delay. Screenshots into _mrk/s17-*.png. */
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
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 120)); });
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
const tapRow = async (label, scope = '.msheet') => {
  const hit = await page.evaluate(({ label, scope }) => {
    const rows = [...document.querySelectorAll(scope + ' .msheet-row')];
    const r = rows.find((b) => b.textContent.trim().includes(label));
    if (!r) return null;
    r.scrollIntoView({ block: 'center' });
    const g = r.getBoundingClientRect();
    return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
  }, { label, scope });
  if (hit) await tap(hit.x, hit.y);
  return !!hit;
};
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

/* 1. the + sheet */
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(800);
await page.screenshot({ path: '_mrk/s17-open-sheet.png' });
const sheet = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('.msheet .msheet-row')].map((r) => r.textContent.trim().slice(0, 24)),
}));
console.log('SHEET:', JSON.stringify(sheet));

/* 2. New chart -> the chooser; time it; count close icons */
const t0 = Date.now();
await tapRow('New chart');
await page.waitForSelector('.newtab', { timeout: 15000 });
const chooserMs = Date.now() - t0;
await page.waitForTimeout(600);
const chooser = await page.evaluate(() => {
  const vis = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const nc = [...document.querySelectorAll('.newtab-close')].filter(vis);
  return {
    closes: nc.length,
    closeRect: nc[0] ? (r => ({ x: Math.round(r.x), y: Math.round(r.y) }))(nc[0].getBoundingClientRect()) : null,
    groups: [...document.querySelectorAll('.newtab-mgroup')].map((g) => g.textContent.trim()),
    rows: document.querySelectorAll('.newtab-mrow').length,
    tabX: [...document.querySelectorAll('.mtab-x')].filter(vis).length,
  };
});
chooser.chooserMs = chooserMs;
console.log('CHOOSER:', JSON.stringify(chooser));
await page.screenshot({ path: '_mrk/s17-chooser.png' });
/* 3. Web from the chooser */
const webHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.newtab-mrow')].find((b) => /Web/i.test(b.textContent));
  if (!r) return null;
  r.scrollIntoView({ block: 'center' });
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (webHit) {
  await tap(webHit.x, webHit.y);
  await page.waitForTimeout(1200);
  const web = await page.evaluate(() => {
    const vis = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    return {
      closes: [...document.querySelectorAll('.newtab-close')].filter(vis).length,
      backs: [...document.querySelectorAll('.newtab-back')].filter(vis).length,
      tabX: [...document.querySelectorAll('.mtab-x')].filter(vis).length,
    };
  });
  console.log('WEB:', JSON.stringify(web));
  await page.screenshot({ path: '_mrk/s17-web.png' });
}
await closeTab();

/* 4. Wallets from the + sheet */
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(700);
if (await tapRow('Wallets')) {
  await page.waitForTimeout(3000);
  const w = await page.evaluate(() => {
    const host = document.querySelector('.newtab');
    return {
      tiles: host.querySelectorAll('[class*="tile"]').length,
      tables: host.querySelectorAll('table').length,
      rows: host.querySelectorAll('tr').length,
      text: (host.textContent || '').slice(0, 130),
      empty: !!host.querySelector('.lstate'),
    };
  });
  console.log('WALLETS:', JSON.stringify(w));
  await page.screenshot({ path: '_mrk/s17-wallets.png' });
}
await closeTab();

/* 5. Liquidation map: + -> row -> picker -> BTC -> inspect */
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(700);
if (await tapRow('Liquidation map')) {
  await page.waitForTimeout(2500);
  const pick = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.iprow')];
    const r = rows.find((b) => /BTC/i.test(b.textContent)) || rows[0];
    if (!r) return null;
    const g = r.getBoundingClientRect();
    return { x: g.x + Math.min(g.width / 2, 120), y: g.y + g.height / 2 };
  });
  if (pick) {
    await tap(pick.x, pick.y);
    await page.waitForTimeout(6000);
    const liq = await page.evaluate(() => {
      const cv = [...document.querySelectorAll('canvas')].map((c) => { const r = c.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }).filter((c) => c.w > 50);
      const text = document.body.textContent || '';
      const liqEls = [...new Set([...document.querySelectorAll('body [class*="liq"]')].map((n) => n.className.toString().slice(0, 36)))].slice(0, 10);
      return {
        canvases: cv,
        totalTxt: /Total liquidations|Top long|Top short/i.test(text),
        liqEls,
        tf: document.querySelector('.mobilebar .stepper .val')?.textContent?.trim(),
      };
    });
    console.log('LIQMAP:', JSON.stringify(liq));
    await page.screenshot({ path: '_mrk/s17-liqmap.png' });
  }
}
await closeTab();
/* 6. TPO Flow: + -> row -> picker -> BTC -> drag left -> did bars load? */
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(700);
if (await tapRow('TPO Flow')) {
  await page.waitForTimeout(2500);
  const pick = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.iprow')];
    const r = rows.find((b) => /BTC/i.test(b.textContent)) || rows[0];
    if (!r) return null;
    const g = r.getBoundingClientRect();
    return { x: g.x + Math.min(g.width / 2, 120), y: g.y + g.height / 2 };
  });
  if (pick) {
    await tap(pick.x, pick.y);
    await page.waitForTimeout(7000);
    const barsBefore = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.name.includes('/api/bars')).length);
    const cv = await page.locator('.stage canvas').first().boundingBox();
    if (cv) {
      for (let i = 0; i < 3; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cv.x + cv.width * 0.3, y: cv.y + cv.height / 2 }] });
        for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cv.x + cv.width * 0.3 + k * 30, y: cv.y + cv.height / 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(700);
      }
    }
    await page.waitForTimeout(1500);
    const tpo = await page.evaluate(() => ({
      barsReqs: performance.getEntriesByType('resource').filter((r) => r.name.includes('/api/bars')).length,
      bigReqs: performance.getEntriesByType('resource').filter((r) => r.name.includes('/api/bigtrades')).length,
      note: (document.querySelector('[class*="note"]')?.textContent || '').slice(0, 90),
    }));
    console.log('TPO:', JSON.stringify({ barsBefore, ...tpo }));
    await page.screenshot({ path: '_mrk/s17-tpo.png' });
  }
}
await closeTab();

/* 7. picker strip/hairline: watchlist -> + -> picker */
await page.tap('.mtabs-add').catch(() => {});
await page.waitForTimeout(700);
if (await tapRow('Watchlist')) {
  await page.waitForTimeout(1500);
  const add = await page.locator('.wlp-addbtn').first().boundingBox();
  if (add) {
    await tap(add.x + add.width / 2, add.y + add.height / 2);
    await page.waitForTimeout(1600);
    const strip = await page.evaluate(() => {
      const cs = (sel) => {
        const n = document.querySelector(sel);
        if (!n) return null;
        const c = getComputedStyle(n);
        const r = n.getBoundingClientRect();
        return { bg: c.backgroundColor, bt: c.borderTopWidth + ' ' + c.borderTopColor, bb: c.borderBottomWidth + ' ' + c.borderBottomColor, top: Math.round(r.top), h: Math.round(r.height) };
      };
      const win = document.querySelector('.win.sheet');
      return {
        win: win ? { bg: getComputedStyle(win).backgroundColor, bt: getComputedStyle(win).borderTopWidth, rad: getComputedStyle(win).borderTopLeftRadius, pad: getComputedStyle(win).paddingTop } : null,
        head: cs('.ipp-head'),
        tabs: cs('.ipp-tabs'),
        root: cs('.ipp-root'),
        safeTop: (window.visualViewport ? 0 : 0),
      };
    });
    console.log('STRIP:', JSON.stringify(strip));
    await page.screenshot({ path: '_mrk/s17-picker-strip.png' });
  }
}

console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await browser.close();
console.log('RECON17 DONE');
