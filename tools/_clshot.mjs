/* One shot at a chosen bar count, with arbitrary settings, to look at the cluster alone. */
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
const NAME = process.argv[3] || 'shot';
const STEPS = Number(process.argv[4] || 7);
const EXTRA = (process.argv[5] || '').split(',').filter(Boolean);
mkdirSync(DIR,{recursive:true});
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport:{width:1680,height:1000}, deviceScaleFactor:2 });
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
const sets = ['chart.clusterMode:Delta Cluster','chart.textMode:Delta', ...EXTRA]
  .map(s => 'set=' + encodeURIComponent(s)).join('&');
await page.goto(`http://localhost:${process.env.LCPORT||8080}/chart.html?${sets}`, {waitUntil:'domcontentloaded'});
await page.waitForSelector('body.chart-ready',{timeout:60000});
await page.waitForTimeout(3000);
await page.getByText('1m', { exact: true }).first().click();
await page.waitForTimeout(3500);
const TICKDOWN = Number(process.env.TICKDOWN || 0);
for (let i=0;i<TICKDOWN;i++){ await page.click('#tickDown'); await page.waitForTimeout(1200); }
for (let i=0;i<STEPS;i++){ await page.mouse.move(700,400); await page.mouse.wheel(0,600); await page.waitForTimeout(500); }
await page.waitForTimeout(1200);
const d = await page.evaluate(() => window.__clusDiag);
console.log(`${NAME}  bars=${d.count?.toFixed?.(0)}  bw=${d.bw?.toFixed(2)}  cellH=${d.cellH?.toFixed(2)}  drawn=${d.clusCellH?.toFixed(2)}  k=${d.mergeK}  clusters=${d.showClusters}`);
await page.screenshot({ path: join(DIR, `${NAME}.png`) });
await browser.close();
console.log(errs.length?('ERRORS '+[...new Set(errs)].slice(0,4).join(' | ')):'no console errors');
