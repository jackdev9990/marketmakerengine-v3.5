import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT=process.argv[2];
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1600,height:1000}});
const errs=[];p.on('pageerror',e=>errs.push(String(e)));
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'Liq Map',view:'liqmap',venue:'bybit',symbol:'BTCUSD',market:'inverse',timeframe:'15m',tick:100,date:null}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await f.locator('.lv-canvas').waitFor({timeout:40000});
await p.waitForTimeout(6000);
await f.locator('.lv-moderow button',{hasText:'Heatmap'}).first().click();
await p.waitForTimeout(9000);
/* Ask the page itself where a mark is, rather than guessing at a fraction of the plot. */
const box=await f.locator('.lv-canvas').boundingBox();
const spot=await p.frames().map(x=>x).find(x=>x.url().includes('chart.html')).evaluate(()=>{
  const w=window; const m=w.__liqMarks; return m&&m.length?{x:m[m.length-1].x,y:m[m.length-1].y}:null;
}).catch(()=>null);
const at = spot ? {x:box.x+spot.x, y:box.y+spot.y} : {x:box.x+box.width*0.62,y:box.y+box.height*0.44};
await p.mouse.move(at.x,at.y);
await p.waitForTimeout(1400);
await p.screenshot({path:OUT});
console.log(OUT, spot?'on a real mark':'fallback spot', errs.length?('PAGEERROR '+errs[0]):'clean');
await b.close();
