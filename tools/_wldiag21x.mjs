/* 21x watchlist live diagnosis on PROD: why do the delete plates sit open and the columns
 * collapse? Measure computed styles, the stylesheet rules that set display on .wl-row,
 * header-right-edge vs cell-right-edge alignment, and the .wl-in/.wl-del geometry. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.env.URL ?? 'https://app.liquiditycharts.xyz/';
const TABS_KEY = 'orderflow.tabs.v2';
const OUT = join(process.cwd(), process.env.OUT || '_mrk/21x-wldiag');
mkdirSync(OUT, { recursive: true });

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await (await browser.newContext({ viewport: { width: 1680, height: 1050 } })).newPage();
page.on('pageerror', (e) => console.log('pageerror:', String(e).slice(0, 160)));

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(([key]) => {
  localStorage.removeItem('orderflow.watchlist.v1');
  localStorage.removeItem('orderflow.watchlistPrefs.v2');
  localStorage.setItem('orderflow.watchlists.v1', JSON.stringify({
    active: 0,
    lists: [{ name: 'Main', rows: [
      { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse' },
      { venue: 'bybit', symbol: 'ETHUSDT', market: 'linear' },
      { venue: 'bybit', symbol: 'SOLUSDT', market: 'linear' },
      { sec: 'sTest', name: 'Second' },
      { venue: 'hyperliquid', symbol: 'HYPE-USD', market: 'perp' },
    ] }],
  }));
  localStorage.setItem(key, JSON.stringify({
    tabs: [{ fresh: true, name: 'View', view: 'watchlist',
      venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null }],
    active: 0,
  }));
}, [TABS_KEY]);
await page.reload({ waitUntil: 'domcontentloaded' });

let fr = null;
for (let i = 0; i < 30 && !fr; i++) {
  fr = page.frames().find((f) => f.url().includes('chart.html'));
  if (!fr) await page.waitForTimeout(600);
}
if (!fr) { console.log('FAIL: no chart frame'); await browser.close(); process.exit(1); }
await fr.waitForSelector('.wl-row', { timeout: 20_000 });
await fr.waitForTimeout(3000);

const diag = await fr.evaluate(() => {
  const pick = (sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const cs = getComputedStyle(n);
    const r = n.getBoundingClientRect();
    return {
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      display: cs.display, position: cs.position, width: cs.width,
      transform: cs.transform, flexDir: cs.flexDirection, boxSizing: cs.boxSizing,
    };
  };
  /* Every rule anywhere that touches display on .wl-row / .wl-colhead */
  const rules = [];
  for (const sheet of document.styleSheets) {
    let list; try { list = sheet.cssRules; } catch { continue; }
    const walk = (rs) => {
      for (const r of rs) {
        if (r.cssRules) { walk(r.cssRules); continue; }
        if (r.selectorText && r.style && /(^|[\s,])(\.wl-row|\.wl-colhead)\b/.test(r.selectorText)) {
          const d = r.style.display || r.style.flex;
          if (d) rules.push({ sel: r.selectorText.slice(0, 90), display: d,
            src: (sheet.href || 'inline').split('/').pop() });
        }
      }
    };
    walk(list);
  }
  const head = document.querySelector('.wl-colhead');
  const row = document.querySelector('.wl-row:not(.wl-colhead):not(.wl-sec)');
  const align = [];
  if (head && row) {
    for (const cls of ['wl-sym', 'wl-last', 'wl-chg', 'wl-pct', 'wl-spark', 'wl-vol']) {
      const h = head.querySelector('.' + cls);
      const c = row.querySelector('.' + cls);
      align.push({ cls,
        headRight: h ? Math.round(h.getBoundingClientRect().right) : null,
        cellRight: c ? Math.round(c.getBoundingClientRect().right) : null });
    }
  }
  const rows = [...document.querySelectorAll('.wl-row:not(.wl-colhead)')].slice(0, 3).map((n) => {
    const r = n.getBoundingClientRect();
    const inn = n.querySelector('.wl-in');
    const ir = inn ? inn.getBoundingClientRect() : null;
    const del = n.querySelector('.wl-del');
    const dr = del ? del.getBoundingClientRect() : null;
    return { rowW: Math.round(r.width), inX: ir ? Math.round(ir.x) : null,
      inW: ir ? Math.round(ir.width) : null,
      delX: dr ? Math.round(dr.x) : null, delW: dr ? Math.round(dr.width) : null,
      delVisible: del ? getComputedStyle(del).display !== 'none' : false };
  });
  return {
    row: pick('.wl-row:not(.wl-colhead)'), inner: pick('.wl-in'),
    del: pick('.wl-del'), colhead: pick('.wl-colhead'),
    rules, align, rows,
    sheets: [...document.styleSheets].map((s) => (s.href || 'inline').split('/').pop()).filter((h) => /wl|panel|mobile|polish|touch|style/.test(h)),
  };
});
console.log(JSON.stringify(diag, null, 1));

const panel = await fr.evaluate(() => {
  const n = document.querySelector('.wl');
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return { x: Math.max(0, r.x - 2), y: Math.max(0, r.y - 2),
    width: Math.min(r.width + 4, 1680), height: Math.min(r.height + 4, 1050) };
});
if (panel) await page.screenshot({ path: join(OUT, 'wl-diag.png'), clip: panel });
console.log('shot ->', join(OUT, 'wl-diag.png'));
await browser.close();
