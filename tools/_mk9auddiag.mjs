/* Reproduce the audit's own load, twice, and say what the page actually holds. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
let exe = '';
for (const d of dirs) for (const sub of readdirSync(join(root,d))) { if (sub.startsWith('chrome-') && existsSync(join(root,d,sub,'chrome.exe'))) exe ||= join(root,d,sub,'chrome.exe'); }
const FLAGS = [...new Set((readFileSync('web/app.js','utf8').match(/orderflow\.migrated\.[A-Za-z0-9]+/g)||[]))];
const browser = await chromium.launch({ executablePath: exe });
async function load(patch, name) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.addInitScript(([p, date, flags, tf, tick]) => {
    for (const f of flags) localStorage.setItem(f, '1');
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const set = (path, v) => { const a = path.split('.'); let o = s; for (const k of a.slice(0,-1)) o = (o[k] = o[k] || {}); o[a[a.length-1]] = v; };
    for (const [k, v] of p) set(k, v);
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [{ venue:'bybit', symbol:'BTCUSD', market:'inverse perp', timeframe: tf, tick, date, followNow: false }], active: 0 }));
  }, [patch, '2026-08-23', FLAGS, '15m', 10]);
  await page.goto('http://localhost:8080/chart.html?panel=p1', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);
  const state = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    const cv = document.querySelector('canvas');
    return { show: s.vwap && s.vwap.show, color: s.vwap && s.vwap.color, w: cv && cv.width, h: cv && cv.height,
             canvases: document.querySelectorAll('canvas').length };
  });
  const buf = await page.screenshot();
  writeFileSync(`_mk9/aud-${name}.png`, buf);
  await page.close();
  return { state, b64: buf.toString('base64') };
}
const a = await load([['vwap.show', true]], 'a');
const b = await load([['vwap.show', true], ['vwap.color', '#ff00ff']], 'b');
console.log('a', JSON.stringify(a.state));
console.log('b', JSON.stringify(b.state));
console.log('identical screenshots:', a.b64 === b.b64);
await browser.close();
