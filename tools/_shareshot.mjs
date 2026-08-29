/* The image this instrument travels as. It is the one artefact of this product that strangers see,
   so it gets looked at rather than assumed - and the crop is tuned to a layout that changes. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const out=process.argv[2]??'share.png';
const b=await chromium.launch({executablePath:findChromium()});
const ctx=await b.newContext({viewport:{width:1500,height:940},acceptDownloads:true});
const p=await ctx.newPage();
await p.goto(process.env.LC_ORIGIN??'http://localhost:8080',{waitUntil:'domcontentloaded'});
await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({tabs:[{fresh:true,name:'New Tab'}],active:0})),'orderflow.tabs.v2');
await p.reload({waitUntil:'domcontentloaded'});
const f=p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
await f.getByText(/^(Liq Map|Liquidation map)$/).first().click({timeout:20000});
await p.waitForTimeout(9000);
/* The button copies to the clipboard where it can, which a headless pass cannot read back - so the
   composition is called directly and its data URL written out. Same function, same crop, same
   strip: what is saved here is what a reader would paste. */
const fr=p.frames().find(x=>x.url().includes('chart.html'));
const url=await fr.evaluate(async () => {
  const mod = await import('./lib/liqshot.js');
  const cv = document.querySelector('.lv-canvas');
  const out2 = mod.composeShot(cv, {
    coin: 'BTC', instrument: 'Liquidation levels', window: '1H',
    ms: Date.now(), host: 'liquiditycharts.xyz', cropTop: 29,
  });
  return out2.toDataURL('image/png');
}).catch((e) => String(e));
if (typeof url === 'string' && url.startsWith('data:image')) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log('saved', out);
} else {
  console.log('shareImage did not return an image:', String(url).slice(0, 200));
}
await b.close();
