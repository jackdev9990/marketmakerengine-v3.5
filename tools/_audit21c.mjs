/* AUDIT 21c: desktop through real doors: Open a view -> DOM -> ladder right-click menu; Menu -> Settings. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const noise = [];
page.on('pageerror', (e) => noise.push('PAGEERROR ' + String(e).slice(0, 160)));
mkdirSync('_mrk', { recursive: true });
const cdp = await (await page.context()).newCDPSession(page);
let n = 0;
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/c21-${String(++n).padStart(2, '0')}-${name}.png`, Buffer.from(cap.data, 'base64'));
};
const clickText = async (sel, text) => {
  const ok = await page.evaluate(([sel, text]) => {
    const match = (e) => e.textContent.trim() === text
      || e.getAttribute('aria-label') === text || e.title === text;
    const b = [...document.querySelectorAll(sel)].find((e) => match(e) && e.getBoundingClientRect().width > 0);
    if (!b) return false;
    b.click();
    return true;
  }, [sel, text]);
  if (!ok) throw new Error('clickText miss: ' + text);
};

await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
await clickText('button', 'New tab');
await page.waitForTimeout(1200);
await shot('newtab-rows');
await clickText('.newtab-mrow', 'DOM');
await page.waitForTimeout(6000);
await shot('dom-desktop');

/* ladder right-click menu */
const cv = await page.evaluate(() => {
  const c = [...document.querySelectorAll('canvas')].find((c) => c.getBoundingClientRect().height > 300);
  const r = c?.getBoundingClientRect();
  return r ? { x: r.left + 200, y: r.top + 200 } : null;
});
if (cv) {
  await page.mouse.click(cv.x, cv.y, { button: 'right' });
  await page.waitForTimeout(900);
  const menu = await page.evaluate(() => {
    const els = [...document.querySelectorAll('body *')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 120 && r.height > 100 && e.children.length > 2 && (e.className + '').toLowerCase().includes('menu');
    });
    const all = [];
    for (const e of els) for (const r of e.querySelectorAll('button, [role], div')) {
      const t = r.textContent.trim();
      if (t && t.length < 50 && r.getBoundingClientRect().height > 0 && r.children.length === 0) all.push(t);
    }
    return [...new Set(all)].slice(0, 30);
  });
  console.log('ladder menu:', JSON.stringify(menu).slice(0, 900));
  await shot('ladder-menu');
  await page.mouse.click(30, 850);
  await page.waitForTimeout(400);
}

/* Menu -> Settings */
await clickText('button', 'Menu');
await page.waitForTimeout(1200);
await shot('menu-open');
const setRow = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button, [role], a, div')].find((e) => {
    const t = e.textContent.trim();
    return /^Settings$/.test(t) && e.getBoundingClientRect().width > 0 && e.children.length <= 2;
  });
  if (!b) return null;
  b.click();
  return true;
});
console.log('settings row clicked:', setRow);
await page.waitForTimeout(2500);
await shot('settings');
const heads = await page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,[class*=title],[class*=head]')]
  .filter((e) => e.getBoundingClientRect().width > 0)
  .map((e) => e.textContent.trim()).filter((t) => t && t.length < 40));
console.log('settings heads:', JSON.stringify([...new Set(heads)].slice(0, 20)));

console.log('NOISE:', noise.length, noise.slice(0, 8).join(' | '));
await browser.close();
console.log('AUDIT DESKTOP C DONE');
