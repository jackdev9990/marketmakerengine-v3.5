/* PROBE 21d: news pills are plain - white text, default type, no odometer, no tone colors.
 * 20u fix: switching the pill mode in settings must apply LIVE (no reload) - the owner's report. */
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
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/s46-21d-${name}.png`, Buffer.from(cap.data, 'base64'));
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

/* the owner's state: Symbol-only pills, then he adds prices in settings */
await page.addInitScript(() => localStorage.setItem('orderflow.news.pills.v1', JSON.stringify('sym')));
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 320, y: 22.5 }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForSelector('.msheet', { timeout: 10000 });
await page.waitForTimeout(900);
await page.evaluate(() => {
  const leaves = [...document.querySelectorAll('.msheet *')].filter((r) => r.textContent.trim() === 'News');
  let n = leaves[leaves.length - 1];
  for (let k = 0; k < 5 && n.parentElement; k++) { n = n.parentElement; if (n.getBoundingClientRect().height >= 34) break; }
  const r = n.getBoundingClientRect();
  return r;
}).then(async (p) => {
  if (!p) throw new Error('no News row');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
});
await page.waitForSelector('.nw-root', { timeout: 20000 });
await page.waitForFunction(() => document.querySelectorAll('.nw-pill').length > 0, null, { timeout: 20000 });
await page.waitForTimeout(4000);
const check = await page.evaluate(() => {
  const px = [...document.querySelectorAll('.nw-pill-px')];
  const odCols = document.querySelectorAll('.od-c').length;
  const tones = document.querySelectorAll('.nw-pill-pct.up, .nw-pill-pct.down, .nw-sympx.up, .nw-sympx.down').length;
  const colored = px.filter((e) => {
    const c = getComputedStyle(e).color;
    const [r, g, b] = c.match(/\d+/g).map(Number);
    return Math.abs(r - g) > 40 || Math.abs(g - b) > 40;   // anything not white/grey
  }).length;
  const sample = px.slice(0, 3).map((e) => e.textContent);
  return { pills: px.length, filledCount: px.filter((e) => !e.classList.contains('dim')).length, odCols, tones, colored, sample };
});
console.log('sym-mode pills (expect 0 px):', JSON.stringify(check));

/* THE FIX UNDER TEST: gear (the LAST nw-tool) -> Price and % -> price slots appear LIVE */
await page.evaluate(() => {
  const tools = [...document.querySelectorAll('.ctl.nw-tool')];
  tools[tools.length - 1].click();
});
await page.waitForSelector('.nw-panel:not([hidden])', { timeout: 8000 });
await tapSel('.nw-panel button', 'Price and %');
await page.waitForTimeout(1200);
const after = await page.evaluate(() => ({
  px: document.querySelectorAll('.nw-pill-px').length,
  filled: document.querySelectorAll('.nw-pill-px:not(.dim)').length,
  pct: [...document.querySelectorAll('.nw-pill-pct')].filter((e) => !e.hidden).length,
}));
console.log('after mode switch (live):', JSON.stringify(after));
console.log((after.px > 0 && after.px === after.filled + 0 ? 'LIVE OK' : 'LIVE ' + (after.px > 0 ? 'OK (some awaiting quotes)' : 'FAIL')));
/* the 4th segment must be visible after the wrap fix, not clipped/hidden */
const segRects = await page.evaluate(() =>
  [...document.querySelectorAll('.nw-segbtn')].slice(0, 4).map((b) => {
    const r = b.getBoundingClientRect();
    return { t: b.textContent.trim(), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }),
);
console.log('segments:', JSON.stringify(segRects));
const clipped = segRects.some((s) => s.w === 0 || s.h === 0);
console.log(clipped ? 'SEG CLIPPED' : 'SEG OK');
await shot('mode-live');
const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
writeFileSync('_mrk/s46-21d-news-plain.png', Buffer.from(cap.data, 'base64'));
console.log('errors:', errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
console.log('PROBE21D DONE');
