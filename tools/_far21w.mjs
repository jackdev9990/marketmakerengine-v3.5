/* 21w prod probe: THE LADDER NEVER VANISHES. Boots the live chart, then wheels the PRICE AXIS to
 * shrink the row height in two stages - rows under four device pixels (the solid-per-row far
 * view) and rows under one device pixel (the bucketed per-pixel-row far view) - and at each stage
 * scans the plot for green/red tick pixels. Before 21w those stages painted nothing: the heat
 * ramp's quiet end mixes toward the ground, so short rows vanished and the owner saw plain
 * candles where his Exo still showed ticks. OUT env names the shot directory. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) return join(root, d, sub, 'chrome.exe');
  }
  throw new Error('no chromium');
}

const OUT = join(process.cwd(), process.env.OUT || '_mrk/21w-far');
mkdirSync(OUT, { recursive: true });
const errs = [];
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 45_000 });
await page.waitForTimeout(2500);

/* Wheel on the price axis: zooms the PRICE only, so the row grid gets shorter under a constant
 * bar layout - the exact geometry of "same distance as my Exo". */
const axisWheel = (dy) => page.evaluate((deltaY) => {
  const cvs = [...document.querySelectorAll('canvas')];
  const cv = cvs.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const r = cv.getBoundingClientRect();
  cv.dispatchEvent(new WheelEvent('wheel', {
    deltaY, clientX: r.right - 12, clientY: r.top + r.height * 0.5,
    bubbles: true, cancelable: true,
  }));
}, dy).catch(() => {});

const scan = () => page.evaluate(() => {
  const cvs = [...document.querySelectorAll('canvas')];
  const cv = cvs.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const ctx = cv.getContext('2d');
  const dpr = devicePixelRatio;
  const x0 = Math.round(cv.width * 0.35), x1 = Math.round(cv.width * 0.6);
  const y0 = Math.round(cv.height * 0.15), y1 = Math.round(cv.height * 0.85);
  const img = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  let green = 0, red = 0, samples = [];
  for (let i = 0; i < img.length; i += 4) {
    const [r, g, b, a] = [img[i], img[i + 1], img[i + 2], img[i + 3]];
    if (a < 200) continue;
    if (g > r + 18 && g > b + 18 && g > 60) {
      green++;
      if (samples.length < 4 && g > 90) samples.push('#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''));
    } else if (r > g + 18 && r > b + 18 && r > 60) red++;
  }
  const diag = window.__clusDiag || {};
  return { green, red, samples, cellH: diag.cellH, bw: diag.bw };
});

const shot = (n) => page.screenshot({ path: join(OUT, `${n}.png`) });
const run = async (label, notches) => {
  for (let i = 0; i < notches; i++) { await axisWheel(120); await page.waitForTimeout(90); }
  await page.waitForTimeout(900);
  await shot(label);
  const s = await scan();
  console.log(label, JSON.stringify(s));
  return s;
};

await shot('01-boot');
const a = await run('02-rows-short', 18);
const b = await run('03-rows-subpixel', 30);
console.log('verdict:', (a.green + a.red > 2000 ? 'short-row ticks VISIBLE' : 'short-row ticks MISSING'),
  '|', (b.green + b.red > 2000 ? 'subpixel ticks VISIBLE' : 'subpixel ticks MISSING'),
  '| errors:', errs.length, errs.slice(0, 3));
await browser.close();