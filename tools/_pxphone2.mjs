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
const tap = async (sel) => {
  const e = await page.$(sel);
  if (!e) { console.log('MISS', sel); return false; }
  try { await e.scrollIntoViewIfNeeded({ timeout: 3000 }); } catch {}
  try { await e.tap({ timeout: 4000 }); }
  catch { try { await e.click({ timeout: 4000, force: true }); } catch (err) { console.log('SKIP', sel, String(err.message).slice(0, 34)); return false; } }
  await page.waitForTimeout(1100);
  return true;
};
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.mouse.click(195, 780); await page.waitForTimeout(400); };

if (await tap('.mtabs-more')) await shot('02-menu');
await close();
if (await tap('.mtabs-add')) await shot('03-views');
await close();
if (await tap('#settingsBtn')) await shot('04-settings');
await close();
if (await tap('#indicatorsBtn')) await shot('05-indicators');
await close();
if (await tap('#tfBtn')) await shot('06-period');
await close();
if (await tap('#themeBtn')) await shot('07-theme');
await close();
if (await tap('#symBtn')) await shot('08-symbols');
await close();
if (await tap('#moreBtn')) await shot('09-more');
await close();
console.log(errs.length?'ERRORS '+errs.slice(0,5).join(' | '):'no console errors');
await b.close();
