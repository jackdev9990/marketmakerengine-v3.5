/* Drive hyperdash.info far enough to see its liquidation surface, and report what is there. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
mkdirSync('_hd',{recursive:true});
const URL=process.argv[2]??'https://hyperdash.info/';
const OUT=process.argv[3]??'_hd/home.png';
const WAIT=Number(process.argv[4]??22000);
const b=await chromium.launch({executablePath:findChromium(),args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1680,height:1000},
  userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',locale:'en-US'});
await ctx.addInitScript(()=>{Object.defineProperty(navigator,'webdriver',{get:()=>undefined});});
const p=await ctx.newPage();
await p.goto(URL,{waitUntil:'domcontentloaded',timeout:60000}).catch(e=>console.log('nav',e.message));
await p.waitForTimeout(WAIT);
await p.screenshot({path:OUT});
const title=await p.title();
/* What canvases are on the page, and how big - a heatmap is a canvas. */
const canvases=await p.evaluate(()=>[...document.querySelectorAll('canvas')].map(c=>{
  const r=c.getBoundingClientRect();
  return {w:Math.round(r.width),h:Math.round(r.height),x:Math.round(r.x),y:Math.round(r.y),cls:(c.className||'').toString().slice(0,60)};
}).filter(c=>c.w>200&&c.h>120));
const texts=await p.evaluate(()=>[...document.querySelectorAll('*')]
  .filter(e=>e.children.length===0&&/liquidat/i.test(e.textContent||''))
  .slice(0,14).map(e=>e.textContent.trim().slice(0,60)));
console.log(OUT,'|',title);
console.log('canvases',JSON.stringify(canvases));
console.log('liq text',JSON.stringify(texts));
console.log('url now',p.url());
await b.close();
