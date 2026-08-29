/* Look at the watchlist. Throwaway: `node tools/_wlshot.mjs <out.png> [width] [url]` */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'wl.png';
const width = Number(process.argv[3] ?? 520);
const URL = process.argv[4] ?? 'http://localhost:8098/';
const TABS_KEY = 'orderflow.tabs.v2';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const phone = process.env.PHONE === '1';
const page = await (await browser.newContext({
  viewport: { width, height: phone ? 844 : 900 },
  deviceScaleFactor: 2,
  hasTouch: phone,
  isMobile: phone,
  userAgent: phone
    ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
    : undefined,
})).newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('  console:', m.text().slice(0, 200)); });
page.on('pageerror', (e) => console.log('  pageerror:', e.message.slice(0, 200)));

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(([key]) => {
  localStorage.setItem('orderflow.watchlists.v1', JSON.stringify({
    active: 0,
    lists: [{
      name: 'Main',
      rows: [
        { sec: 'sA', name: '' },
        { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse' },
        { venue: 'bybit', symbol: 'ETHUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear' },
        { venue: 'hyperliquid', symbol: 'HYPE-USD', market: 'perp' },
        { venue: 'hyperliquid', symbol: 'PURR-USD', market: 'perp' },
        { sec: 'sB', name: 'Memory' },
        { venue: 'bybit', symbol: 'ZECUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'XMRUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'AAVEUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'XRPUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'BNBUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'SUIUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'AVAXUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'LTCUSDT', market: 'linear' },
        { venue: 'bybit', symbol: 'TRUMPUSDT', market: 'linear' },
        { venue: 'bybit', symbol: '1000PEPEUSDT', market: 'linear' },
      ],
    }],
  }));
  localStorage.removeItem('orderflow.watchlistPrefs.v2');
  localStorage.setItem(key, JSON.stringify({
    tabs: [{
      fresh: true, name: 'View', view: 'watchlist',
      venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null,
    }],
    active: 0,
  }));
}, [TABS_KEY]);
await page.reload({ waitUntil: 'domcontentloaded' });

let fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(500);
}
await fr.waitForSelector('.wl-row:not(.wl-colhead)', { timeout: 20_000 });
await fr.waitForTimeout(9000);   // long enough for the art to be downloaded and picked up
if (process.env.STATES === '1') {
  /* A selection (the row the panel is standing on), a hover, and the filter open. */
  await fr.evaluate(() => {
    const rows = [...document.querySelectorAll('.wl-row:not(.wl-colhead):not(.wl-sec)')];
    rows[2].classList.add('on');
    document.querySelector('.wl-body').focus();
  });
  await page.keyboard.press('u');
  await fr.waitForTimeout(400);
  const r = await fr.locator('.wl-row:not(.wl-colhead):not(.wl-sec)').nth(1).boundingBox();
  await page.mouse.move(r.x + 80, r.y + r.height / 2);
  await fr.waitForTimeout(300);
}
const box = await fr.locator('.wl').boundingBox();
await page.screenshot({ path: out, clip: box });
const stat = await fr.evaluate(() => ({
  rows: document.querySelectorAll('.wl-row:not(.wl-colhead):not(.wl-sec)').length,
  art: document.querySelectorAll('.wl-logo').length,
  dashed: [...document.querySelectorAll('.wl-last')].filter((n) => n.textContent.trim() === '–').length,
}));
console.log(JSON.stringify(stat), '->', out);
await browser.close();
