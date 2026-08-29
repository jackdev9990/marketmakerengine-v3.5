/* The map on a market that is not BTC. Price precision, bucket size and the panel's arithmetic all
   change with the instrument, and every one of them has been wrong on something at some point. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const coin=process.argv[3]??'HYPE';
const b=await chromium.launch({executablePath:findChromium()});
const p=await b.newPage({viewport:{width:1500,height:940}});
const bad=[];p.on('pageerror',e=>bad.push(String(e).slice(0,120)));
p.on('console',m=>{if(m.type()==='error')bad.push(m.text().slice(0,120));});
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:20000});
await p.waitForTimeout(7000);
await f.locator('.lv-market').first().click({timeout:10000});
await p.waitForTimeout(600);
/* The picker's own search, which lives in a menu appended to the document body rather than inside
   the view - so it is found by its class, not by walking down from the map. */
await f.locator('.lv-mkfind').first().fill(coin).catch(()=>{});
await p.waitForTimeout(700);
await f.locator('.lv-mkrow').first().click({timeout:10000});
await p.waitForTimeout(8000);
await p.screenshot({path:process.argv[2]});
console.log(coin, bad.length?('errors: '+[...new Set(bad)].slice(0,3).join(' | ')):'clean');
await b.close();
