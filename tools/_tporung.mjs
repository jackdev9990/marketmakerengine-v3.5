/* How often does the row ladder move while you zoom? The chart prints the rung it is using in
   the top right ("TPO tick xN auto"), so the label is photographed at every notch and the
   distinct images counted. Every change there is the model re-bucketing under the gesture. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
mkdirSync('_tpo/rung',{recursive:true});
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:900}});
await p.goto('http://localhost:8080/chart.html?panel=rg',{waitUntil:'domcontentloaded'});
await p.evaluate(()=>localStorage.setItem('orderflow.tabs.v2.rg',JSON.stringify({tabs:[{name:'TPO BTCUSD',venue:'bybit',symbol:'BTCUSD',market:'inverse perp',timeframe:'30m',tick:100,date:null,followNow:true,tpoMode:true}],active:0})));
await p.reload({waitUntil:'domcontentloaded'});
await p.waitForTimeout(16000);
const shot=async()=>p.evaluate(()=>(globalThis.__tpoRung?globalThis.__tpoRung():-1));
await p.mouse.move(750,450);
const seq=[];
for(let i=0;i<10;i++){ seq.push(await shot()); await p.mouse.wheel(0,-240); await p.waitForTimeout(350); }
for(let i=0;i<10;i++){ seq.push(await shot()); await p.mouse.wheel(0,240); await p.waitForTimeout(350); }
let changes=0;
for(let i=1;i<seq.length;i++) if(seq[i]!==seq[i-1]) changes++;
console.log('sequence:', seq.join(' '));
console.log('rung changes over 20 notches:', changes, '   distinct:', new Set(seq).size);
await b.close();
