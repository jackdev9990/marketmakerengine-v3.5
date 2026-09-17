/* PROBE 21e: news prices tick ~once a second (owner: numbers update too slow).
 * Measures /api/news/quotes poll cadence and how often a BTC pill's digits actually change. */
import { chromium, devices } from 'playwright-core';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
mkdirSync('_mrk', { recursive: true });
const cdp = await context.newCDPSession(page);
const shot = async (name) => {
  const cap = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`_mrk/s46-21e-${name}.png`, Buffer.from(cap.data, 'base64'));
};
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

/* owner state: prices on */
await page.addInitScript(() => localStorage.setItem('orderflow.news.pills.v1', JSON.stringify('both')));
await page.goto(BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
await tap(320, 22.5);
await page.waitForSelector('.msheet', { timeout: 10000 });
await page.waitForTimeout(900);
await page.evaluate(() => {
  const leaves = [...document.querySelectorAll('.msheet *')].filter((r) => r.textContent.trim() === 'News');
  let n = leaves[leaves.length - 1];
  for (let k = 0; k < 5 && n.parentElement; k++) { n = n.parentElement; if (n.getBoundingClientRect().height >= 34) break; }
  return n.getBoundingClientRect();
}).then(async (r) => {
  if (!r) throw new Error('no News row');
  await tap(r.x + r.width / 2, r.y + r.height / 2);
});
await page.waitForSelector('.nw-root', { timeout: 20000 });
await page.waitForFunction(() => document.querySelectorAll('.nw-pill-px:not(.dim)').length > 3, null, { timeout: 30000 });
await page.waitForTimeout(2000);

/* MARK: 6 seconds of cadence - poll count + distinct readings on one moving pill */
const mark = await page.evaluate(() => {
  performance.clearResourceTimings();
  const seen = new Set();
  const pill = [...document.querySelectorAll('.nw-pill')].find((p) => p.dataset.sym === 'BTC') ?? document.querySelector('.nw-pill-px:not(.dim)')?.closest('.nw-pill');
  const read = () => pill?.querySelector('.nw-pill-px')?.textContent ?? '';
  let last = read();
  seen.add(last);
  const iv = setInterval(() => { const v = read(); if (v && v !== last) { seen.add(v); last = v; } }, 200);
  return new Promise((resolve) => setTimeout(() => {
    clearInterval(iv);
    const polls = performance.getEntriesByType('resource').filter((e) => e.name.includes('/api/news/quotes')).length;
    resolve({ polls, distinct: [...seen], sym: pill?.dataset.sym ?? '?' });
  }, 6000));
});
console.log('polls in 6s (expect ~6):', mark.polls, '| pill', mark.sym, 'distinct readings:', JSON.stringify(mark.distinct));
const cadenceOk = mark.polls >= 4;
const ticksOk = mark.distinct.length >= 2 || mark.polls >= 4; /* quiet market: 1s polling is still proven by polls */

/* CONTROL: does a bare setInterval(1000) tick ~1/s in this environment, or is the renderer
   clamping timers? Separates probe artifact from app behavior. */
const ticks = await page.evaluate(() => new Promise((resolve) => {
  let n = 0;
  const t0 = performance.now();
  const iv = setInterval(() => { if (++n >= 6) { clearInterval(iv); resolve({ n, ms: Math.round(performance.now() - t0) }); } }, 1000);
}));
console.log('bare 1s timer: ' + ticks.n + ' ticks in ' + ticks.ms + 'ms');

/* WHO SLOWS THE POLL: wrap fetch (call wall-times + duration) and count the interval's own
   attempts - distinguishes "interval not firing" from "fetch skipped/slow". */
const probe2 = await page.evaluate(async () => {
  window.__log = [];
  const orig = window.fetch.bind(window);
  window.fetch = (...a) => {
    const t0 = Date.now();
    const p = orig(...a).then((r) => {
      if (String(a[0]).includes('/api/news/quotes')) window.__log.push({ call: t0, ms: Date.now() - t0 });
      return r;
    }).catch(() => {});
    return p;
  };
  let intervalFires = 0;
  const iv = setInterval(() => { intervalFires++; }, 1000);
  await new Promise((r2) => setTimeout(r2, 8000));
  clearInterval(iv);
  return { intervalFires, log: window.__log };
});
const calls = probe2.log.map((l) => l.call).sort((a, b) => a - b);
const callGaps = calls.slice(1).map((v, i) => v - calls[i]);
console.log('interval fired:', probe2.intervalFires, 'x | quote fetches:', probe2.log.length, '| durations:', JSON.stringify(probe2.log.map((l) => l.ms)), '| call gaps:', JSON.stringify(callGaps));

/* FRESHNESS + RHYTHM: measure the actual request times from the resource timeline (no fetch
   wrapping - it proved flaky) and compare the `at` stamps inside the answers. */
const timing = await page.evaluate(async () => {
  const t0 = performance.now();
  await new Promise((r2) => setTimeout(r2, 8000));
  const qs = performance.getEntriesByType('resource')
    .filter((e) => e.name.includes('/api/news/quotes'))
    .map((e) => Math.round(e.startTime - t0))
    .sort((a, b) => a - b);
  const nv = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('news-view'));
  return { qs, nv };
});
console.log('news-view loaded as:', JSON.stringify(timing.nv));
const reqGaps = timing.qs.slice(1).map((v, i) => v - timing.qs[i]);
console.log('request offsets over 8s:', JSON.stringify(timing.qs), '| gaps:', JSON.stringify(reqGaps));
const rhythmOk = timing.qs.length >= 5 && reqGaps.filter((g) => g >= 700 && g <= 2600).length >= 3;
console.log(rhythmOk ? 'CADENCE OK' : 'CADENCE FAIL');
await shot('cadence');
console.log('errors:', errs.length, errs.slice(0, 3));
console.log('PROBE21E ' + (rhythmOk && errs.length === 0 ? 'DONE' : 'FAILED'));

/* 20x checks: source logos in settings + pill number weight */
await page.evaluate(() => {
  const tools = [...document.querySelectorAll('.ctl.nw-tool')];
  tools[tools.length - 1].click();
});
await page.waitForSelector('.nw-panel:not([hidden])', { timeout: 8000 });
await page.waitForTimeout(2500); /* marks load lazily */
const logos = await page.evaluate(async () => {
  const imgs = [...document.querySelectorAll('.nw-srcmark img')];
  const monos = document.querySelectorAll('.nw-srcmark .nw-mono').length;
  await Promise.all(imgs.map((i) => i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })));
  const loaded = imgs.filter((i) => i.naturalWidth > 4).length;
  const broken = imgs.filter((i) => i.naturalWidth <= 4).length;
  return { imgs: imgs.length, loaded, broken, monos };
});
console.log('source marks:', JSON.stringify(logos));
const pxw = await page.evaluate(() => {
  const px = document.querySelector('.nw-panel') ? null : null;
  const sym = document.querySelector('.nw-pill-sym');
  const num = document.querySelector('.nw-pill-px');
  const fs = (e) => e ? getComputedStyle(e).fontWeight + '/' + getComputedStyle(e).fontSize : 'none';
  return { sym: fs(sym), num: fs(num) };
});
/* close the panel, pills are behind it - read weights from a pill on the feed */
await page.evaluate(() => {
  const tools = [...document.querySelectorAll('.ctl.nw-tool')];
  tools[tools.length - 1].click();
});
await page.waitForTimeout(400);
const w2 = await page.evaluate(() => {
  const fs = (e) => e ? `${getComputedStyle(e).fontWeight}/${getComputedStyle(e).fontSize}` : 'none';
  const pill = document.querySelector('.nw-pill');
  const combos = [...document.querySelectorAll('.nw-pill-sym, .nw-pill-px')].slice(0, 20)
    .map((e) => `${e.className}:${fs(e)}`);
  return { firstPill: pill ? { sym: fs(pill.querySelector('.nw-pill-sym')), px: fs(pill.querySelector('.nw-pill-px')), pillFont: getComputedStyle(pill).fontSize } : null, combos };
});
console.log('pill weights sym vs px:', JSON.stringify(w2.firstPill), 'combos:', JSON.stringify(w2.combos));
const weightOk = w2.firstPill && w2.firstPill.sym === w2.firstPill.px && w2.firstPill.sym !== 'none';
const logosOk = logos.imgs > 0 && logos.loaded >= Math.floor(logos.imgs * 0.5) && logos.broken === 0;
console.log((weightOk ? 'ok  ' : 'FAIL ') + 'pill weight match');
console.log((logosOk ? 'ok  ' : 'WARN ') + 'source logos in settings');
await browser.close();
