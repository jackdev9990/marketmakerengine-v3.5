/* The phone build, surface by surface. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT=process.argv[2];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
const page=await ctx.newPage();
const errs=[]; page.on('pageerror',e=>errs.push(String(e))); page.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
await page.goto('http://localhost:8080/',{waitUntil:'domcontentloaded',timeout:60000});
await page.waitForTimeout(11000);
const shot = async (n) => { await page.screenshot({path:join(OUT,'P-'+n+'.png')}); console.log('ok', n); };
await shot('01-chart');
const dump = await page.evaluate(() => {
  const fr = [...document.querySelectorAll('iframe')].map(f=>f.src);
  return { frames: fr, ids: [...document.querySelectorAll('[id]')].map(e=>e.id).slice(0,40) };
});
console.log(JSON.stringify(dump).slice(0,400));
const panel = () => page.frames().find(f=>/chart\.html/.test(f.url())) || page.mainFrame();
const buttons = await panel().evaluate(() => [...document.querySelectorAll('button')].map(b => `${b.id||''}|${(b.className||'').slice(0,26)}|${(b.title||b.getAttribute('aria-label')||'').slice(0,22)}|${(b.textContent||'').trim().slice(0,10)}`).slice(0,40));
console.log(buttons.join('\n'));
console.log(errs.length?'ERRORS '+errs.slice(0,4).join(' | '):'no console errors');
await b.close();
