/* What is failing on prod, named. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940}});
const bad=[];
p.on('response',r=>{if(r.status()>=400)bad.push(r.status()+' '+r.url());});
p.on('console',m=>{if(m.type()==='error')bad.push('console: '+m.text().slice(0,160));});
p.on('pageerror',e=>bad.push('pageerror: '+String(e).slice(0,160)));
await p.goto(process.env.LC_ORIGIN??'https://liquiditycharts.xyz',{waitUntil:'domcontentloaded'});
await p.waitForTimeout(20000);
await p.screenshot({path:process.argv[2]||'_liqshots/health.png'});
console.log(bad.length?[...new Set(bad)].slice(0,12).join('\n'):'clean');
await b.close();
