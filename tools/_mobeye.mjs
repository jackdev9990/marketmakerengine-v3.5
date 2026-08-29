/* EVERY PHONE SURFACE, captured to be LOOKED AT. Not measured - looked at. The audit counts
   boxes; this exists so somebody can see the thing. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const BASE = process.env.BASE || 'http://localhost:8080';
const OUT = process.env.OUT || '_eye';
const ONLY = process.argv.slice(2);
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: findChromium() });

const hub = (p, text) => p.locator('.mobilebar [data-act="more"]').click()
  .then(() => p.waitForTimeout(500))
  .then(() => p.locator('.msheet-row', { hasText: text }).first().click())
  .then(() => p.waitForTimeout(3500));

const SURFACES = {
  chart: null,
  symbol: (p) => hub(p, 'Symbol'),
  symbolSearch: (p) => hub(p, 'Symbol').then(() => p.locator('.ip-search, .search').first().fill('eth')).then(() => p.waitForTimeout(1200)),
  settings: (p) => hub(p, 'Chart settings'),
  settingsFull: (p) => p.evaluate(() => { location.hash = '#settings/va'; }).then(() => p.waitForTimeout(2500)),
  indicators: (p) => p.locator('.mobilebar [data-act="indicators"]').click().then(() => p.waitForTimeout(1400)),
  indicatorSearch: (p) => p.locator('.mobilebar [data-act="indicators"]').click().then(() => p.waitForTimeout(900)).then(() => p.locator('.im-search').fill('vwap')).then(() => p.waitForTimeout(700)),
  indicatorGear: (p) => p.locator('.mobilebar [data-act="indicators"]').click().then(() => p.waitForTimeout(1200)).then(() => p.locator('.im-gear').first().click()).then(() => p.waitForTimeout(1600)),
  alert: (p) => hub(p, 'Price alert'),
  templates: (p) => hub(p, 'Templates'),
  shortcuts: (p) => hub(p, 'Gestures'),
  feedback: (p) => hub(p, 'Send feedback'),
  watchlist: (p) => hub(p, 'Watchlist'),
  wallets: (p) => hub(p, 'Wallets'),
  tpoflow: (p) => hub(p, 'TPO'),
  news: (p) => hub(p, 'News'),
  newsFilters: (p) => hub(p, 'News').then(() => p.locator('.nw-tool').first().click()).then(() => p.waitForTimeout(1200)),
  theme: (p) => p.locator('#themeBtn').click().then(() => p.waitForTimeout(1000)),
  book: (p) => hub(p, 'Order book'),
  bookMenu: (p) => hub(p, 'Order book').then(() => p.locator('.ladder-bar .ctl').last().click()).then(() => p.waitForTimeout(900)),
  liqmap: (p) => hub(p, 'Liquidation map'),
  flows: (p) => hub(p, 'Liquidations feed'),
  flowsFilter: (p) => hub(p, 'Liquidations feed').then(() => p.locator('.fl-fbtn').first().click()).then(() => p.waitForTimeout(900)),
};

for (const [name, drive] of Object.entries(SURFACES)) {
  if (ONLY.length && !ONLY.includes(name)) continue;
  const WID = Number(process.env.WID || 390);
  const ctx = await b.newContext({ viewport: { width: WID, height: Number(process.env.HGT || 844) }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: WID, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 110)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 110)); });
  await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2200);
  if (process.env.THEME) {
    await page.locator('#themeBtn').click();
    await page.waitForTimeout(400);
    await page.locator('.th-preset', { hasText: new RegExp('^' + process.env.THEME + '$') }).first().click().catch(() => {});
    await page.waitForTimeout(700);
    await page.locator('.th-foot .btn').click().catch(() => {});
    await page.waitForTimeout(900);
  }
  try { if (drive) await drive(page); } catch (e) { errs.push('DRIVE ' + String(e).split('\n')[0].slice(0, 80)); }
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(name.padEnd(16), errs.length ? 'ERR ' + errs.slice(0, 2).join(' | ') : 'clean');
  await ctx.close();
}
await b.close();
