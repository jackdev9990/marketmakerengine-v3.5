/* Close-ups of one surface, because a full-page screenshot flatters everything: at 1500 wide the
   chrome is small enough that a misaligned baseline or a two-pixel gap disappears. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const out=process.argv[2]??'crop';
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940},deviceScaleFactor:2});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:20000});
await p.waitForTimeout(9000);
const shots=[['head',{x:0,y:0,width:760,height:150}],['axis',{x:1040,y:60,width:460,height:520}],['side',{x:1200,y:60,width:300,height:520}],['sidelow',{x:1200,y:440,width:300,height:500}]];
for(const [name,clip] of shots){ await p.screenshot({path:`${out}-${name}.png`,clip}); console.log(name,'shot'); }
await b.close();
