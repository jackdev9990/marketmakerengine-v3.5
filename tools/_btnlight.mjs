/* Drive the real theme switch to a LIGHT appearance and shoot the chrome there. Setting the
 * storage key is not enough: the light palette is written as inline custom properties when the
 * theme is applied, so only a real click produces the look a user gets. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT=process.argv[2]; const PRESET=process.argv[3] ?? 'TV Light';
mkdirSync(OUT,{recursive:true});
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:1500,height:940},deviceScaleFactor:2});
const p=await ctx.newPage();
const errs=[];p.on('pageerror',e=>errs.push(String(e)));
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{name:'BTCUSD',venue:'bybit',symbol:'BTCUSD',market:'inverse',timeframe:'15m',tick:100,date:null}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
await p.waitForTimeout(8000);
const f=p.frameLocator('iframe[src*="chart.html"]');
await f.locator('#themeBtn').click();
await p.waitForTimeout(1500);
await f.locator('.th-preset', { hasText: PRESET }).first().click();
await p.waitForTimeout(2500);
await f.locator('.win').first().screenshot({path:join(OUT,'theme.png')}).catch(()=>{});
await p.keyboard.press('Escape');
await p.waitForTimeout(1200);
await f.locator('.bar').first().screenshot({path:join(OUT,'bar.png')});
await p.screenshot({path:join(OUT,'full.png')});
const raised = await (p.frames().find(x=>x.url().includes('chart.html'))).evaluate(()=>{
  const out=[]; for (const el of document.querySelectorAll('*')) { const cs=getComputedStyle(el);
    const sh=cs.boxShadow||''; if (/inset/.test(sh) && /rgba?\(\s*255/.test(sh)) out.push(el.className+' '+sh.slice(0,70)); }
  return [...new Set(out)]; });
writeFileSync(join(OUT,'raised.txt'), raised.join('\n') || '(none)');
console.log(PRESET, errs.length?('PAGEERROR '+errs[0]):'clean', 'raised='+raised.length);
await b.close();
