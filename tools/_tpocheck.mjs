/* Does a tab that names an instrument come up as a CHART, with a sticky TPO flag in settings? */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
    for (const sub of readdirSync(join(root, d))) {
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return null;
}
const URL = 'https://liquiditycharts.xyz/chart.html';
const browser = await chromium.launch({ executablePath: findChromium() ?? undefined });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto(URL, { waitUntil: 'domcontentloaded' });
/* The state he was in: the panel's shared flag left ON by a profile tab, and a tab record that
   names an instrument without saying which chart type it is (a drag, or a row that opened it). */
await page.evaluate(() => {
  const K = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(K) || '{}');
  s.tpo = { ...(s.tpo || {}), chartMode: true };
  localStorage.setItem(K, JSON.stringify(s));
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ venue: 'hyperliquid', symbol: 'xyz:AAPL', market: 'linear perp',
      timeframe: '1h', tick: 0.01, date: null, name: '' }],
    active: 0,
  }));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
const out = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
  const tab = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || '{}');
  return {
    tpoChartMode: s?.tpo?.chartMode,
    tabTpoMode: tab?.tabs?.[0]?.tpoMode,
    symbol: document.getElementById('symBtn')?.textContent,
  };
});
console.log(JSON.stringify(out));
await page.screenshot({ path: process.argv[2] });
await browser.close();
