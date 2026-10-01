/* 21z.51: the new tab goes clean. Two facts to prove on the shell page:
   1. THE DECISION PAGE STANDS THE STATUS BAR DOWN - the chooser (and its instrument step) hides
      footer.statusbar entirely; a real view (News) keeps it; a chart keeps it.
   2. ONE CLOSE PER TAB - the decision page draws no close of its own any more (.newtab-close is
      gone); the strip's cross on the ACTIVE tab is the one close, always visible, and it closes
      the tab (back to the previous chart, bar back up).
   Run against prod as-is, or with LOCALWEB=1 serve the three working-copy files over the live
   app (same MIME contract as the LOCALCSS probes: JS must be application/javascript). */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
const WEB = join(process.cwd(), 'web');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

if (process.env.LOCALWEB === '1') {
  const served = {
    '/chart.html': join(WEB, 'chart.html'),
    '/app.js': join(WEB, 'app.js'),
    '/lib/newtab.js': join(WEB, 'lib', 'newtab.js'),
    '/lib/tabs.js': join(WEB, 'lib', 'tabs.js'),
    '/shell.js': join(WEB, 'shell.js'),
    '/style.css': join(WEB, 'style.css'),
    '/panel.css': join(WEB, 'panel.css'),
  };
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    const f = served[u.pathname];
    if (!f) return route.fallback();
    const type = u.pathname.endsWith('.css') ? 'text/css'
      : u.pathname.endsWith('.html') ? 'text/html' : 'application/javascript';
    route.fulfill({ path: f, contentType: type });
  });
  console.log('LOCALWEB: serving chart.html, app.js, newtab.js, tabs.js, shell.js, style.css, panel.css from the working copy');
}

const frame = () => page.frames().find((f) => /chart\.html/.test(f.url()));
const sbDisplay = () => page.evaluate(() => getComputedStyle(document.querySelector('footer.statusbar')).display);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const row = (label) => frame().locator('.newtab-mrow').filter({ has: frame().locator('.newtab-mlabel', { hasText: new RegExp(`^${label}$`) }) });
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`); if (!ok) fails++; };

await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => {
  const f = [...document.querySelectorAll('iframe')].find((i) => /chart\.html/.test(i.src));
  return !!(f && f.contentDocument && f.contentDocument.querySelector('.tabstrip .tab'));
}, null, { timeout: 90_000 });
await sleep(2500);
check('baseline: bar visible under a chart', (await sbDisplay()) === 'flex', `display=${await sbDisplay()}`);

/* + opens the blank decision tab: bar stands down, no second close, the strip's cross is it */
await frame().evaluate(() => document.querySelector('.tab-add')?.click());
await frame().locator('.newtab-menu').waitFor({ timeout: 15_000 });
await sleep(750);
check('chooser: status bar hidden', (await sbDisplay()) === 'none', `display=${await sbDisplay()}`);
check('chooser: no page close icon', (await frame().locator('.newtab-close').count()) === 0);
check('chooser: no Last used chip', (await frame().locator('.newtab-mlast').count()) === 0);
/* The tooltip says what the tab IS. It used to read the tab's stored instrument - which
   stateToTab stamped onto the fresh record while the chooser was up - so a brand-new tab
   hovered as "BTCUSD · bybit · ...". Wait past a stream tick before reading: the stamp used
   to land right there. */
await sleep(500);
const tip = await frame().evaluate(() => document.querySelector('.tab.on')?.title ?? '');
check('chooser: tab tooltip says it is empty', tip === 'Empty tab - pick a chart or a view', JSON.stringify(tip));
const xinfo = await frame().evaluate(() => {
  const x = document.querySelector('.tab.on .tab-x');
  return x ? { opacity: getComputedStyle(x).opacity } : null;
});
check('chooser: the strip cross is the one close and it shows', !!xinfo && xinfo.opacity === '1', JSON.stringify(xinfo));
await page.screenshot({ path: join(P, 'r21z51-1-chooser.png') });

/* the instrument step (picker over the hint page) keeps the bar down, too */
await row('Chart').click();
await frame().locator('.ip-root').waitFor({ timeout: 15_000 });
await sleep(750);
check('instrument step: status bar hidden', (await sbDisplay()) === 'none', `display=${await sbDisplay()}`);
await page.keyboard.press('Escape');
await frame().locator('.newtab-menu').waitFor({ timeout: 15_000 });

/* the strip's cross closes the decision tab: back to the chart, bar comes back */
await frame().evaluate(() => document.querySelector('.tab.on .tab-x')?.click());
await frame().locator('.newtab').waitFor({ state: 'detached', timeout: 15_000 });
await sleep(750);
check('closed via strip cross: bar visible again', (await sbDisplay()) === 'flex', `display=${await sbDisplay()}`);
await page.screenshot({ path: join(P, 'r21z51-2-back-on-chart.png') });

/* a real view keeps the bar - only the decision flow stands it down */
await frame().evaluate(() => document.querySelector('.tab-add')?.click());
await frame().locator('.newtab-menu').waitFor({ timeout: 15_000 });
await sleep(750);
check('second chooser: bar hidden again', (await sbDisplay()) === 'none', `display=${await sbDisplay()}`);
await row('News').click();
await frame().locator('.newtab .panel-head').first().waitFor({ timeout: 30_000 });
await sleep(750);
check('news view: bar stays for real views', (await sbDisplay()) === 'flex', `display=${await sbDisplay()}`);
await page.screenshot({ path: join(P, 'r21z51-3-news-keeps-bar.png') });

console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
console.log(fails ? `RESULT: ${fails} FAIL` : 'RESULT: all green');
await browser.close();
process.exit(fails || errs.length ? 1 : 0);