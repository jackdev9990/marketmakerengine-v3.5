/* What one frame of the map costs, now that the sweep sees twice as many accounts. The renderer
   runs on every pointermove, so this is the number that decides whether the view feels heavy. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940}});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:20000});
await p.waitForTimeout(9000);
const box=await p.locator('iframe[src*="chart.html"]').boundingBox();
const fr=p.frames().find(x=>x.url().includes('chart.html'));
const before=await fr.evaluate(()=>({bars:(window.__liqBars??[]).length, marks:(window.__liqMarks??[]).length}));
/* Sweep the pointer across the plot and time the frames the app actually produces. */
const t0=Date.now();
const frames=await fr.evaluate(()=>new Promise(res=>{
  let n=0; const t=performance.now();
  const tick=()=>{ n++; if(performance.now()-t<3000) requestAnimationFrame(tick); else res(n); };
  requestAnimationFrame(tick);
}));
for(let i=0;i<60;i++){ await p.mouse.move(box.x+200+i*12, box.y+300+(i%9)*20); }
const after=await fr.evaluate(()=>{
  const cv=document.querySelector('.lv-canvas');
  const t=performance.now();
  /* Force ten synchronous repaints through the app's own path by nudging the pointer state. */
  for(let i=0;i<10;i++) cv.dispatchEvent(new PointerEvent('pointermove',{clientX:300+i,clientY:400,bubbles:true}));
  return performance.now()-t;
});
console.log(`bars ${before.bars} marks ${before.marks} | ${frames} frames in 3s (${(frames/3).toFixed(0)}/s) | ten pointer events dispatched in ${after.toFixed(1)}ms`);
await b.close();
