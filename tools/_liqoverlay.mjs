/* The liquidation levels drawn on the REAL chart - his ask, and the thing to look at. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
mkdirSync('_liqshots',{recursive:true});
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1600,height:1000}});
const errs=[];p.on('pageerror',e=>errs.push(String(e)));
p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
/* The chart he actually uses: Bybit BTCUSD inverse. */
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:false,name:'BTCUSD',venue:'bybit',symbol:'BTCUSD',market:'inverse',timeframe:'15m',tick:10,date:null}],active:0})),'orderflow.tabs.v2');
/* The tree is NESTED and versioned - `{ liqlv: { show: true } }` under orderflow.settings.v7 -
   not a flat map of dotted keys. */
await p.evaluate(()=>{
  const K='orderflow.settings.v7';
  let v={};try{v=JSON.parse(localStorage.getItem(K)||'{}')||{}}catch{}
  v.liqmap={...(v.liqmap||{}),show:true};
  localStorage.setItem(K,JSON.stringify(v));
});
await p.reload({waitUntil:'domcontentloaded'});
await p.waitForSelector('body.chart-ready',{timeout:60000}).catch(()=>{});
await p.waitForTimeout(9000);
/* Zoom the TIME axis out so price actually traverses the ladder - which is the zoom this overlay
   is read at. At two hours of 15m bars BTC moves half a per cent and any axis wide enough for the
   levels makes the candles a line; over a week it moves twenty and they fill it. */
const OUT_BARS = Number(process.env.BARS || 0);
if (OUT_BARS) {
  /* The chart lives in an iframe, so a top-level locator finds no canvas - but mouse coordinates
     are page coordinates and pass straight through to it. */
  await p.mouse.move(900, 500);
  for (let i = 0; i < 22; i++) { await p.mouse.wheel(0, 200); await p.waitForTimeout(70); }
  await p.waitForTimeout(4000);
}
await p.waitForTimeout(3000);
await p.screenshot({path:process.argv[2]});
console.log(process.argv[2], errs.length?('ERRORS '+errs.slice(0,2).join(' | ')):'clean');
await b.close();
