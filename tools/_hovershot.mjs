/* The hover readout, photographed on a real bar - the card is half of what this instrument is and
   a still of the plot never shows it. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940},deviceScaleFactor:2});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:20000});
await p.waitForTimeout(9000);
const fr=p.frames().find(x=>x.url().includes('chart.html'));
/* Put the pointer on the biggest bar actually drawn, rather than at a fraction of the plot. */
/* The canvas's own rect, because the geometry is canvas-relative and the pointer is page-relative -
   see the same note in verify-mapdrive.mjs. */
const target=await fr.evaluate(()=>{const bars=window.__liqBars||[];const g=window.__liqGeom;const cv=document.querySelector('.lv-canvas');
  if(!bars.length||!g||!cv)return null;const r=cv.getBoundingClientRect();
  const big=bars.slice().sort((a,b)=>b.n-a.n)[0];return {x:Math.round(r.left+g.plotRight-60),y:Math.round(r.top+g.yOf(big.price))};});
if(!target){console.log('no bars to hover');await b.close();process.exit(0);}
const box=await p.locator('iframe[src*="chart.html"]').boundingBox();
await p.mouse.move(box.x+target.x, box.y+target.y);
await p.waitForTimeout(1200);
await p.screenshot({path:process.argv[2]??'hover.png',clip:{x:Math.max(0,target.x-560),y:Math.max(0,target.y-120),width:900,height:320}});
console.log('hovered at',target.x,target.y);
await b.close();
