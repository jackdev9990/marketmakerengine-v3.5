/* One phone surface, shot at real device scale.
 *   node tools/_mobshot.mjs out.png [surface] [device]
 * Surfaces: chart | more | style | indicators | period | tick | flows | news | draw
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT = process.argv[2] || '_mob/now.png';
const SURFACE = process.argv[3] || 'chart';
mkdirSync(dirname(OUT), { recursive: true });
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ ...devices['iPhone 13'], isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(15000);
const tap = async (sel) => { await p.locator(sel).first().click({ timeout: 6000 }).catch((e) => console.log('miss', sel, e.message.slice(0, 40))); await p.waitForTimeout(1200); };
if (SURFACE === 'more') await tap('.mobilebar [data-act="more"]');
if (SURFACE === 'style') await tap('.mobilebar [data-act="style"]');
if (SURFACE === 'indicators') await tap('.mobilebar [data-act="indicators"]');
if (SURFACE === 'draw') await tap('.mobilebar [data-act="draw"]');
if (SURFACE === 'period') await tap('#tfBtn');
if (SURFACE === 'tick') await tap('#tickVal');
if (SURFACE === 'book' || SURFACE === 'watchlist' || SURFACE === 'liqmap') {
  await tap('.mtabs-add');
  const label = SURFACE === 'book' ? 'Order book' : SURFACE === 'watchlist' ? 'Watchlist' : 'Liquidation map';
  await tap(`.msheet-row:has-text("${label}")`);
  await p.waitForTimeout(8000);
}
if (SURFACE === 'flows' || SURFACE === 'news') {
  await tap('.mtabs-add');
  await tap(`.msheet-row:has-text("${SURFACE === 'flows' ? 'Liquidations feed' : 'News'}")`);
  await p.waitForTimeout(6000);
}
if (SURFACE === 'flowsfilter') {
  await tap('.mtabs-add');
  await tap('.msheet-row:has-text("Liquidations feed")');
  await p.waitForTimeout(6000);
  await tap('.fl-fbtn');
}
if (SURFACE === 'newsfilter') {
  await tap('.mtabs-add');
  await tap('.msheet-row:has-text("News")');
  await p.waitForTimeout(6000);
  await tap('.nw-fbtn, .nw-tool, .nw-filter button');
}
await p.screenshot({ path: OUT });
console.log(OUT, errs.length ? `ERRORS ${errs.slice(0, 3).join(' | ')}` : 'no errors');
await b.close();
