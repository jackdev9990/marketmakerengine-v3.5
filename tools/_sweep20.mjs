/* SWEEP 20: full visual QA run - every major phone screen, screenshot each for review. */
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
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
const shot = async (name) => {
  await page.waitForTimeout(600);
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/sw-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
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
};
const wake = async () => { await tap(195, 836); await page.waitForTimeout(900); };
const closeSheet = async () => {
  try { await page.evaluate(() => document.querySelector('.msheet-close')?.click()); } catch {}
  await page.waitForTimeout(700);
};

await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
await shot('01-chart-fresh');

await wake();
await shot('02-chrome-awake');

/* view sheet */
let plus = null;
for (let k = 0; k < 10 && !plus; k++) {
  plus = await page.evaluate(() => {
    const b = document.querySelector('.mtabs-add');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return r.width > 4 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });
  if (!plus) { await wake(); }
}
if (plus) {
  await tap(plus.x, plus.y);
  await page.waitForSelector('.msheet', { timeout: 8000 });
  await page.waitForTimeout(900);
  await shot('03-view-sheet');
  /* news from the sheet */
  const newsRow = await page.evaluate(() => {
    const leaves = [...document.querySelectorAll('.msheet *')].filter((r) => r.textContent.trim() === 'News');
    let n = leaves[leaves.length - 1];
    if (!n) return null;
    for (let k = 0; k < 5 && n.parentElement; k++) { n = n.parentElement; if (n.getBoundingClientRect().height >= 34) break; }
    const r = n.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (newsRow) {
    await tap(newsRow.x, newsRow.y);
    await page.waitForSelector('.nw-root', { timeout: 20000 });
    await page.waitForTimeout(4000);
    await shot('04-news');
    /* news settings panel */
    await page.evaluate(() => {
      const tools = [...document.querySelectorAll('.ctl.nw-tool')];
      tools[tools.length - 1].click();
    });
    await page.waitForSelector('.nw-panel:not([hidden])', { timeout: 8000 });
    await page.waitForTimeout(1500);
    await shot('05-news-settings');
    await closeSheet();
  } else { await closeSheet(); }
} else { console.log('no + button, skipping sheet flow'); }

/* picker via tab title */
try {
  await wake();
  await tapSel('.mtab.on');
  await page.waitForTimeout(1200);
  await shot('06-picker-or-tf');
  const back = await page.evaluate(() => !!document.querySelector('.ipp-root, .msheet'));
  if (back) await tapSel('.msheet-close, .ipp-close') .catch(async () => { await tap(30, 30); });
  await page.waitForTimeout(600);
} catch (e) { console.log('picker step:', String(e).slice(0, 80)); }

/* watchlist via dock */
try {
  await wake();
  await tapSel('.dock > *', 'Watchlist');
  await page.waitForTimeout(2500);
  await shot('07-watchlist');
} catch (e) { console.log('watchlist step:', String(e).slice(0, 80)); }

/* menu via dock */
try {
  await wake();
  await tapSel('.dock > *', 'Menu');
  await page.waitForTimeout(2500);
  await shot('08-menu');
} catch (e) { console.log('menu step:', String(e).slice(0, 80)); }

/* timeframe wheel */
try {
  await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  await wake();
  await tapSel('.mtab.on .mtab-tf').catch(async () => { await tapSel('.mtab-tf'); });
  await page.waitForTimeout(1200);
  await shot('09-wheel');
} catch (e) { console.log('wheel step:', String(e).slice(0, 80)); }

console.log('errors:', errs.length, errs.slice(0, 3));
console.log('SWEEP DONE');
await browser.close();
