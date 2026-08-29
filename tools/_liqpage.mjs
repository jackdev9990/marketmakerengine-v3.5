/* The HyperDiscipline page, driven the way he reaches it. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const W=Number(process.argv[3]||1500), H=Number(process.argv[4]||940);
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:W,height:H}});
const bad=[];
p.on('pageerror',e=>bad.push('pageerror: '+String(e).slice(0,160)));
p.on('console',m=>{if(m.type()==='error')bad.push('console: '+m.text().slice(0,160));});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(4000);
await f.getByText('Liquidation map',{exact:true}).first().click({timeout:20000});
await f.locator('.lp-board').waitFor({timeout:25000}).catch(()=>{});
await p.waitForTimeout(4000);
await p.screenshot({path:process.argv[2]});
const n=await f.locator('.lp-lrow').count().catch(()=>0);
console.log(process.argv[2],'rows:',n, bad.length?('\n  '+[...new Set(bad)].slice(0,5).join('\n  ')):'clean');
await b.close();
