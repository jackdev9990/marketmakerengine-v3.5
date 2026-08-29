import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root,d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root,d,sub,'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
const PORT = process.env.LCPORT || 8080;
const EXTRA = (process.argv[2] || '').split(',').filter(Boolean);
const NAME = process.argv[3] || 'num';
const STEPS = Number(process.argv[4] || 4);
mkdirSync('_num',{recursive:true});
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport:{width:Number(process.env.W||1680),height:1000}, deviceScaleFactor:2 });
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
const sets = ['chart.clusterMode:Delta Cluster','chart.textMode:Delta', ...EXTRA].map(s=>'set='+encodeURIComponent(s)).join('&');
await page.goto(`http://localhost:${PORT}/chart.html?${sets}`, {waitUntil:'domcontentloaded'});
await page.waitForSelector('body.chart-ready',{timeout:60000});
await page.waitForTimeout(3000);
await page.getByText('1m', { exact: true }).first().click();
await page.waitForTimeout(3500);
for (let i=0;i<STEPS;i++){ await page.mouse.move(700,400); await page.mouse.wheel(0,600); await page.waitForTimeout(500); }
await page.waitForTimeout(1500);
const d = await page.evaluate(() => window.__clusDiag);
console.log(`${NAME}  bars=${Math.round(d.count)}  bw=${d.bw.toFixed(1)}  cellH=${d.cellH.toFixed(2)}  drawn=${d.clusCellH.toFixed(2)}  k=${d.mergeK}`);
console.log('  tick chip:', JSON.stringify(await page.locator('#tickRow').textContent()));
await page.screenshot({ path: `_num/${NAME}.png` });
console.log(errs.length?('ERRORS '+[...new Set(errs)].slice(0,3).join(' | ')):'  no console errors');
await browser.close();
