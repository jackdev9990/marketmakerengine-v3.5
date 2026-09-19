/* 21k.6: does the CPR/CPL column seam drag still work on prod? Read window.__colEdges, drag the
 * CPR seam right ~80px, read again - the cpr edge x must move and the width setting must grow. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(5000);
const edges0 = await page.evaluate(() => JSON.stringify(window.__colEdges || null));
const w0 = await page.evaluate(() => localStorage.getItem('orderflow.settings.v1'));
console.log('colEdges before:', edges0);
const e = JSON.parse(edges0 || '{}');
const rect = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { left: r.left, top: r.top }; });
console.log('canvas rect:', JSON.stringify(rect));
if (e.cpr != null) {
  // CPR edge sits near the RIGHT wall; grab 2px left of it and drag right 80px (cpr grows toward the bars = drag left? try both, report)
  const before = e.cpr;
  await page.mouse.move(rect.left + before - 2, 430);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(rect.left + before - 2 + i * 10, 430, { steps: 2 }); await page.waitForTimeout(25); }
  await page.mouse.up();
  await page.waitForTimeout(400);
  const edges1 = await page.evaluate(() => JSON.stringify(window.__colEdges || null));
  console.log('colEdges after CPR drag right+80:', edges1);
  // now drag LEFT 160px
  const e1 = JSON.parse(edges1);
  await page.mouse.move(rect.left + e1.cpr - 2, 430);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) { await page.mouse.move(rect.left + e1.cpr - 2 - i * 10, 430, { steps: 2 }); await page.waitForTimeout(25); }
  await page.mouse.up();
  await page.waitForTimeout(400);
  console.log('colEdges after CPR drag left+160:', await page.evaluate(() => JSON.stringify(window.__colEdges || null)));
}
if (e.cpl != null) {
  const before = e.cpl;
  await page.mouse.move(rect.left + before - 2, 430);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(rect.left + before - 2 + i * 10, 430, { steps: 2 }); await page.waitForTimeout(25); }
  await page.mouse.up();
  await page.waitForTimeout(400);
  console.log('colEdges after CPL drag right+80:', await page.evaluate(() => JSON.stringify(window.__colEdges || null)));
}
console.log('page errors:', errs.length, errs.slice(0, 2));
// visual proof: the grips are ALWAYS drawn now - crop the strip around each column edge
const e2 = JSON.parse(await page.evaluate(() => JSON.stringify(window.__colEdges || null)));
for (const [name, ex] of [['cpl', e2.cpl], ['cpr', e2.cpr]]) {
  if (ex == null) continue;
  await page.screenshot({ path: join('_mrk', 'r21-grip-' + name + '.png'),
    clip: { x: rect.left + ex - 60, y: 300, width: 120, height: 320 } });
  console.log('grip shot:', name, 'at canvas x', ex);
}
await browser.close();
