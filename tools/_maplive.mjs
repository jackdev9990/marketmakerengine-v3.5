/* The map on a phone: 390 points, a coarse pointer, and the app's own mobile boot - which is a
   different layout from a narrow desktop panel and has to be looked at as one. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'});
const p=await ctx.newPage();
const bad=[];p.on('pageerror',e=>bad.push('pageerror: '+String(e).slice(0,160)));
p.on('console',m=>{if(m.type()==='error')bad.push('console: '+m.text().slice(0,160));});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.waitForTimeout(4000);
await p.screenshot({path:`${process.argv[2]}-home.png`});
const hit=await p.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:12000}).then(()=>true).catch(()=>false);
if(!hit){ const f=p.frameLocator('iframe[src*="chart.html"]'); await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:12000}).catch(()=>{}); }
await p.waitForTimeout(9000);
await p.screenshot({path:`${process.argv[2]}-map.png`});
console.log(bad.length?'  '+[...new Set(bad)].slice(0,4).join('\n  '):'  clean');
await b.close();
