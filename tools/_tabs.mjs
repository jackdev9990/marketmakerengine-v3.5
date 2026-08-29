import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT=process.argv[2];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const b=await chromium.launch({executablePath:findChromium()});
const page=await b.newPage({viewport:{width:900,height:860},deviceScaleFactor:2});
const errs=[]; page.on('pageerror',e=>errs.push(String(e)));
await page.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(7000);
const state = async (tag) => {
  const s = await page.evaluate(() => {
    const add = document.querySelector('.tab-add');
    const strip = add && add.parentElement;
    const r = add && add.getBoundingClientRect();
    const sr = strip && strip.getBoundingClientRect();
    return { tabs: document.querySelectorAll('.tab').length,
      add: r && {x:Math.round(r.x),w:Math.round(r.width),visible: r.width>0 && r.x < innerWidth},
      strip: sr && {x:Math.round(sr.x),w:Math.round(sr.width),scrollW: strip.scrollWidth, clientW: strip.clientWidth},
      addCls: add && add.className };
  });
  console.log(tag, JSON.stringify(s));
  return s;
};
await state('start');
for (let i = 0; i < 6; i++) {
  try {
    await page.locator('.tab-add').first().click({ timeout: 5000 });
    await page.waitForTimeout(700);
    const rows = await page.locator('.newtab-mrow, button.newtab-view').all();
    if (!rows[i + 1]) { console.log('no row', i); await page.keyboard.press('Escape'); break; }
    await rows[i + 1].click({ timeout: 5000 });
    await page.waitForTimeout(2500);
    await state('after ' + (i + 1));
  } catch (e) { console.log('STOPPED at', i, String(e.message).slice(0, 60)); await state('at failure'); break; }
}
await page.screenshot({ path: join(OUT, '90-tabs.png'), clip: { x: 0, y: 0, width: 900, height: 120 } });
console.log(errs.length ? 'ERRORS ' + errs.slice(0,4).join(' | ') : 'no page errors');
await b.close();
