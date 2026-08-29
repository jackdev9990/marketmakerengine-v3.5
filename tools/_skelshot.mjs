/* The gap between choosing a market and its map arriving - the one frame nobody photographs. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1200,height:800},deviceScaleFactor:2});
/* Hold the map request open so the skeleton is what is on screen when the shutter falls. */
await p.route('**/api/liqmap?*', async (route) => { await new Promise(r=>setTimeout(r,15000)); route.abort(); });
await p.route('**/api/hl/candles*', async (route) => { await new Promise(r=>setTimeout(r,15000)); route.abort(); });
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:20000});
await p.waitForTimeout(2500);
await p.screenshot({path:process.argv[2]});
console.log('skeleton shot');
await b.close();
