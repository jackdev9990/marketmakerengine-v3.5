/* Close-ups of the liquidation feed: the header, a run of rows, and the filter panel. At full-page
   scale a two-pixel misalignment disappears; this is where it does not. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const out=process.argv[2]??'feed';
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940},deviceScaleFactor:2});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^Liquidations( feed)?$/).first().click({timeout:20000});
await p.waitForTimeout(6000);
await p.screenshot({path:`${out}-head.png`,clip:{x:0,y:0,width:900,height:180}});
await p.screenshot({path:`${out}-rows.png`,clip:{x:0,y:380,width:1500,height:260}});
await f.locator('.fl-fbtn').first().click({timeout:10000}).catch(()=>{});
await p.waitForTimeout(900);
await p.screenshot({path:`${out}-panel.png`,clip:{x:1100,y:40,width:400,height:420}});
console.log('shots done');
await b.close();
