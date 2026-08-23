/* Scratch: one phone screenshot of a given surface, fast. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const URL = process.argv[2] || 'http://localhost:8099/';
const NAME = process.argv[3] || 'shot';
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
if (!existsSync('_mobile')) mkdirSync('_mobile');
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(URL, { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(5000);
const bars = await p.evaluate(() => (window.__S && window.__S.vp && window.__S.vp.count) || null);
console.log('bars on screen:', bars);
await p.screenshot({ path: join('_mobile', NAME + '.png') });
await b.close();
console.log(errs.length ? 'ERRORS ' + errs.slice(0,3).join(' | ') : 'no console errors');
