import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT=process.argv[2];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const page=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto('http://localhost:8080/chart.html?panel=p1',{waitUntil:'domcontentloaded',timeout:60000});
await page.waitForTimeout(9000);
await page.screenshot({path:join(OUT,'60-phone.png')}); console.log('ok phone');
const gear = await page.$('#settingsBtn');
if (gear) { await gear.click(); await page.waitForTimeout(1200); await page.screenshot({path:join(OUT,'61-phone-settings.png')}); console.log('ok phone settings'); }
else console.log('no gear on phone');
console.log(errs.length?'ERRORS '+errs.slice(0,5).join(' | '):'no console errors');
await b.close();
