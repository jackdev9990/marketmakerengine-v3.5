/* Shoot the SAME surfaces against an older revision's stylesheets.
 *
 *   node tools/_btnbefore.mjs OUTDIR <rev> [appearance]
 *
 * A before/after built from two screenshots taken days apart compares everything that changed in
 * between. This serves web/*.css out of one git revision while the running server serves today's
 * markup, so the only difference in the pair is the stylesheet being tested.
 */
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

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

const OUT = process.argv[2];
const REV = process.argv[3] ?? 'HEAD~1';
const APP = process.argv[4] ?? 'tv';
mkdirSync(OUT, { recursive: true });

const at = (path) => {
  try { return execFileSync('git', ['show', `${REV}:${path}`], { encoding: 'utf8', maxBuffer: 1 << 26 }); }
  catch { return null; }
};

const browser = await chromium.launch({ executablePath: findChromium() });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));

/* Every stylesheet comes from the revision; anything it did not have then 404s, which is exactly
   what the browser saw then. */
/* The dev server appends `?v=dev`, so a `*.css` glob matches nothing. Match the PATH. */
await ctx.route((url) => url.pathname.endsWith('.css'), async (route) => {
  const name = new URL(route.request().url()).pathname.replace(/^\//, '');
  const body = at(`web/${name}`);
  if (body === null) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body });
});

await page.goto(process.env.LC_ORIGIN ?? 'http://localhost:8080', { waitUntil: 'domcontentloaded' });
await page.evaluate(([k, a]) => {
  localStorage.setItem(k, JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null }], active: 0 }));
  const NAME = { tv: 'TradingView', familiar: 'Familiar', own: 'Own identity' };
  localStorage.setItem('orderflow.appearance.v1', NAME[a] ?? 'TradingView');
  localStorage.setItem('orderflow.appearance.attr', a === 'own' ? 'own' : a);
}, ['orderflow.tabs.v2', APP]);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);

const f = page.frameLocator('iframe[src*="chart.html"]');
await f.locator('.bar').first().screenshot({ path: join(OUT, 'bar.png') });
await f.locator('#settingsBtn').click();
await page.waitForTimeout(2500);
await f.locator('.win').first().screenshot({ path: join(OUT, 'settings.png') }).catch(() => {});
await page.keyboard.press('Escape');
await page.waitForTimeout(600);
await f.locator('#themeBtn').click();
await page.waitForTimeout(1800);
await f.locator('.win').first().screenshot({ path: join(OUT, 'theme.png') }).catch(() => {});
console.log(REV, APP, errs.length ? `PAGEERROR ${errs[0]}` : 'clean');
await browser.close();
