import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT=process.argv[2], FX=Number(process.argv[3]??0.62), FY=Number(process.argv[4]??0.8), SIDE=process.argv[5]??'';
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1600,height:1000}});
const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'Liq Map',view:'liqmap',venue:'bybit',symbol:'BTCUSD',market:'inverse',timeframe:'15m',tick:100,date:null}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await f.locator('.lv-canvas').waitFor({timeout:40000});
await p.waitForTimeout(6000);
await f.locator('.lv-moderow button',{hasText:'Heatmap'}).first().click();
await p.waitForTimeout(8000);
if(SIDE) { await f.locator('.lv-heatrow .lv-tf',{hasText:new RegExp('^'+SIDE+'$')}).first().click(); await p.waitForTimeout(2500); }
const box=await f.locator('.lv-canvas').boundingBox();
await p.mouse.move(box.x+box.width*FX, box.y+box.height*FY);
await p.waitForTimeout(1500);
await p.screenshot({path:OUT});
console.log(OUT, errs.length?('ERRORS '+errs[0]):'clean');
await b.close();
