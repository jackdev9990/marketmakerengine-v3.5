import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1400,height:900}});
const bad=[];p.on('pageerror',e=>bad.push('pageerror: '+String(e).slice(0,200)));
p.on('console',m=>{if(m.type()==='error')bad.push('console: '+m.text().slice(0,200));});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
await p.waitForTimeout(5000);
await p.screenshot({path:process.argv[2]});
const fr=p.frames().find(x=>x.url().includes('chart.html'));
if(fr){ const txt=await fr.evaluate(()=>document.body.innerText.slice(0,600)).catch(()=>'(no body)'); console.log('FRAME TEXT:\n'+txt); }
else console.log('no chart frame');
console.log(bad.length?'ERRORS:\n  '+[...new Set(bad)].slice(0,6).join('\n  '):'clean');
await b.close();
