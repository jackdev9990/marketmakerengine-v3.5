/* Click the ladder's 2% row and check the plot actually frames that band. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940}});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:20000});
await p.waitForTimeout(9000);
const fr=()=>p.frames().find(x=>x.url().includes('chart.html'));
const before=await fr().evaluate(()=>{const g=window.__liqGeom;return g?{lo:g.loP,hi:g.hiP}:null;});
const rows=await f.locator('.lvl-row.opens').count();
if(!rows){ console.log('no live ladder rows to click'); await b.close(); process.exit(0); }
await f.locator('.lvl-row.opens').last().click({timeout:8000});
await p.waitForTimeout(1200);
const after=await fr().evaluate(()=>{const g=window.__liqGeom;return g?{lo:g.loP,hi:g.hiP}:null;});
const span=(x)=>x?(x.hi-x.lo):0;
console.log(`rows ${rows} | band ${Math.round(span(before))} -> ${Math.round(span(after))}`);
await p.screenshot({path:process.argv[2]});
await b.close();
