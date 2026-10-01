/* 21b desktop recon: chart chrome (top buttons), CPR (gray line + seam), trade view, replay bar. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
mkdirSync('_mrk', { recursive: true });

const context = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const shot = async (name, clip) => {
  await page.waitForTimeout(600);
  const cap = await cdp.send('Page.captureScreenshot', clip
    ? { format: 'png', clip: { ...clip, scale: 1 } }
    : { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
};

/* 1. the chart: top chrome + CPR */
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
await shot('01-chart-full');
await shot('02-topbar', { x: 0, y: 0, width: 1680, height: 92 });
await shot('03-cpr', { x: 1180, y: 0, width: 500, height: 700 });
const cpr = await page.evaluate(() => ({ edges: window.__colEdges || null }));
console.log('colEdges:', JSON.stringify(cpr));
/* hover the CPR seam to see the affordance */
if (cpr.edges?.cpr != null) {
  const box = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { x: r.x, y: r.y }; });
  await page.mouse.move(box.x + cpr.edges.cpr, box.y + 300);
  await page.waitForTimeout(400);
  await shot('04-cpr-seam-hover', { x: Math.max(0, box.x + cpr.edges.cpr - 120), y: box.y + 120, width: 260, height: 380 });
}

/* 2. the trade view */
await page.goto(BASE + '/chart.html?view=trade', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
await shot('05-trade-view');
await shot('06-trade-bottom', { x: 0, y: 550, width: 1680, height: 400 });

/* 3. replay: right-click a bar -> Replay from here */
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
const box = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(box.x + box.w * 0.5, box.y + box.h * 0.45, { button: 'right' });
await page.waitForTimeout(700);
const hit = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('body *')].filter((n) => n.textContent?.trim() === 'Replay from here' && n.children.length === 0);
  rows[rows.length - 1]?.click();
  return rows.length > 0;
});
console.log('replay menu hit:', hit);
await page.waitForTimeout(1500);
await shot('07-replay-armed');
await shot('08-replay-bar', { x: 0, y: 700, width: 1680, height: 250 });

console.log('R21 DONE');
await browser.close();
