import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT=process.argv[2];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const page=await b.newPage({viewport:{width:900,height:860},deviceScaleFactor:2});
await page.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(8000);
const panel=()=>page.frames().find(f=>/chart\.html/.test(f.url()))||page.mainFrame();
const names=['Chart','TPO Flow','Order book'];
for (let i=0;i<names.length;i++){
  try {
    await panel().locator('.tab-add').first().click({timeout:6000});
    await page.waitForTimeout(900);
    await panel().locator('.newtab-mrow, button.newtab-view').nth(i).click({timeout:6000});
    await page.waitForTimeout(6500);
    console.log('opened', names[i], 'frames:', page.frames().map(f=>f.url().split('/').pop()).join(','));
  } catch(e){
    console.log('FAILED at', names[i], String(e.message).slice(0,60));
    console.log('frames:', page.frames().map(f=>f.url().split('/').pop()).join(','));
    const d = await panel().evaluate(()=>{const a=document.querySelector('.tab-add');const r=a&&a.getBoundingClientRect();
      return {has:!!a, r:r&&{x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)},
        cover: r?String((document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)||{}).className).slice(0,40):null,
        overlays:[...document.querySelectorAll('.newtab,.win,.ctxmenu,.sheet,.msheet')].map(n=>n.className).slice(0,6)};});
    console.log('diag', JSON.stringify(d));
    await page.screenshot({path:join(OUT,'96-seqfail.png'),clip:{x:0,y:0,width:900,height:200}});
    break;
  }
}
await b.close();
