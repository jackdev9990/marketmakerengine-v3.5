import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root,d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root,d,sub,'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
const DIR = process.argv[2]; const MODE = process.argv[3]; const W=Number(process.argv[4]||1680); const H=Number(process.argv[5]||1000);
mkdirSync(DIR,{recursive:true});
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport:{width:W,height:H}, deviceScaleFactor:2, isMobile:W<=640, hasTouch:W<=640 });
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto(`http://localhost:8080/chart.html?set=chart.clusterMode:${encodeURIComponent(MODE)}&set=chart.textMode:Bid-Ask`, {waitUntil:'domcontentloaded'});
await page.waitForSelector('body.chart-ready',{timeout:60000});
await page.waitForTimeout(3500);
for (const [name, steps] of [['a-far',-6],['b-mid',-2],['c-near',2],['d-close',6]]) {
  const key = steps < 0 ? '-' : '+';
  for (let i=0;i<Math.abs(steps);i++){ await page.keyboard.press(key); await page.waitForTimeout(80); }
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(DIR, `${name}.png`) });
  for (let i=0;i<Math.abs(steps);i++){ await page.keyboard.press(steps<0?'+':'-'); await page.waitForTimeout(60); }
  await page.waitForTimeout(300);
}
await browser.close();
console.log(errs.length?('ERRORS '+[...new Set(errs)].slice(0,5).join(' | ')):'no console errors');
