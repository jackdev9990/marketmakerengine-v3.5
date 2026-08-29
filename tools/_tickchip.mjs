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
mkdirSync('_tick',{recursive:true});
const browser = await chromium.launch({ executablePath: findChromium() });
for (const W of [1680, 1280, 1100]) {
  const page = await browser.newPage({ viewport:{width:W,height:900}, deviceScaleFactor:2 });
  const errs=[]; page.on('pageerror',e=>errs.push(String(e)));
  await page.goto(`http://localhost:${PORT}/chart.html`, {waitUntil:'domcontentloaded'});
  await page.waitForSelector('body.chart-ready',{timeout:60000});
  await page.waitForTimeout(2500);
  const box = await page.locator('.stepper').first().boundingBox();
  console.log(`${W}px  chip "${await page.locator('#tickRow').textContent()}"  stepper ${box ? Math.round(box.width)+'px' : 'n/a'}`
    + `  overflow=${await page.evaluate(() => document.querySelector('.bar')?.className ?? '')}`);
  if (box) await page.screenshot({ path: `_tick/chip-${W}.png`, clip: { x: Math.max(0, box.x-200), y: box.y-8, width: 620, height: box.height+16 } });
  if (errs.length) console.log('  ERRORS ' + errs.slice(0,3).join(' | '));
  await page.close();
}
await browser.close();
