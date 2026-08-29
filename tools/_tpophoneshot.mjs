/* The TPO tab on a phone, opened the way the door opens it. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
mkdirSync('_tpo/r3',{recursive:true});
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({...devices['iPhone 13'],isMobile:true,hasTouch:true});
const p=await ctx.newPage();
const errs=[]; p.on('pageerror',e=>errs.push(String(e)));
await p.goto('http://localhost:8080/chart.html?panel=tp',{waitUntil:'domcontentloaded'});
await p.evaluate(()=>localStorage.setItem('orderflow.tabs.v2.tp',JSON.stringify({tabs:[{name:'TPO BTCUSD',venue:'bybit',symbol:'BTCUSD',market:'inverse perp',timeframe:'30m',tick:100,date:null,followNow:true,tpoMode:true}],active:0})));
await p.reload({waitUntil:'domcontentloaded'});
await p.waitForTimeout(16000);
await p.screenshot({path:'_tpo/r3/phone.png'});
console.log('_tpo/r3/phone.png', errs.slice(0,2).join(' | ')||'no errors');
await b.close();
