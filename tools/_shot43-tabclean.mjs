/* 21z.42: the desktop tab strip is ONE PLAIN LABEL per tab - the two-tone period chip is gone,
   a renamed tab reads exactly its name, and every tab keeps a grabbable minimum width no matter
   how short the name. Asserts the DOM (no .tab-tf anywhere, label texts, identical ink) and the
   geometry (min-width honoured on a two-letter tab). usage: node tools/_shot43-tabclean.mjs [base] */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
mkdirSync('_mrk', { recursive: true });
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 860 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
await page.addInitScript(() => {
  try {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [
        { symbol: 'BTCUSD', venue: 'bybit', market: 'futures', timeframe: '15m', tick: 10, followNow: true },
        { name: '15', symbol: 'BTCUSD', venue: 'bybit', market: 'futures', timeframe: '15m', tick: 10, followNow: true },
      ],
      active: 0,
    }));
  } catch { /* private mode */ }
});
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('iframe').length > 0, null, { timeout: 60000 });
let panel = null;
for (let i = 0; i < 40 && !panel; i++) {
  const f = page.frames().find((fr) => fr.url().includes('chart.html'));
  if (f && await f.evaluate(() => !!document.querySelector('#tabs .tab')).catch(() => false)) panel = f;
  else await page.waitForTimeout(1500);
}
if (!panel) { console.log('NO PANEL FRAME'); process.exit(1); }
await page.waitForTimeout(1500);

const state = await panel.evaluate(() => {
  const tabs = [...document.querySelectorAll('#tabs .tab:not(.tab-add)')];
  const info = tabs.map((b) => {
    const label = b.querySelector('.tab-label');
    const cs = getComputedStyle(b);
    return {
      label: label ? label.textContent.trim() : null,
      tfChips: b.querySelectorAll('.tab-tf').length,
      minWidth: cs.minWidth,
      width: Math.round(b.getBoundingClientRect().width),
      color: getComputedStyle(label || b).color,
    };
  });
  return { tabs: info, chipsTotal: document.querySelectorAll('#tabs .tab-tf').length };
});
console.log(JSON.stringify(state, null, 1));
const [unnamed, named] = state.tabs;
const pass =
  state.chipsTotal === 0
  && unnamed && named
  && unnamed.label === '15m BTCUSD Bybit'
  && named.label === '15'
  && parseFloat(named.minWidth) >= 72
  && named.width >= 72
  && unnamed.color === named.color;
console.log(pass ? '21z.42 TAB CLEAN: PASS' : '21z.42 TAB CLEAN: FAIL');
await page.screenshot({ path: '_mrk/r21z42-tabs.png' });
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
process.exit(pass && errs.length === 0 ? 0 : 1);