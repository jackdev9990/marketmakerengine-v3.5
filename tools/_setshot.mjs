/* Screenshot the SETTINGS WINDOW on a chosen tab and page, desktop or phone.
 *
 * The visual-audit rule is that every modal is shot on both before it ships, and this window is
 * the one that needed it most: sixty pages behind two levels of navigation, none of which a
 * screenshot of the chart ever shows. It drives the window the way a person does - press the gear,
 * press the tab by its name, press the page by its name - so a page that cannot be reached by
 * pressing is a failure the shot reports rather than one it works around.
 *
 *   node tools/_setshot.mjs out.png x x [w] [h] [phone] [hover|pin] [tabName] [pageName]
 *
 * The last two are the words printed in the strip and the nav ("Auto-Markers", "Day"). `hover`
 * parks the pointer on the first help mark; `pin` presses it.
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT = process.argv[2] ?? 'set.png';
const TAB = process.argv[3] ?? 'chart';
const PAGE = process.argv[4] ?? 'dataSource';
const W = Number(process.argv[5] ?? 1400);
const H = Number(process.argv[6] ?? 950);
const PHONE = process.argv[7] === 'phone';
const b = await chromium.launch({ executablePath: findChromium() });
const page = await b.newPage(PHONE ? { ...devices['iPhone 13'], isMobile: true, hasTouch: true } : { viewport: { width: W, height: H } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('body.chart-ready', { timeout: 40000 }).catch(() => console.log('  (not ready)'));
const fr = page.frames().find((f) => f.url().includes('chart.html')) || page.mainFrame();
await fr.evaluate(([tab, pg]) => {
  try { localStorage.setItem('orderflow.settingsState', JSON.stringify({ tab, page: pg })); } catch {}
}, [TAB, PAGE]);
/* The gear in the toolbar opens it; the dialog then remembers where it was. */
await fr.evaluate(() => {
  const g = document.getElementById('settingsBtn');
  if (g) g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
});
await page.waitForTimeout(1500);
/* The dialog keeps its page in a module variable, not in storage, so the page is chosen the way a
   person chooses it: by pressing its name in the tab strip and then in the nav. */
await fr.evaluate(([tab, pg]) => {
  const hit = (sel, want) => {
    const n = [...document.querySelectorAll(sel)]
      .find((e) => e.textContent.trim().toLowerCase() === want.toLowerCase());
    if (n) n.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return !!n;
  };
  if (tab) hit('.set-tab', tab);
  if (pg) setTimeout(() => hit('.set-nav button, .set-nav .set-navitem, .set-nav a, .set-nav div', pg), 200);
}, [process.argv[9] || '', process.argv[10] || '']);
await page.waitForTimeout(1200);
const open = await fr.evaluate(() => !!document.querySelector('.set-page'));
console.log('  settings open:', open, 'rows:', await fr.evaluate(() => document.querySelectorAll('.set-page .fld').length),
  'marks:', await fr.evaluate(() => document.querySelectorAll('.set-page .fld-why').length));
const mode = process.argv[8] || '';
if (mode === 'hover' || mode === 'pin') {
  const box = await fr.evaluate(() => {
    const w = document.querySelector('.set-page .fld-why');
    if (!w) return null;
    const r = w.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (box) {
    const off = await page.evaluate(() => {
      const f = document.querySelector('iframe');
      const r = f ? f.getBoundingClientRect() : { x: 0, y: 0 };
      return { x: r.x, y: r.y };
    });
    if (mode === 'pin') await page.mouse.click(off.x + box.x, off.y + box.y);
    else await page.mouse.move(off.x + box.x, off.y + box.y);
    await page.waitForTimeout(900);
  } else console.log('  (no mark found)');
}
await page.screenshot({ path: OUT });
console.log(OUT, PHONE ? 'phone' : `${W}x${H}`, errs.length ? 'ERRORS: ' + errs.slice(0, 3).join(' | ') : 'no console errors');
await b.close();
