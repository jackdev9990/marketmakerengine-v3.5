/* Probe: how far can you zoom out on 1m before the footprint disappears, and WHY. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root,d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root,d,sub,'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
const DIR = process.argv[2] || '_clz';
const MODE = process.argv[3] || 'Delta Cluster';
mkdirSync(DIR,{recursive:true});
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport:{width:1680,height:1000}, deviceScaleFactor:2 });
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
const url = `http://localhost:${process.env.LCPORT||8080}/chart.html?set=chart.clusterMode:${encodeURIComponent(MODE)}&set=chart.timeframe:1m&set=chart.textMode:Delta`;
await page.goto(url, {waitUntil:'domcontentloaded'});
await page.waitForSelector('body.chart-ready',{timeout:60000});
await page.waitForTimeout(3000);
await page.getByText('1m', { exact: true }).first().click();
await page.waitForTimeout(4000);
for (let step=0; step<=16; step++) {
  if (step) {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('probe-zoomout')));
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(900);
  }
  const d = await page.evaluate(() => window.__clusDiag);
  console.log(`step ${step}  bars=${d.count}  bw=${d.bw?.toFixed(2)}  cellH=${d.cellH?.toFixed(2)}  tick=${d.tick}  clusters=${d.showClusters}`);
  await page.screenshot({ path: join(DIR, `z${step}.png`) });
}
await browser.close();
console.log(errs.length?('ERRORS '+[...new Set(errs)].slice(0,5).join(' | ')):'no console errors');
