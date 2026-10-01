/* 21z.53 REPRO: the owner's chain, exactly -
   1. run a TPO chart (new tab -> TPO Flow -> pick BTCUSD),
   2. close that tab,
   3. + -> Chart -> pick BTCUSD again  => HE SAW: no chart at all,
   4. reload (his "restart")           => HE SAW: default template, progress gone.
   Persistent profile, so step 4 is a real restart. Everything is dumped: tab records, layout,
   the tpo settings keys, canvas pixel counts, page errors - so the broken link names itself. */
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://app.liquiditycharts.xyz';
const PROF = join(process.cwd(), 'tools', '_mrk', '_prof53');
rmSync(PROF, { recursive: true, force: true });
mkdirSync(new URL('../_mrk/', import.meta.url), { recursive: true });
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const browser = await chromium.launchPersistentContext(PROF, { executablePath: exe, viewport: { width: 1600, height: 1200 } });
const page = await browser.newPage();
if (process.env.LOCALWEB === '1') {
  const WEB = join(process.cwd(), 'web');
  const served = { '/chart.html': join(WEB, 'chart.html'), '/app.js': join(WEB, 'app.js'), '/shell.js': join(WEB, 'shell.js'), '/index.html': join(WEB, 'index.html') };
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    const f = served[u.pathname];
    if (!f) return route.fallback();
    const type = u.pathname.endsWith('.html') ? 'text/html' : 'application/javascript';
    route.fulfill({ path: f, contentType: type });
  });
  console.log('LOCALWEB: serving chart.html, app.js, shell.js from the working copy');
}
const errs = [];
page.on('pageerror', (e) => { const s = String(e).slice(0, 200); if (!errs.includes(s)) errs.push(s); console.log('PAGEERROR:', s); });
const frame = () => page.frames().find((f) => /chart\.html/.test(f.url()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dump = (tag) => page.evaluate(async () => {
  const ls = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k.startsWith('orderflow.')) continue;
    let v = localStorage.getItem(k);
    if (v && v.length > 700) v = v.slice(0, 700) + '…';
    ls[k] = v;
  }
  const f = [...document.querySelectorAll('iframe')].find((i) => /chart\.html/.test(i.src));
  const d = f?.contentDocument;
  let px = -1, tabs = '', sym = '', recs = null, set = null, stash = null, vp = null, clus = null, conn = null;
  if (d) {
    const c = d.querySelector('canvas');
    if (c && c.width) {
      const g = c.getContext('2d');
      const img = g.getImageData(0, 0, c.width, Math.min(c.height, 900)).data;
      let n = 0;
      for (let i = 0; i < img.length; i += 16) {
        const r = img[i], gg = img[i + 1], b = img[i + 2];
        if (Math.abs(r - 20) > 14 || Math.abs(gg - 20) > 14 || Math.abs(b - 22) > 14) n++;
      }
      px = n;
    }
    tabs = [...d.querySelectorAll('.tab:not(.tab-add)')].map((t) => t.textContent.trim()).join(' | ');
    sym = d.getElementById('symBtn')?.textContent ?? '';
    try { recs = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || 'null'); } catch { }
    try {
      const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
      set = {
        timeframe: s.chart?.timeframe, tickSize: s.chart?.tickSize,
        clusterMode: s.chart?.clusterMode, candleMode: s.chart?.candleMode, textMode: s.chart?.textMode,
        tpoShow: s.tpo?.show, tpoMode: s.tpo?.chartMode, liqMode: s.liqmap?.chartMode,
        date: s.chart?.date, session: s.data?.session,
      };
    } catch { }
    try { stash = JSON.parse(localStorage.getItem('orderflow.tpoMode.stash.v1') || 'null'); } catch { }
    try { vp = f.contentWindow.__vp ? f.contentWindow.__vp() : null; } catch { }
    try { conn = f.contentWindow.__connDiag ? f.contentWindow.__connDiag() : null; } catch { }
    try { clus = f.contentWindow.__clusDiag || null; } catch { }
  }
  return { ls, px, tabs, sym, recs, set, stash, vp, clus, conn };
}).then((r) => {
  console.log(`--- ${tag}: tabs=[${r.tabs}] symBtn="${r.sym}" canvasPx=${r.px}`);
  console.log(`    settings: ${JSON.stringify(r.set)}`);
  console.log(`    viewport: ${JSON.stringify(r.vp)}  conn.bars=${r.conn?.bars}  clus: ${r.clus ? JSON.stringify({ bw: r.clus.bw, count: r.clus.count }) : 'n/a'}`);
  console.log(`    stash: ${r.stash ? 'present cluster=' + r.stash.clusterMode + ' candle=' + r.stash.candleMode + ' tpoShow=' + r.stash.tpoShow : 'none'}`);
  if (r.recs) for (const [i, t] of r.recs.tabs.entries()) {
    console.log(`    tab[${i}]: ${JSON.stringify({ name: t.name, symbol: t.symbol, venue: t.venue, view: t.view, fresh: t.fresh, tpoMode: t.tpoMode, liqMode: t.liqMode, timeframe: t.timeframe, tick: t.tick, date: t.date, followNow: t.followNow, shown: t.shown ? Object.keys(t.shown).filter((k) => t.shown[k]).join('+') : null })}`);
  }
  for (const [k, v] of Object.entries(r.ls)) if (!k.includes('migrated') && !k.includes('catalogue') && !k.includes('chromeVars') && !k.includes('uiVars') && !k.includes('logoart')) console.log(`    ${k} = ${String(v).slice(0, 300)}`);
  return r;
});
const pickBtc = async () => {
  const f = frame();
  await f.locator('.ip-root').waitFor({ timeout: 20_000 });
  await f.locator('.ip-root input').first().fill('BTCUSD');
  await sleep(1200);
  for (let i = 0; i < 20; i++) {
    const rows = f.locator('.ip-row').filter({ hasText: 'BTCUSD' });
    if (await rows.count()) { await rows.first().click(); return true; }
    await sleep(500);
  }
  console.log('PICK FAILED: no BTCUSD row appeared');
  return false;
};

await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => {
  const f = [...document.querySelectorAll('iframe')].find((i) => /chart\.html/.test(i.src));
  return !!(f && f.contentDocument && f.contentDocument.body?.classList.contains('chart-ready'));
}, null, { timeout: 90_000 });
await sleep(2000);
console.log('=== STEP 0: booted on the fresh default workspace');
const dBoot = await dump('boot');

console.log('=== STEP 1: + -> TPO Flow -> BTCUSD');
await frame().evaluate(() => document.querySelector('.tab-add')?.click());
await frame().locator('.newtab-menu').waitFor({ timeout: 10_000 });
await frame().locator('.newtab-mrow').filter({ has: frame().locator('.newtab-mlabel', { hasText: /^TPO Flow$/ }) }).click();
if (await pickBtc()) {
  await sleep(9000);
  console.log('=== STEP 1 result: TPO chart should be on screen');
  await dump('tpo-open');
  await page.screenshot({ path: join(P, 'r53-1-tpo.png') });
}

console.log('=== STEP 2: close the TPO tab');
await frame().evaluate(() => document.querySelector('.tab.on .tab-x')?.click());
await sleep(2500);
const dClosed = await dump('tpo-closed');

console.log('=== STEP 3: + -> Chart -> BTCUSD (owner saw NO chart here)');
await frame().evaluate(() => document.querySelector('.tab-add')?.click());
await frame().locator('.newtab-menu').waitFor({ timeout: 10_000 });
await frame().locator('.newtab-mrow').filter({ has: frame().locator('.newtab-mlabel', { hasText: /^Chart$/ }) }).click();
let dPick = null;
if (await pickBtc()) {
  await sleep(12000);
  dPick = await dump('chart-picked');
  await page.screenshot({ path: join(P, 'r53-3-after-pick.png') });
}

console.log('=== STEP 4: reload (his restart)');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => {
  const f = [...document.querySelectorAll('iframe')].find((i) => /chart\.html/.test(i.src));
  return !!(f && f.contentDocument && f.contentDocument.body?.classList.contains('chart-ready'));
}, null, { timeout: 90_000 });
await sleep(6000);
const dRestart = await dump('restarted');
await page.screenshot({ path: join(P, 'r53-4-restart.png') });

/* STEP 5: the save-progress insurance. layout.v1 dies the way it plausibly did on his box - and
   the desk has to come back from the backup written beside every save. */
console.log('=== STEP 5: wipe orderflow.layout.v1 -> reload (desk must return from backup)');
await page.evaluate(() => localStorage.removeItem('orderflow.layout.v1'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => {
  const f = [...document.querySelectorAll('iframe')].find((i) => /chart\.html/.test(i.src));
  return !!(f && f.contentDocument && f.contentDocument.body?.classList.contains('chart-ready'));
}, null, { timeout: 90_000 });
await sleep(6000);
const dWipe = await dump('after-wipe');
await page.screenshot({ path: join(P, 'r53-5-backup-restore.png') });

/* verdicts */
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`); if (!ok) fails++; };
const ownCount = dBoot?.recs?.tabs?.[0]?.vp?.count;
check('per-tab camera: the chart tab came back at ITS OWN zoom, not the TPO tab\'s',
  dClosed?.vp?.count != null && ownCount != null && dClosed.vp.count === ownCount,
  `boot own=${ownCount} afterTPO=${dClosed?.vp?.count} (the TPO tab had fitted ${dRestart ? 'its own' : '?'})`);
check('per-tab camera: the camera persists across the restart',
  dPick?.vp?.count != null && dRestart?.vp?.count === dPick.vp.count,
  `picked=${dPick?.vp?.count} restarted=${dRestart?.vp?.count}`);
check('backup: the desk returns after layout.v1 is wiped',
  (dWipe?.tabs || '').split('|').filter((s) => s.trim()).length >= 2,
  `tabs after wipe+reload=[${dWipe?.tabs}]`);
console.log('pageerrors:', errs.length ? errs.join(' || ') : 'none');
console.log(fails ? `RESULT: ${fails} FAIL` : 'RESULT: all green');
await browser.close();
process.exit(fails || errs.length ? 1 : 0);
