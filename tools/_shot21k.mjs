/* 21h prod check: the phone hub's Trade CTA opens the TRADE COLUMN (not the DOM, no instrument
 * picker), nearly full-screen wide, with 0 page errors. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
const cdp = await context.newCDPSession(page);
mkdirSync('_mrk', { recursive: true });
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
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
  if (!p) throw new Error('tapSel miss: ' + sel);
  await tap(p.x, p.y);
};
/* menu -> Trade CTA */
await tap(195, 836); await page.waitForTimeout(900);
await tapSel('.dock > *', 'Menu');
await page.waitForSelector('.ahub-body', { timeout: 8000 });
await page.waitForTimeout(600);
const cta = await page.evaluate(() => {
  const c = document.querySelector('.ahub-cta');
  const r = c.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: c.textContent.trim() };
});
console.log('CTA:', JSON.stringify(cta));
await tap(cta.x, cta.y);
await page.waitForTimeout(2500);
const state = await page.evaluate(() => {
  const p = document.querySelector('.tradepanel');
  const r = p ? p.getBoundingClientRect() : null;
  return {
    panel: !!p,
    w: r ? Math.round(r.width) : 0,
    vw: innerWidth,
    hidden: p ? p.hidden : null,
    head: p ? (p.querySelector('.tp-coin')?.textContent || p.textContent.slice(0, 60)) : null,
    bookOpened: !!document.querySelector('.bookview'),
  };
});
console.log('state:', JSON.stringify(state));
const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
writeFileSync('_mrk/r21-h1-trade.png', Buffer.from(cap.data, 'base64'));
/* and the toggle closes it again */
const closeBtn = await page.evaluate(() => {
  const b = [...document.querySelectorAll('.tradepanel button, .tradepanel [role=button], .tradepanel .tp-head *')]
    .find((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && /close|x|×/i.test(e.getAttribute('aria-label') || ''); });
  if (!b) return false;
  const r = b.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
if (closeBtn) { await tap(closeBtn.x, closeBtn.y); await page.waitForTimeout(1200); }
console.log('after close:', JSON.stringify(await page.evaluate(() => ({ panel: !!document.querySelector('.tradepanel') }))));
console.log('page errors:', errs.length, errs.slice(0, 2));
await browser.close();
