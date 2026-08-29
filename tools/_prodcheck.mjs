import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root,d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root,d,sub,'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
mkdirSync('_num',{recursive:true});
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport:{width:1680,height:950}, deviceScaleFactor:2 });
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto('https://liquiditycharts.xyz/chart.html', {waitUntil:'domcontentloaded'});
await page.waitForSelector('body.chart-ready',{timeout:60000});
await page.waitForTimeout(4000);
const before = await page.evaluate(() => globalThis.__vp ? globalThis.__vp() : {});
await page.setViewportSize({ width: 1180, height: 950 });
await page.waitForTimeout(1200);
const after = await page.evaluate(() => globalThis.__vp ? globalThis.__vp() : {});
console.log(`resize 1680 -> 1180px:  bars ${Math.round(before.count)} -> ${Math.round(after.count)}`);
console.log(Math.abs(before.count - after.count) > 0.5 ? '  bar spacing held (fewer bars fit)' : '  STILL STRETCHING');
await page.setViewportSize({ width: 1680, height: 950 });
await page.waitForTimeout(1200);
console.log('tick chip:', JSON.stringify(await page.locator('#tickRow').textContent()));
await page.screenshot({ path: '_num/prod.png' });
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
await browser.close();
