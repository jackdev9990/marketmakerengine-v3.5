/* 21x probe B: boot the LIQMAP view and the DOM (book) view on prod with NETWORK instrumentation.
 * For every /api stream the page opens we log url, status, and bytes received while the probe
 * watches; at the end we print the map legend text and shoot late frames. This answers WHY the
 * map draws nothing while /api/liquidity clearly has bins, and whether the DOM tape is a dead
 * stream or a quiet Sunday. OUT env names the shot directory. */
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

const OUT = join(process.cwd(), process.env.OUT || '_mrk/21x-recon3');
mkdirSync(OUT, { recursive: true });
const ORIGIN = process.env.ORIGIN || 'https://app.liquiditycharts.xyz/';
const browser = await chromium.launch({ executablePath: findChromium() });

async function instrumented(page) {
  const net = new Map(); // url-prefix -> {count, bytes}
  page.on('response', (r) => {
    const u = r.url();
    if (!u.includes('/api/')) return;
    const key = (u.split('?')[0].replace(ORIGIN, '')) + (u.includes('?') ? '?' + u.split('?')[1].slice(0, 60) : '');
    const e = net.get(key) ?? { count: 0, bytes: 0, status: r.status() };
    e.count++;
    net.set(key, e);
    r.body().then((b) => { e.bytes += b.length; }).catch(() => { /* streams */ });
  });
  return net;
}

const CHART_TAB = { name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null };

async function boot(label, tabs, waitMs) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
  const net = await instrumented(page);
  await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => {
    localStorage.removeItem('orderflow.tabs.v2');
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: t, active: 0 }));
  }, tabs);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(waitMs);
  await page.screenshot({ path: join(OUT, label + '.png') });
  const fr = page.frames().find((f) => f.url().includes('chart.html'));
  const legend = fr ? await fr.evaluate(() => {
    const txt = document.body.innerText;
    const hit = txt.split('\n').find((l) => /Liq Map|levels|none in view/i.test(l));
    return hit ?? '(no legend line found)';
  }).catch(() => 'frame gone') : 'no frame';
  console.log(`=== ${label} ===`);
  console.log('legend:', legend);
  console.log('network:');
  for (const [k, v] of [...net.entries()].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 14)) {
    console.log(`   ${k}  x${v.count} status=${v.status} bytes=${v.bytes}`);
  }
  console.log(errs.length ? errs.slice(0, 8).join('\n') : '(no errors)');
  return page;
}

const ONLY = process.env.ONLY || '';
if (ONLY !== 'dom' && ONLY !== 'heat') await boot('1-liqmap-net', [{ fresh: true, name: 'Liq Map', view: 'liqmap', ...CHART_TAB }], 14_000);
if (ONLY !== 'liq' && ONLY !== 'heat') await boot('2-dom-net', [{ fresh: true, name: 'DOM', view: 'book', ...CHART_TAB }], 45_000);
if (ONLY === 'heat' || ONLY === '') {
  /* A chart tab with fresh:true opens the new-tab PICKER, not a chart - only non-chart views
     mount straight away. The heat boot seeds a plain instrument tab with its dress. */
  await boot('3-chart-liqheat', [{
    name: 'BTCUSD', ...CHART_TAB, shown: { 'liq.show': true },
  }], 20_000);
}
await browser.close();
console.log('done ->', OUT);
