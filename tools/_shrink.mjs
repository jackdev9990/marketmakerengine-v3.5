/* The shrinking half of the same question: does a NARROWER pane show fewer bars, or fatter ones? */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root,d))) { if (!sub.startsWith('chrome-')) continue; const exe = join(root,d,sub,'chrome.exe'); if (existsSync(exe)) return exe; }
  throw new Error('no chromium');
}
const URL_ = process.env.PRODURL || `http://localhost:${process.env.LCPORT || 8080}/chart.html`;
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport:{width:1800,height:950}, deviceScaleFactor:2 });
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto(URL_, {waitUntil:'domcontentloaded'});
await page.waitForSelector('body.chart-ready',{timeout:60000});
await page.waitForTimeout(4000);
const read = () => page.evaluate(() => {
  const vp = globalThis.__vp ? globalThis.__vp() : {};
  const cv = document.getElementById('chart');
  return { count: vp.count, plotW: (globalThis.__colEdges || {}).plotW ?? cv.clientWidth };
});
console.log('width   bars   barPx');
for (const W of [1800, 1500, 1200, 1000, 800, 1200, 1800]) {
  await page.setViewportSize({ width: W, height: 950 });
  await page.waitForTimeout(800);
  const r = await read();
  console.log(`${String(W).padStart(5)}  ${String(Math.round(r.count)).padStart(5)}  ${(r.plotW / Math.max(1, Math.round(r.count))).toFixed(1).padStart(7)}`);
}
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
await browser.close();
