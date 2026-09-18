/* 21k: shoot the new landing + manual pages, desktop and phone widths. */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const errs = [];
for (const vp of [{ width: 1680, height: 950 }, { width: 390, height: 844 }]) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 100)));
  const cdp = await ctx.newCDPSession(page);
  const shot = async (n) => { const c = await cdp.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`_mrk/r21-${n}.png`, Buffer.from(c.data, 'base64')); console.log('shot', n); };
  await page.goto('https://liquiditycharts.xyz/', { waitUntil: 'networkidle', timeout: 60000 });
  await shot(vp.width < 500 ? 'k2-landing-phone' : 'k1-landing');
  await page.goto('https://liquiditycharts.xyz/manual.html', { waitUntil: 'networkidle', timeout: 60000 });
  await shot(vp.width < 500 ? 'k4-manual-phone' : 'k3-manual');
  if (vp.width < 500) {
    await page.goto('https://liquiditycharts.xyz/', { waitUntil: 'networkidle', timeout: 60000 });
    await page.evaluate(() => document.getElementById('download').scrollIntoView());
    await new Promise((r) => setTimeout(r, 400));
    await shot('k5-landing-phone-download');
  }
  await ctx.close();
}
console.log('page errors:', errs.length, errs.slice(0, 3));
await browser.close();
