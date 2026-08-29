/* Open every view the new-tab menu offers and photograph it. Re-resolves the panel frame after
   each open, because opening a view REPLACES the frame's document and a held handle goes stale -
   which is why the layout audit reports two thirds of the views as "could not open". */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT=process.argv[2], W=Number(process.argv[3]||1680), H=Number(process.argv[4]||1050);
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:W,height:H},deviceScaleFactor:2});
const page=await ctx.newPage();
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(8000);
const frame = () => page.frames().find(f => /chart\.html/.test(f.url())) || page.mainFrame();
let fr = frame();
await fr.locator('.tab-add').first().click({timeout:8000});
await page.waitForTimeout(1000);
const names = await fr.locator('.newtab-mrow, button.newtab-view').evaluateAll(ns => ns.map(n => (n.querySelector('.newtab-mtitle, .newtab-title')?.textContent || n.textContent || '').trim()).filter(Boolean));
console.log('views:', names.join(', '));
await page.screenshot({path:join(OUT,'91-newtab.png')});
await page.keyboard.press('Escape'); await page.waitForTimeout(400);
let i = 0;
for (const v of names) {
  i++;
  try {
    fr = frame();
    /* Some views ask for an instrument, so the last one can leave a picker window up over the
       next one's screenshot. */
    await fr.evaluate(() => { for (const w of document.querySelectorAll('.win')) w.querySelector('.win-close')?.click(); }).catch(() => {});
    await page.waitForTimeout(250);
    await fr.locator('.tab-add').first().click({timeout:8000});
    await page.waitForTimeout(900);
    fr = frame();
    await fr.locator('.newtab-mrow, button.newtab-view').filter({hasText: v}).first().click({timeout:8000});
    await page.waitForTimeout(7000);
    await frame().evaluate(() => { for (const w of document.querySelectorAll('.win')) w.querySelector('.win-close')?.click(); }).catch(() => {});
    await page.waitForTimeout(600);
    await page.screenshot({path:join(OUT,`92-view-${String(i).padStart(2,'0')}-${v.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}.png`)});
    console.log('ok', v);
  } catch (e) { console.log('MISS', v, String(e.message).slice(0,70)); }
}
console.log(errs.length?'ERRORS ('+errs.length+') '+errs.slice(0,6).join(' | '):'no console errors');
await b.close();
