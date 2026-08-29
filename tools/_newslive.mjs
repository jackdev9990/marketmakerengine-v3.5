import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const b = await chromium.launch({ executablePath: findChromium() });
const p = await b.newPage({ viewport: { width: 1100, height: 800 } });
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
await p.goto('http://localhost:8099/chart.html?panel=live&view=news', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('.nw-row');
const start = await p.locator('.nw-row').count();
let fresh = 0;
for (let i = 0; i < 300; i++) {
  await p.waitForTimeout(2000);
  const n = await p.locator('.nw-row').count();
  const f = await p.locator('.nw-row.fresh').count();
  if (f) fresh = Math.max(fresh, f);
  if (n !== start || f) console.log(`${(i+1)*2}s  rows=${n}  fresh-now=${f}`);
  if (n > start && f) break;
}
console.log('start', start, 'end', await p.locator('.nw-row').count(), 'peak fresh', fresh);
await p.screenshot({ path: '_news/live.png' });
await b.close();
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no console errors');
