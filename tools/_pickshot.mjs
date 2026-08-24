/* The market picker, open: it is the one control on this surface a reader uses before anything
   else, and a still of the closed chrome never shows it. */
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
await p.waitForTimeout(8000);
await f.locator('.lv-market').first().click({timeout:10000});
await p.waitForTimeout(900);
await p.screenshot({path:process.argv[2],clip:{x:1050,y:20,width:450,height:520}});
console.log('picker shot');
await b.close();
