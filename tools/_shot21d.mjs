/* 21b part 3: float the replay transport, probe the CPR seam grip. */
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
  await page.waitForTimeout(500);
  const cap = await cdp.send('Page.captureScreenshot', clip ? { format: 'png', clip: { ...clip, scale: 1 } } : { format: 'png' });
  writeFileSync(`_mrk/r21-${name}.png`, Buffer.from(cap.data, 'base64'));
  console.log('shot', name);
};
page.on('pageerror', (e) => console.log('PAGEERROR:', String(e).slice(0, 160)));

await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);

/* 1. CPR seam grip: park the pointer on the seam, shoot a tall crop around it */
const edges = await page.evaluate(() => ({ ...window.__colEdges }));
console.log('colEdges:', JSON.stringify(edges));
const o = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height }; });
await page.mouse.move(o.x + edges.cpr, o.y + 300);
await page.mouse.move(o.x + edges.cpr + 2, o.y + 300);
await page.waitForTimeout(800);
const hot = await page.evaluate(() => ({
  cursor: document.getElementById('chart').style.cursor,
  dbg: globalThis.__dbgMove,
}));
console.log('seam hot state:', JSON.stringify(hot));
await shot('20-seam-hot', { x: edges.cpr - 130, y: 0, width: 260, height: o.h });

/* 2. replay: arm, then drag the grip up into the chart */
const box = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(box.x + box.w * 0.5, box.y + box.h * 0.45, { button: 'right' });
await page.waitForTimeout(700);
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('body *')].filter((n) => n.textContent?.trim() === 'Replay from here' && n.children.length === 0);
  rows[rows.length - 1]?.click();
});
await page.waitForTimeout(1500);
const grip = await page.evaluate(() => {
  const g = document.querySelector('.rb-grip');
  if (!g) return null;
  const r = g.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
console.log('grip at:', JSON.stringify(grip));
await page.mouse.move(grip.x, grip.y);
await page.mouse.down();
await page.mouse.move(grip.x + 120, grip.y - 320, { steps: 14 });
await page.mouse.up();
await page.waitForTimeout(800);
const floated = await page.evaluate(() => {
  const b = document.querySelector('.rb');
  const r = b.getBoundingClientRect();
  return { cls: b.className, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), stored: localStorage.getItem('orderflow.replayFloat.v1') };
});
console.log('floated:', JSON.stringify(floated));
await shot('21-replay-float');
/* controls still work while floated: step forward twice, read the position */
const pos1 = await page.evaluate(() => document.querySelector('.rb-pos')?.textContent);
await page.click('.rb-btn:nth-child(5)'); // fwd
await page.waitForTimeout(300);
await page.click('.rb-btn:nth-child(5)');
await page.waitForTimeout(400);
const pos2 = await page.evaluate(() => document.querySelector('.rb-pos')?.textContent);
console.log('pos before/after step:', pos1, '->', pos2);

/* 3. reload: the float is remembered, transport still drives */
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
const box2 = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(box2.x + box2.w * 0.5, box2.y + box2.h * 0.45, { button: 'right' });
await page.waitForTimeout(700);
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('body *')].filter((n) => n.textContent?.trim() === 'Replay from here' && n.children.length === 0);
  rows[rows.length - 1]?.click();
});
await page.waitForTimeout(1500);
const again = await page.evaluate(() => {
  const b = document.querySelector('.rb');
  const r = b.getBoundingClientRect();
  return { cls: b.className, x: Math.round(r.x), y: Math.round(r.y) };
});
console.log('after reload:', JSON.stringify(again));
await shot('22-replay-float-restored');
/* dock it back with a double-click on the grip */
const g2 = await page.evaluate(() => { const r = document.querySelector('.rb-grip').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await page.mouse.dblclick(g2.x, g2.y);
await page.waitForTimeout(500);
const docked = await page.evaluate(() => {
  const b = document.querySelector('.rb');
  const r = b.getBoundingClientRect();
  return { cls: b.className, y: Math.round(r.y), stored: localStorage.getItem('orderflow.replayFloat.v1') };
});
console.log('docked again:', JSON.stringify(docked));

console.log('R21C DONE');
await browser.close();
