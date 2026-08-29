import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const OUT = process.argv[2];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const clipOf = async (sel, pad = 12) => page.evaluate(([s,p]) => {
  const e = document.querySelector(s); if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: Math.max(0, r.x - p), y: Math.max(0, r.y - p), width: Math.min(1680, r.width + p*2), height: Math.min(1050, r.height + p*2) };
}, [sel, pad]);
const shot = async (n, sel, pad) => {
  const clip = sel ? await clipOf(sel, pad ?? 12) : null;
  if (sel && !clip) { console.log('MISS', n, sel); return; }
  await page.screenshot({ path: join(OUT, n + '.png'), ...(clip ? { clip } : {}) });
};

/* menus on the toolbar */
await page.click('#settingsBtn'); await page.waitForTimeout(900);
await shot('10-settings-win', '.win.focused', 16);
const s = await page.$('.set-search');
await s.click(); await page.keyboard.type('col', { delay: 50 }); await page.waitForTimeout(600);
await shot('11-search-strip', '.set-tabs', 16);
await shot('12-search-ac', '.set-ac', 16);
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
/* close settings */
const okBtn = await page.$('.set-foot button, .win-foot button');
await page.evaluate(() => { const w = document.querySelector('.win.focused .win-close, .win .win-close'); if (w) w.click(); });
await page.waitForTimeout(500);

/* right-click chart menu */
await page.mouse.click(700, 500, { button: 'right' }); await page.waitForTimeout(600);
await shot('13-context', '.menu', 16);
await page.keyboard.press('Escape'); await page.waitForTimeout(300);

/* indicators */
const ind = await page.$('text=Indicators');
if (ind) { await ind.click(); await page.waitForTimeout(800); await shot('14-indicators', '.win.focused, .menu', 16); await page.keyboard.press('Escape'); }
await page.waitForTimeout(400);

/* period chevron */
const chev = await page.$('#tfMore, .tf-more, [title*="period" i]');
if (chev) { await chev.click(); await page.waitForTimeout(600); await shot('15-period', '.menu, .period-sheet', 16); await page.keyboard.press('Escape'); }

/* overflow ... */
const more = await page.$('#moreBtn, [title*="More" i]');
if (more) { await more.click(); await page.waitForTimeout(600); await shot('16-more', '.menu', 16); await page.keyboard.press('Escape'); }
console.log(errs.length ? 'ERRORS ' + errs.slice(0,6).join(' | ') : 'no console errors');
await browser.close();
