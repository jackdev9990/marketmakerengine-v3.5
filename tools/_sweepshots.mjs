/* One pass over the surfaces a reader actually opens, from the new-tab menu, against whatever
   origin is given. For looking at, not for asserting. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const out=process.argv[2]??'sweep';
const views=[['map',/^(Liq Map|Liquidation map)$/],['feed',/^Liquidations feed$/],['news',/^News$/],['chart',/^Chart$/]];
const b=await chromium.launch({executablePath:findChromium()});
for(const [name,rx] of views){
  const p=await b.newPage({viewport:{width:1500,height:940}});
  const bad=[];p.on('pageerror',e=>bad.push('pageerror: '+String(e).slice(0,120)));
  p.on('console',m=>{if(m.type()==='error')bad.push('console: '+m.text().slice(0,120));});
  await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
  await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
  await p.reload({waitUntil:'domcontentloaded'});
  const f=p.frameLocator('iframe[src*="chart.html"]');
  await p.waitForTimeout(3500);
  const hit=await f.getByText(rx).first().click({timeout:15000}).then(()=>true).catch(()=>false);
  await p.waitForTimeout(name==='chart'?12000:9000);
  await p.screenshot({path:`${out}-${name}.png`});
  console.log(`${name}: ${hit?'shot':'ENTRY NOT FOUND'} ${bad.length?'| '+[...new Set(bad)].slice(0,2).join(' | '):'| clean'}`);
  await p.close();
}
await b.close();
