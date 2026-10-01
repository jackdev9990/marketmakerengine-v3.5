/* 21d: look at the OI pane and the CVD line the way the owner sees them. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
mkdirSync('_mrk', { recursive: true });
const context = await browser.newContext({ viewport: { width: 1680, height: 950 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const shot = async (name, clip, scale = 2) => {
  await page.waitForTimeout(400);
  const cap = await cdp.send('Page.captureScreenshot', clip ? { format: 'png', clip: { ...clip, scale } } : { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
};
page.on('pageerror', (e) => console.log('PAGEERROR:', String(e).slice(0, 160)));
/* the owner's panes: OI + delta/CVD, at his kind of zoom */
await context.addInitScript(() => {
  const K = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(K) || '{}');
  const setp = (p, v) => { const ks = p.split('.'); let c = s; while (ks.length > 1) { c[ks[0]] = c[ks[0]] || {}; c = c[ks[0]]; ks.shift(); } c[ks[0]] = v; };
  for (const p of ['oi.show', 'dbars.show', 'vol.show', 'fpbs.show', 'data.enableOiData']) setp(p, true);
  setp('dbars.mode', 'CVD');
  setp('dbars.showCvdLine', true);
  localStorage.setItem(K, JSON.stringify(s));
});

await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
/* turn on the FPBS text-decision recorder before the next frames */
await page.evaluate(() => { globalThis.__fpbsOn = 1; });
await page.mouse.move(700, 430);
for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(60); }
await page.waitForTimeout(800);
const diag = await page.evaluate(() => ({
  vp: globalThis.__vp ? globalThis.__vp() : null,
  bw: window.__clusDiag ? window.__clusDiag.bw : null,
  fpbs: globalThis.__fpbsDbg || null,
  dpr: window.devicePixelRatio,
}));
console.log(JSON.stringify(diag, null, 1));
await shot('g1-full', null, 1);
/* the pane stack under the price pane */
const h = 950;
await shot('g2-panes', { x: 0, y: Math.round(h * 0.5), width: 1680, height: Math.round(h * 0.5) });
/* OI pane close-up at 2x for the gap question */
await shot('g3-oi-close', { x: 300, y: Math.round(h * 0.5), width: 900, height: 200 });
await browser.close();
