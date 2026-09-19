/* 21k.4: soak the live ticker strip - wait for real prints, shoot, count page errors. */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('https://liquiditycharts.xyz/', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(12000);   // let prints accumulate
const tick = await page.evaluate(() => document.getElementById('tick').textContent.replace(/\s+/g, ' ').trim());
console.log('TICKER:', tick);
const cdp = await ctx.newCDPSession(page);
const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
writeFileSync('tools/_mrk/r21-k13-ticker.png', Buffer.from(shot.data, 'base64'));
console.log('page errors:', errors.length, errors.slice(0, 3));
await browser.close();
