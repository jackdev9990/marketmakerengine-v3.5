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
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });

await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(6000);
const edges = await page.evaluate(() => ({ ...window.__colEdges }));
const o = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height }; });
console.log('o:', JSON.stringify(o), 'edges:', JSON.stringify(edges));

const grab = () => page.evaluate(([sx, sy]) => {
  const cv = document.getElementById('chart');
  const ctx = cv.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const d = ctx.getImageData(Math.round(sx * dpr) - 12, Math.round(sy * dpr) - 12, 24, 24);
  let sum = 0;
  for (let i = 0; i < d.data.length; i += 4) sum += d.data[i] + d.data[i + 1] + d.data[i + 2];
  return sum;
}, [edges.cpr, Math.round(o.h / 2)]);

await page.mouse.move(o.x + edges.cpr - 60, o.y + 300);
await page.waitForTimeout(700);
const cold = await grab();
await page.mouse.move(o.x + edges.cpr, o.y + 300);
await page.mouse.move(o.x + edges.cpr + 2, o.y + 300);
await page.waitForTimeout(900);
const warm = await grab();
console.log('pixel sum cold/warm:', cold, warm, 'delta:', warm - cold);
console.log('errors:', errs.length ? errs.join(' | ') : 'none');
console.log('R21E DONE');
await browser.close();
