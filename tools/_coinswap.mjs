/* Switching coins must not show the wrong market's picture for a frame. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940}});
const errs=[];p.on('pageerror',e=>errs.push(String(e)));
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'Liq Map',view:'liqmap',venue:'bybit',symbol:'BTCUSD',market:'inverse',timeframe:'15m',tick:100,date:null}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await f.locator('.lv-canvas').waitFor({timeout:40000});
await p.waitForTimeout(8000);
const fr=p.frames().find(x=>x.url().includes('chart.html'));
const band=()=>fr.evaluate(()=>{const g=window.__liqGeom;return g?{lo:Math.round(g.loP),hi:Math.round(g.hiP)}:null;});
const before=await band();
await f.locator('.lv-pills .ip-pill',{hasText:/^ETH$/}).first().click();
/* Sample hard through the switch: any frame showing BTC's band under ETH's name is the bug. */
const seen=[];
for(let i=0;i<24;i++){ seen.push(await band()); await p.waitForTimeout(150); }
const after=await band();
await p.waitForTimeout(4000);
const settled=await band();
const wrong=seen.filter(x=>x&&before&&Math.abs(x.lo-before.lo)<50&&Math.abs(x.hi-before.hi)<50).length;
console.log('BTC band', JSON.stringify(before));
console.log('during  ', JSON.stringify(seen.filter(Boolean).slice(0,6)));
console.log('settled ', JSON.stringify(settled));
console.log(wrong>1?`FAIL: BTC's band was still on screen for ${wrong} samples after ETH was chosen`:'ok: the old market never showed under the new name');
console.log(errs.length?('PAGEERROR '+errs[0]):'clean');
await b.close();
