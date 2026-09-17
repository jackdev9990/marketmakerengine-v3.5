/* AUDIT 21a: walk the phone surfaces, capture console noise + screenshots for a UX pass.
 * chart -> dock watchlist -> dock menu (hub) -> + view sheet -> news -> DOM (picker path).
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';

const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const noise = [];
page.on('pageerror', (e) => noise.push('PAGEERROR ' + String(e).slice(0, 160)));
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') noise.push(m.type().toUpperCase() + ' ' + m.text().slice(0, 160));
});
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
let n = 0;
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/a21-${String(++n).padStart(2, '0')}-${name}.png`, Buffer.from(cap.data, 'base64'));
};
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const tapSel = async (sel, text) => {
  const p = await page.evaluate(([sel, text]) => {
    let els = [...document.querySelectorAll(sel)];
    if (text) els = els.filter((e) => e.textContent.trim() === text || e.textContent.includes(text));
    els = els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4; });
    const r = els[0]?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, [sel, text ?? null]);
  if (!p) throw new Error('tapSel miss: ' + sel + ' ' + (text ?? ''));
  await tap(p.x, p.y);
  return p;
};

await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
await shot('chart');

/* dock: watchlist */
await tapSel('#dock button', 'Watchlist').catch(async () => tap(65, 816));
await page.waitForTimeout(3500);
await shot('watchlist');

/* dock: menu (hub) */
await tap(195, 836); // back to chart
await page.waitForTimeout(1500);
await tap(325, 816); // Menu
await page.waitForTimeout(2500);
await shot('hub');

/* close hub, open + sheet */
const closeHub = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button, .msheet-close, [class*=close]')].find((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && /close|×|x/i.test(e.textContent.trim()) && r.top < innerHeight / 2;
  });
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
if (closeHub) await tap(closeHub.x, closeHub.y);
await page.waitForTimeout(1000);
await tap(320, 22);
await page.waitForTimeout(1200);
await shot('view-sheet');
/* open News from the sheet */
await tapSel('.msheet-row', 'News').catch(() => {});
await page.waitForTimeout(5000);
await shot('news');

console.log('NOISE so far:', noise.length);
for (const x of noise.slice(0, 15)) console.log(' ', x);
await browser.close();
console.log('AUDIT WALK DONE');
