/* ACCEPTANCE PROBE: zoom out to a real view, then verify
 * A) CPL Day + legacy gold stored -> migration -> WHITE bars, YELLOW POC row
 * B) CPR Live DOM bars: blue/red, no bar at full span, spread of lengths. */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const pw = process.env.LOCALAPPDATA + '/ms-playwright';
const root = readdirSync(pw).filter((d) => /^chromium-\d+$/.test(d))
  .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(pw, root, readdirSync(join(pw, root)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });

async function run(tag, cplSeed) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await ctx.addInitScript((c) => {
    localStorage.setItem('orderflow.settings.v7', JSON.stringify({
      cpl: c, cprSettings: { show: true, period: 'Live DOM', textType: 'None' }
    }));
  }, cplSeed);
  const page = await ctx.newPage();
  await page.goto('https://liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const cv = await page.locator('#chart').boundingBox();
  await page.mouse.move(cv.x + cv.width * 0.7, cv.y + cv.height * 0.5);
  for (let i = 0; i < 26; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(50); }
  await page.waitForTimeout(2500);

  const out = await page.evaluate(() => {
    const c = document.getElementById('chart');
    const r = c.getBoundingClientRect();
    const W = Math.floor(r.width), H = Math.floor(r.height);
    const ctx2 = c.getContext('2d');
    const px = (x, y) => Array.from(ctx2.getImageData(x, y, 1, 1).data).slice(0, 3);
    // CPL: per y-row the leading bar run from x=0 (bars grow rightward from the left edge)
    const classes = { white: 0, gray: 0, gold: 0, yellowPoc: 0, candle: 0, bg: 0 };
    let maxBarLen = 0;
    for (let y = 20; y < H - 60; y++) {
      const [R, G, B] = px(0, y);
      if (R < 8 && G < 8 && B < 8) { classes.bg++; continue; }
      if (R > 235 && G > 235 && B > 235) classes.white++;
      else if (R > 110 && Math.abs(R - G) < 15 && Math.abs(G - B) < 15) classes.gray++;
      else if (R > 150 && G > 110 && B < 80) classes.gold++;
      else if (R > 190 && G > 190 && B < 160) classes.yellowPoc++;
      else classes.candle++;
      // bar length: contiguous non-bg from x=0
      let len = 0;
      while (len < 90) { const p = px(len, y); if (p[0] < 8 && p[1] < 8 && p[2] < 8) break; len++; }
      if (len > maxBarLen) maxBarLen = len;
    }
    // CPR DOM: blue/red run lengths from the right edge
    const fam = (p) => (p[2] > 90 && p[2] >= p[0] + 25) ? 'b' : (p[0] > 90 && p[0] >= p[2] + 25) ? 'r' : null;
    const lens = [];
    for (let y = 20; y < H - 60; y++) {
      let len = 0, f = null;
      for (let x = W - 2; x > W - 90; x--) {
        const ff = fam(px(x, y));
        if (ff && (!f || ff === f)) { f = ff; len++; } else if (len) break;
      }
      if (len) lens.push(len);
    }
    lens.sort((a, b) => b - a);
    const pct = (n) => Math.round(100 * n / 88) + '%';
    return {
      vpCount: window.__vp()?.count,
      stored: JSON.parse(localStorage.getItem('orderflow.settings.v7')).cpl,
      classes, maxBarLenPct: Math.round(100 * maxBarLen / 90) + '%',
      dom: { bars: lens.length, top: lens.slice(0, 5).map(pct), bottom: lens.slice(-3).map(pct),
        median: lens.length ? pct(lens[Math.floor(lens.length / 2)]) : '-', atCap: lens.filter((n) => n >= 87).length },
    };
  });
  console.log(tag, JSON.stringify(out, null, 1));
  const b = await page.locator('#chart').boundingBox();
  await page.screenshot({ path: `${tag}-L.png`, clip: { x: b.x, y: b.y, width: 130, height: b.height } });
  await page.screenshot({ path: `${tag}-R.png`, clip: { x: b.x + b.width - 130, y: b.y, width: 130, height: b.height } });
  await ctx.close();
}

await run('acc-day', { show: true, period: 'Day', color: '#fbc200' });
await browser.close();
