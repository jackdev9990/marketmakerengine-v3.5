/* Shoot the chrome so the buttons can be looked at: full window, then tight crops of the
 * toolbar, the tab strip and the panel header, in both chrome themes. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(String(e)));
await p.goto(process.env.LC_ORIGIN ?? 'http://localhost:8080', { waitUntil: 'domcontentloaded' });
await p.evaluate(k => localStorage.setItem(k, JSON.stringify({ tabs: [
  { name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
  { name: 'ETHUSDT', venue: 'bybit', symbol: 'ETHUSDT', market: 'linear', timeframe: '5m', tick: 1, date: null },
], active: 0 })), 'orderflow.tabs.v2');
for (const theme of ['dark', 'light']) {
  await p.evaluate(t => { localStorage.setItem('orderflow.chrome', t); }, theme);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(7000);
  await p.screenshot({ path: join(OUT, `full-${theme}.png`) });
  const fr = p.frames().find(x => x.url().includes('chart.html'));
  for (const [name, sel] of [['bar', '.bar'], ['tabs', '.tabs'], ['menubar', '.menubar'], ['status', '.status']]) {
    for (const [tag, scope] of [['top', p], ['frame', fr]]) {
      if (!scope) continue;
      const el = scope.locator(sel).first();
      if (await el.count().catch(() => 0) && await el.isVisible().catch(() => false)) {
        await el.screenshot({ path: join(OUT, `${name}-${tag}-${theme}.png`) }).catch(() => {});
      }
    }
  }
}
console.log(errs.length ? 'PAGEERROR ' + errs[0] : 'clean');
await b.close();
