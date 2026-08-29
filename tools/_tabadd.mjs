import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT=process.argv[2], W=Number(process.argv[3]||900);
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const page=await b.newPage({viewport:{width:W,height:860},deviceScaleFactor:2});
await page.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(8000);
const panel=()=>page.frames().find(f=>/chart\.html/.test(f.url()))||page.mainFrame();
const probe = async (tag) => {
  const s = await panel().evaluate(() => {
    const add = document.querySelector('.tab-add');
    const strip = add && add.parentElement;
    const r = add && add.getBoundingClientRect();
    const sr = strip && strip.getBoundingClientRect();
    const hit = r ? document.elementFromPoint(r.x + r.width/2, r.y + r.height/2) : null;
    return { tabs: document.querySelectorAll('.tab:not(.tab-add)').length,
      add: r && { x: Math.round(r.x), right: Math.round(r.right), w: Math.round(r.width) },
      strip: sr && { x: Math.round(sr.x), right: Math.round(sr.right), scrollW: strip.scrollWidth, clientW: strip.clientWidth, scrollLeft: Math.round(strip.scrollLeft), overflowX: getComputedStyle(strip).overflowX },
      hitIsAdd: !!(hit && hit.closest && hit.closest('.tab-add')), hitCls: hit && String(hit.className).slice(0,30) };
  });
  console.log(tag, JSON.stringify(s));
  return s;
};
await probe('start');
const views = await panel().locator('.tab-add').first().click().then(()=>page.waitForTimeout(800)).then(()=>panel().locator('.newtab-mrow, button.newtab-view').evaluateAll(ns=>ns.map(n=>(n.textContent||'').trim())));
await page.keyboard.press('Escape'); await page.waitForTimeout(400);
for (let i=0;i<5;i++){
  try {
    await panel().locator('.tab-add').first().click({timeout:5000});
    await page.waitForTimeout(800);
    await panel().locator('.newtab-mrow, button.newtab-view').nth(i+1).click({timeout:5000});
    await page.waitForTimeout(3000);
    await probe('after '+(i+1));
  } catch(e){ console.log('STOPPED at', i, String(e.message).slice(0,50)); await probe('at failure'); break; }
}
await page.screenshot({path:join(OUT,`95-tabstrip-${W}.png`),clip:{x:0,y:0,width:W,height:100}});
await b.close();
