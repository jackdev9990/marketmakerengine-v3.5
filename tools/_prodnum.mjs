/* Do the numbers survive a zoom-out on the LIVE site, with a browser that already has settings? */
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
const page = await browser.newPage({ viewport:{width:1680,height:1000}, deviceScaleFactor:2 });
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto(process.env.PRODURL || `http://localhost:${process.env.LCPORT || 8080}/chart.html`, {waitUntil:'domcontentloaded'});
await page.waitForSelector('body.chart-ready',{timeout:60000});
await page.waitForTimeout(3000);
await page.getByText('1m', { exact: true }).first().click();
await page.waitForTimeout(4000);
console.log('bars  bw     cellH  drawn  k  chip      numbers   note');
for (let i=0;i<=6;i++){
  if (i) { await page.mouse.move(700,400); await page.mouse.wheel(0,600); await page.waitForTimeout(700); }
  await page.waitForTimeout(500);
  const d = await page.evaluate(() => window.__clusDiag);
  const note = await page.evaluate(() => window.__chartNote || '');
  const chip = (await page.locator('#tickRow').textContent()) || '';
  const drew = d.textDrawn > 0;
  console.log(`${String(Math.round(d.count)).padStart(4)}  ${d.bw.toFixed(1).padStart(5)}  ${d.cellH.toFixed(2).padStart(5)}`
    + `  ${d.clusCellH.toFixed(2).padStart(5)}  ${d.mergeK}  ${chip.padEnd(9)} ${drew ? String(d.textDrawn).padEnd(5) : (d.dense ? 'dense' : 'none ')}       ${note.slice(0,52)}`);
  if (i === 3) await page.screenshot({ path: '_num/prodnum.png' });
}
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
await browser.close();
