/* Capture the SAME surfaces against a git revision's stylesheets, so a before/after is a
   measurement rather than a memory. Only web/*.css is served out of the revision - the running
   server keeps serving today's modules, because a half-old module graph is not a "before", it is
   a different application. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const OUT = process.argv[2], REV = process.argv[3];
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const exe=join(root,d,sub,'chrome.exe');if(existsSync(exe))return exe;}throw new Error('no chromium');}
const browser = await chromium.launch({ executablePath: findChromium() });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 3 });
if (REV) {
  await ctx.route((url) => url.pathname.endsWith('.css'), (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\//, '');
    let body = null;
    try { body = execFileSync('git', ['show', `${REV}:web/${name}`], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch {}
    return body === null ? route.fulfill({ status: 404, body: '' })
      : route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body });
  });
}
const page = await ctx.newPage();
await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
const tag = REV ? 'before' : 'after';
const clip = async (sel, pad = 10) => page.evaluate(([s, p]) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); const x = Math.max(0, r.x - p), y = Math.max(0, r.y - p); return { x, y, width: Math.min(1680 - x, r.width + p * 2), height: Math.min(1050 - y, r.height + p * 2) }; }, [sel, pad]);
const shot = async (n, sel, pad) => { const c = await clip(sel, pad); if (!c) { console.log('MISS', n); return; } await page.screenshot({ path: join(OUT, `${tag}-${n}.png`), clip: c }); console.log('ok', tag, n); };

await page.click('#settingsBtn'); await page.waitForTimeout(1000);
const s = await page.$('.set-search');
await s.click(); await page.keyboard.type('col', { delay: 40 }); await page.waitForTimeout(600);
await shot('strip', '.set-tabs', 8);
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('.win .win-close')?.click()); await page.waitForTimeout(400);

await page.mouse.click(760, 480, { button: 'right' }); await page.waitForTimeout(600);
const rows = await page.$$('.ctxmenu .ctx-item:not(.has-sub)');
if (rows[2]) await rows[2].hover();
await page.waitForTimeout(250);
await shot('menu', '.ctxmenu', 8);
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
await page.mouse.click(300, 300); await page.waitForTimeout(300);

await page.click('#tfBtn'); await page.waitForTimeout(800);
const sel = await page.$('.pp-selwrap');
if (sel) { const b = await sel.boundingBox(); await page.screenshot({ path: join(OUT, `${tag}-pick.png`), clip: { x: b.x - 12, y: b.y - 26, width: 300, height: 100 } }); console.log('ok', tag, 'pick'); }
await browser.close();
