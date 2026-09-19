/* 21k.3: shoot the lower landing sections (specs, changelog, download). */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const page = await ctx.newPage();
await page.goto('https://liquiditycharts.xyz/', { waitUntil: 'networkidle', timeout: 60000 });
for (const [id, name] of [['features', 'k10-specs'], ['download', 'k11-download'], ['changelog', 'k12-changelog']]) {
  await page.evaluate((i) => document.getElementById(i).scrollIntoView(), id);
  await page.waitForTimeout(300);
  const cdp = await ctx.newCDPSession(page);
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`tools/_mrk/r21-${name}.png`, Buffer.from(shot.data, 'base64'));
  console.log('shot', name);
}
await browser.close();
