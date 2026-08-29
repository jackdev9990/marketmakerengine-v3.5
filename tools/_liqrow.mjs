/* Click "Liq Map" in the new-tab menu and prove it lands on the real chart with the overlay on. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940}});
const errs=[];p.on('pageerror',e=>errs.push(String(e)));
p.on('response',r=>{if(r.status()>=400)errs.push(r.status()+' '+r.url());});
p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text().slice(0,140));});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
/* A brand-new tab, the way he gets there: New Tab -> Order flow -> Liq Map. */
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await f.locator('.newtab-mrow, .newtab-stage, .nt-row').first().waitFor({timeout:30000}).catch(()=>{});
await p.waitForTimeout(3000);
await f.getByText('Liq Map',{exact:true}).first().click({timeout:15000});
await p.waitForTimeout(14000);
await p.screenshot({path:process.argv[2]});
const fr=p.frames().find(x=>x.url().includes('chart.html'));
const on=await fr.evaluate(()=>{try{const v=JSON.parse(localStorage.getItem('orderflow.settings.v7')||'{}');return !!(v.liqmap&&v.liqmap.show);}catch{return null}});
console.log(process.argv[2], 'overlay setting on:', on);
if (errs.length) console.log('FAILURES:\n  ' + [...new Set(errs)].slice(0, 8).join('\n  '));
else console.log('clean');
await b.close();
