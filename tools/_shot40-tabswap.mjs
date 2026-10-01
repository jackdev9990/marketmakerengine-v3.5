/* 21z.39: the strip swaps LIVE while a tab is carried over it - the shell forwards the
   pointer over the own-strip band, the panel splices and FLIP-animates, and a drop or a
   dragend finishes what the hover started. Drives the real shell: the panel's own
   dragstart fills the payload, synthetic dragovers run the shell's forwarding, the
   strip's order is read back after the glide settles. Also proves the stale-index fix:
   a tab reordered live is released by OBJECT, not by the index it had at dragstart.
   usage: node tools/_shot40-tabswap.mjs [base] */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
mkdirSync('_mrk', { recursive: true });
const browser = await chromium.launch({ executablePath: exe });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 860 }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
/* A fresh profile every run, so the seeded strip is deterministic and nobody's real
   workspace is touched: News on the left, two charts after - the owner's own layout. */
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [
      { name: 'News', view: 'news' },
      { name: 'BTC 15m', symbol: 'BTCUSD', venue: 'bybit', market: 'futures', timeframe: '15m', tick: 10, followNow: true },
      { name: 'ETH 15m', symbol: 'ETHUSD', venue: 'bybit', market: 'futures', timeframe: '15m', tick: 10, followNow: true },
    ],
    active: 0,
  }));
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
await page.waitForTimeout(2500);

const labels = () => panel.evaluate(() => [...document.querySelectorAll('#tabs .tab:not(.tab-add) .tab-label')].map((x) => x.textContent.trim()));
const before = await labels();
console.log('before:', JSON.stringify(before));
if (before.length < 3) { console.log('EXPECTED 3 TABS, got', before.length); process.exit(1); }

/* 1) the panel's own dragstart on the FIRST tab (News) - its handler fills the payload */
const payload = await panel.evaluate(() => {
  const btn = document.querySelector('#tabs .tab:not(.tab-add)');
  const dt = new DataTransfer();
  btn.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
  return { json: dt.getData('application/x-lc-tab'), ok: dt.getData('application/x-lc-tab').length > 10 };
});
if (!payload.ok) { console.log('PAYLOAD MISSING'); process.exit(1); }

/* 2) slot geometry, in frame coordinates. As-drawn slots: the centre of a tab
   takes the slot BEFORE it; only past a tab's right edge does the next slot open. */
const geo = await panel.evaluate(() => {
  const btns = [...document.querySelectorAll('#tabs .tab:not(.tab-add)')];
  const r = (i) => btns[i].getBoundingClientRect();
  return {
    x0: r(0).left + r(0).width / 2,
    xEnd: r(2).right + 24,
    y: document.getElementById('tabs').getBoundingClientRect().top + 12,
  };
});

/* A shell-side dragover over the OWN strip band at frame-x `xF`. */
const hoverOver = (xF) => page.evaluate(({ json, xF, yF }) => {
  const fr = document.querySelector('iframe').getBoundingClientRect();
  const dt = new DataTransfer();
  dt.setData('application/x-lc-tab', json);
  window.dispatchEvent(new DragEvent('dragover', {
    bubbles: true, cancelable: true, clientX: fr.left + xF, clientY: fr.top + yF, dataTransfer: dt,
  }));
  const hint = document.querySelector('.sh-drop');
  return { hint: hint ? hint.dataset.zone : 'none' };
}, { json: payload.json, xF, yF: geo.y });

/* 3) hover past the last tab's right edge: News should slide to the END, live.
   The glide is 160ms and a Playwright round trip can eat most of that, so the
   sampling happens INSIDE the page: a rAF loop records every tab's computed
   transform while the flip runs, and the verdict reads the trace. */
await panel.evaluate(() => {
  const g = [];
  const t0 = performance.now();
  const tick = () => {
    const vals = [...document.querySelectorAll('#tabs .tab:not(.tab-add)')]
      .map((b) => getComputedStyle(b).transform);
    g.push(`${Math.round(performance.now() - t0)}ms ${vals.join(' ')}`);
    if (performance.now() - t0 < 500) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  globalThis.__flipTrace = g;
});
const hover1 = await hoverOver(geo.xEnd);
console.log('hover own strip:', JSON.stringify(hover1), '(want no band)');
await page.waitForTimeout(700);
const mid = await panel.evaluate(() => {
  const trace = globalThis.__flipTrace || [];
  const anim = trace.filter((s) => /matrix\((?!1, 0, 0, 1, 0, 0\))/.test(s));
  return {
    reord: document.getElementById('tabs').classList.contains('reord'),
    samples: trace.length,
    animFrames: anim.length,
    first: anim[0] || null,
  };
});
console.log('mid-flip:', JSON.stringify(mid), '(want animFrames > 0)');
await page.screenshot({ path: '_mrk/r21z39-mid.png' });
await page.waitForTimeout(250);
const after1 = await labels();
const stored = await panel.evaluate(() => JSON.parse(localStorage.getItem('orderflow.tabs.v2') || '{}'));
console.log('after hover :', JSON.stringify(after1), '| stored:', JSON.stringify((stored.tabs || []).map((t) => t.name)), 'active', stored.active);
const pass1 = hover1.hint === 'none'
  && mid.animFrames > 0
  && after1.join('|') === 'BTC 15m|ETH 15m|News'
  && (stored.tabs || [])[0]?.name === 'BTC 15m' && stored.active === 2;
console.log(pass1 ? 'LIVE SWAP PASS' : 'LIVE SWAP FAIL');

/* 4) hover back to the first slot: everything returns */
await hoverOver(geo.x0);
await page.waitForTimeout(500);
const after2 = await labels();
console.log('hover back  :', JSON.stringify(after2));
const pass2 = after2.join('|') === before.join('|');
console.log(pass2 ? 'RETURN PASS' : 'RETURN FAIL');
await page.screenshot({ path: '_mrk/r21z39-after.png' });

/* 5) drop on the own strip: the hover above already did the work, the drop keeps it */
await page.evaluate(({ json, xF, yF }) => {
  const fr = document.querySelector('iframe').getBoundingClientRect();
  const dt = new DataTransfer();
  dt.setData('application/x-lc-tab', json);
  const opts = { bubbles: true, cancelable: true, clientX: fr.left + xF, clientY: fr.top + yF, dataTransfer: dt };
  window.dispatchEvent(new DragEvent('dragover', opts));
  window.dispatchEvent(new DragEvent('drop', opts));
}, { json: payload.json, xF: geo.xEnd, yF: geo.y });
await page.waitForTimeout(400);
const after3 = await labels();
console.log('after drop  :', JSON.stringify(after3), '(hover+drop land the same order)');
const passDrop = after3.join('|') === 'BTC 15m|ETH 15m|News';
console.log(passDrop ? 'DROP PASS' : 'DROP FAIL');

/* 6) an abandoned drag (dragend, no move) keeps the order and cleans the costume */
await panel.evaluate(() => {
  const dt = new DataTransfer();
  dt.dropEffect = 'none';
  document.querySelector('#tabs .tab:not(.tab-add)')
    ?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
});
await page.waitForTimeout(300);
const clean = await panel.evaluate(() => ({
  carry: document.querySelectorAll('#tabs .tab.carry').length,
  reord: document.getElementById('tabs').classList.contains('reord'),
  tabs: document.querySelectorAll('#tabs .tab:not(.tab-add)').length,
}));
console.log('cleanliness :', JSON.stringify(clean), '(want carry 0, reord false, 3 tabs)');
const pass3 = clean.carry === 0 && clean.reord === false && clean.tabs === 3;
console.log(pass3 ? 'ABANDON PASS' : 'ABANDON FAIL');

/* 7) THE STALE-INDEX FIX. Fresh drag of the first tab, hover it to the end (it now sits at
   index 2), then the shell confirms the handoff with `tab-taken {index: 0}` - the index it
   has carried in the payload since dragstart. The armed index says 0 too. Only the carried
   OBJECT knows it is at 2; splicing 0 would take a neighbour. (The dragend route reads
   dropEffect, which a synthetic DataTransfer never reports - the message is the real
   second route and needs no costume.) */
await panel.evaluate(() => {
  const btn = document.querySelector('#tabs .tab:not(.tab-add)');
  const dt = new DataTransfer();
  btn.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
});
await hoverOver(geo.xEnd);
await page.waitForTimeout(450);
const carried = await labels();
console.log('carried to  :', JSON.stringify(carried));
await page.evaluate(() => document.querySelector('iframe')
  .contentWindow.postMessage({ t: 'tab-taken', index: 0 }, '*'));
await page.waitForTimeout(400);
const after5 = await labels();
console.log('after taken :', JSON.stringify(after5), '(the CARRIED tab left, not a neighbour)');
const pass4 = carried[2] === 'BTC 15m' && after5.length === 2 && !after5.includes('BTC 15m');
console.log(pass4 ? 'IDENTITY RELEASE PASS' : 'IDENTITY RELEASE FAIL');

const ok = pass1 && pass2 && pass3 && pass4 && passDrop;
console.log(ok ? '21z.39 TAB SWAP: ALL PASS' : '21z.39 TAB SWAP: FAILURES ABOVE');
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
process.exit(ok && errs.length === 0 ? 0 : 1);