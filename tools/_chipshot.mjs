import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT=process.argv[2]; const REV=process.argv[3]||''; mkdirSync(OUT,{recursive:true});
const { execFileSync } = await import('node:child_process');
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:1400,height:900},deviceScaleFactor:2});
if (REV) await ctx.route(u=>u.pathname.endsWith('.css'), r=>{
  const name=new URL(r.request().url()).pathname.replace(/^\//,'');
  let body=null; try{ body=execFileSync('git',['show',`${REV}:web/${name}`],{encoding:'utf8',maxBuffer:1<<26,stdio:['ignore','pipe','ignore']}); }catch{}
  return body===null? r.fulfill({status:404,body:''}) : r.fulfill({status:200,contentType:'text/css; charset=utf-8',body});
});
const p=await ctx.newPage();
await p.goto('http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{name:'BTCUSD',venue:'bybit',symbol:'BTCUSD',market:'inverse',timeframe:'15m',tick:100,date:null}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
await p.waitForTimeout(8000);
const f=p.frameLocator('iframe[src*="chart.html"]');
await f.locator('#settingsBtn').click();
await p.waitForTimeout(2000);
await f.locator('.set-navitem', { hasText: 'FPBS' }).first().click().catch(()=>{});
await p.waitForTimeout(1500);
const chip = f.locator('.rowpick').first();
if (await chip.count()) await chip.screenshot({path:join(OUT,'rowpick.png')});
else await f.locator('.win').first().screenshot({path:join(OUT,'rowpick.png')});
console.log('ok');
await b.close();
