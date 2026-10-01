/* 21z.53 probe: the owner reports the crosshair's bottom time readout printing 15:00:00-style
   strings (seconds always :00) even on high timeframes. Hook the canvas text calls, sweep the
   crosshair over the chart, and dump every string drawn near the bottom band so the real source
   is captured, not guessed. Run: node tools/_timedetect.mjs https://liquiditycharts.xyz */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto(`${BASE}/chart.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(3000);

/* hook both contexts' text draws; record strings + y position */
await page.evaluate(() => {
  const grab = (cvs) => {
    const ctx = cvs.getContext('2d');
    for (const m of ['fillText', 'strokeText']) {
      const orig = ctx[m].bind(ctx);
      ctx[m] = (text, x, y) => {
        (window.__texts ??= []).push({ text: String(text), x: Math.round(x), y: Math.round(y) });
        return orig(text, x, y);
      };
    }
  };
  document.querySelectorAll('canvas').forEach(grab);
});

const cv = await page.locator('canvas').first().boundingBox();
/* sweep the crosshair across three x positions at mid-height, collecting a frame each time */
for (const fx of [0.25, 0.55, 0.85]) {
  await page.evaluate(() => { window.__texts = []; });
  await page.mouse.move(cv.x + cv.width * fx, cv.y + cv.height * 0.35);
  await page.waitForTimeout(600);
  const rows = await page.evaluate(() => window.__texts ?? []);
  const bottom = rows.filter((r) => r.y > cv.height * 0.8 || /:\d\d:\d\d/.test(r.text));
  console.log(`--- crosshair at ${(fx * 100).toFixed(0)}% : strings near bottom or with seconds ---`);
  for (const r of bottom.slice(0, 24)) console.log(`  y=${r.y}  "${r.text}"`);
}
/* also switch to a high timeframe via the keyboard/UI? just report current TF */
console.log('TF visible label:', await page.evaluate(() => document.querySelector('#tfBtn')?.textContent?.trim() ?? 'n/a'));
console.log('pageerrors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();