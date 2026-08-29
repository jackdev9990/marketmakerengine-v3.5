/* Scratch: shoot the news view on the LIVE domain, not localhost. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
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
if (!existsSync('_news')) mkdirSync('_news');
const b = await chromium.launch({ executablePath: findChromium() });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
p.on('response', r => { if (r.status() === 404) errs.push('404 ' + r.url().slice(0, 90)); });
await p.goto('https://liquiditycharts.xyz/chart.html?panel=liveshot&view=news', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('.nw-row', { timeout: 30000 });
await p.waitForFunction(() => { const x = document.querySelector('.nw-pill-px'); return x && x.textContent && x.textContent !== '·'; }, { timeout: 25000 }).catch(() => errs.push('no quote within 25s'));
console.log('rows', await p.locator('.nw-row').count(), 'pills', await p.locator('.nw-pill').count());
await p.screenshot({ path: '_news/live-domain.png' });
await b.close();
console.log(errs.length ? 'ERRORS: ' + errs.slice(0,5).join(' | ') : 'no console errors');
