import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('THROW', String(e).slice(0, 150)));
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1800);
await page.locator('.mobilebar [data-act="more"]').click();
await page.waitForTimeout(500);
await page.locator('.msheet-row', { hasText: 'Bar replay' }).click();
await page.waitForTimeout(2500);
console.log(await page.evaluate(() => {
  const r = (s) => { const n = document.querySelector(s); if (!n) return 'absent'; const st = getComputedStyle(n); if (st.display === 'none') return 'display:none'; const b = n.getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)} @y${Math.round(b.y)} x${Math.round(b.x)}`; };
  const over = [...document.querySelectorAll('#replayBar *')].filter((n) => n.getBoundingClientRect().right > innerWidth + 1).map((n) => n.className + ' r=' + Math.round(n.getBoundingClientRect().right));
  const mb = document.querySelector('.mobilebar');
  const st = mb ? getComputedStyle(mb) : null;
  const kids = mb ? [...mb.children].map((n) => n.className + ' ' + Math.round(n.getBoundingClientRect().width)) : [];
  const chain = [];
  for (let n = mb; n; n = n.parentElement) {
    const c = getComputedStyle(n);
    chain.push(`${n.tagName}${n.id ? '#' + n.id : ''}.${String(n.className).slice(0,20)} pos=${c.position} tr=${c.transform} fl=${c.filter} bf=${c.backdropFilter} wc=${c.willChange} ct=${c.contain}`);
  }
  const wide = [...document.querySelectorAll('body *')].filter((n) => n.getBoundingClientRect().right > innerWidth + 1).map((n) => (n.id || n.className || n.tagName) + ' r=' + Math.round(n.getBoundingClientRect().right)).slice(0, 8);
  return { replayBar: r('#replayBar'), mobilebar: r('.mobilebar'), mbPos: st && st.position, mbDisplay: st && st.display, kids, stage: r('.stage'), scrollW: document.documentElement.scrollWidth, wide, chain,
    bodyClass: document.body.className,
    count: document.querySelectorAll('.mobilebar').length,
    all: [...document.querySelectorAll('.mobilebar')].map((n) => { const b = n.getBoundingClientRect(); const c = getComputedStyle(n); return `${Math.round(b.width)}x${Math.round(b.height)}@${Math.round(b.y)} pos=${c.position} l=${c.left} r=${c.right} b=${c.bottom}`; }),
    docH: document.documentElement.scrollHeight,
    rbScroll: document.querySelector('#replayBar')?.scrollWidth,
    rbKids: [...(document.querySelector('.rb')?.children || [])].map((n) => `${n.className || n.tagName}:${Math.round(n.getBoundingClientRect().width)} min=${getComputedStyle(n).minWidth}`),
    innerW: window.innerWidth, visualW: window.visualViewport && Math.round(window.visualViewport.width),
    scale: window.visualViewport && +window.visualViewport.scale.toFixed(3) };
}));
await page.screenshot({ path: '_mob/replay.png', clip: { x: 0, y: 770, width: 390, height: 74 } });
await b.close();
