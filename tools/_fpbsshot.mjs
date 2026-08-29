/* The footprint bar statistics strip, on real data, at two zooms. */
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
mkdirSync('_fpbs',{recursive:true});
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport:{width:1680,height:1000}, deviceScaleFactor:Number(process.env.DSF||2) });
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto(`http://localhost:${PORT}/chart.html?set=fpbs.show:1`, {waitUntil:'domcontentloaded'});
await page.waitForSelector('body.chart-ready',{timeout:60000});
await page.waitForTimeout(3000);
await page.getByText('1m', { exact: true }).first().click();
await page.waitForTimeout(4000);
for (const [name, steps] of [['near', 0], ['mid', 2], ['far', 4]]) {
  for (let i=0;i<steps;i++){ await page.mouse.move(700,400); await page.mouse.wheel(0,600); await page.waitForTimeout(500); }
  await page.waitForTimeout(1200);
  const cv = await page.locator('#chart').boundingBox();
  // the FPBS strip lives at the bottom of the canvas
  await page.screenshot({ path: `_fpbs/${name}.png`, clip: { x: cv.x, y: cv.y + cv.height - 250, width: Math.min(1300, cv.width), height: 250 } });
  console.log(name, 'shot');
}
console.log(errs.length?('ERRORS '+[...new Set(errs)].slice(0,3).join(' | ')):'no console errors');
await browser.close();
