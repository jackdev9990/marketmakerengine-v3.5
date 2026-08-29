/* Measure every visible control on a phone: a target smaller than the platform floor is a bug
 * you only find by measuring, because it looks fine in a screenshot. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,
  userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'});
const REV=process.argv[2]||'';
if (REV) {
  const { execFileSync } = await import('node:child_process');
  await ctx.route(u=>u.pathname.endsWith('.css'), r=>{
    const name=new URL(r.request().url()).pathname.replace(/^\//,'');
    let body=null; try{ body=execFileSync('git',['show',`${REV}:web/${name}`],{encoding:'utf8',maxBuffer:1<<26,stdio:['ignore','pipe','ignore']}); }catch{}
    return body===null? r.fulfill({status:404,body:''}) : r.fulfill({status:200,contentType:'text/css; charset=utf-8',body});
  });
}
const p=await ctx.newPage();
await p.goto('http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{name:'BTCUSD',venue:'bybit',symbol:'BTCUSD',market:'inverse',timeframe:'15m',tick:100,date:null}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
await p.waitForTimeout(9000);
const probe = `(() => { const out=[];
 for (const el of document.querySelectorAll('button, .ctl, .btn, .chip, .tfq')) {
   const r = el.getBoundingClientRect();
   if (r.width < 2 || r.height < 2) continue;
   if (getComputedStyle(el).visibility === 'hidden') continue;
   out.push({ c: String(el.className).slice(0,44) || el.id || el.tagName, w: Math.round(r.width), h: Math.round(r.height) });
 } return out; })()`;
const rows = [...await p.evaluate(probe)];
const fr = p.frames().find(x=>x.url().includes('chart.html'));
if (fr) rows.push(...await fr.evaluate(probe));
const small = rows.filter(r => r.h < 40 || r.w < 40);
console.log(`controls on screen: ${rows.length}, under a 40pt target: ${small.length}`);
for (const s of small) console.log(`  ${s.w}x${s.h}  ${s.c}`);
await b.close();
