import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUTDIR = process.argv[2];
const W = Number(process.argv[3] ?? 1680), H = Number(process.argv[4] ?? 1050);
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const shot = (n, clip) => page.screenshot({ path: join(OUTDIR, n + '.png'), ...(clip ? { clip } : {}) });

await page.click('#settingsBtn');
await page.waitForTimeout(1200);
const winSel = await page.evaluate(() => {
  const r = document.querySelector('.set-root');
  if (!r) return null;
  let n = r, chain = [];
  while (n && n !== document.body) { chain.push(n.className); n = n.parentElement; }
  return chain;
});
console.log('CHAIN', JSON.stringify(winSel));
await shot('02-settings');

const s = await page.$('.set-search');
if (s) {
  await s.click();
  await page.keyboard.type('col', { delay: 60 });
  await page.waitForTimeout(700);
  await shot('03-search');
}
const geo = await page.evaluate(() => {
  const r = (e) => e ? (({x,y,width,height})=>({x:Math.round(x),y:Math.round(y),w:Math.round(width),h:Math.round(height)}))(e.getBoundingClientRect()) : null;
  const cs = (e, ks) => e ? Object.fromEntries(ks.map(k=>[k,getComputedStyle(e)[k]])) : null;
  const q = (sel) => document.querySelector(sel);
  return {
    win: r(q('.set-root')?.closest('div[class]')),
    tabs: r(q('.set-tabs')), wrap: r(q('.set-searchwrap')), input: r(q('.set-search')), ac: r(q('.set-ac')),
    tab: r(q('.set-tab')), filter: r(q('.set-filter')),
    tabsCs: cs(q('.set-tabs'), ['height','padding','gap','alignItems','borderBottom','background']),
    wrapCs: cs(q('.set-searchwrap'), ['height','width','marginRight','position']),
    inputCs: cs(q('.set-search'), ['height','width','fontSize','padding','borderRadius','border','background','color','outline','boxShadow']),
    tabCs: cs(q('.set-tab'), ['height','fontSize','padding','borderRadius','letterSpacing','fontWeight','color']),
    acCs: cs(q('.set-ac'), ['top','left','right','width','borderRadius','boxShadow','maxHeight','background','border']),
  };
});
console.log('GEO', JSON.stringify(geo, null, 1));
console.log(errors.length ? 'CONSOLE ERRORS:\n' + errors.slice(0,10).join('\n') : 'no console errors');
await browser.close();
