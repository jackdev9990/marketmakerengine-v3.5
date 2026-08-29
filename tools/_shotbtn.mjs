import { chromium } from 'playwright-core';
import { readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:1500,height:940},permissions:['clipboard-read','clipboard-write']});
const p=await ctx.newPage();
const errs=[];p.on('pageerror',e=>errs.push(String(e)));
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'Liq Map',view:'liqmap',venue:'bybit',symbol:'BTCUSD',market:'inverse',timeframe:'15m',tick:100,date:null}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await f.locator('.lv-canvas').waitFor({timeout:40000});
await p.waitForTimeout(6000);
await f.locator('.lv-moderow button',{hasText:'Heatmap'}).first().click();
await p.waitForTimeout(9000);
/* Grab the composed image directly, so the FILE this produces is the thing users get. */
const fr=p.frames().find(x=>x.url().includes('chart.html'));
const dataUrl=await fr.evaluate(async ()=>{
  const m=await import('/lib/liqshot.js');
  const cv=document.querySelector('.lv-canvas');
  const out=m.composeShot(cv,{coin:'BTC',instrument:'Liquidation heatmap',window:'24H',ms:Date.parse('2026-08-23T11:42:00Z'),host:'liquiditycharts.xyz',cropTop:50});
  return out.toDataURL('image/png');
});
writeFileSync(process.argv[2], Buffer.from(dataUrl.split(',')[1],'base64'));
await f.locator('.lv-shot').click();
await p.waitForTimeout(1800);
await p.screenshot({path:process.argv[3]});
console.log(process.argv[2], errs.length?('PAGEERROR '+errs[0]):'clean');
await b.close();
