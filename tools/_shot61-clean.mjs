/* 21z.61: the clean pass - witness + before/after for the owner's "make everything cleaner"
   round. Three surfaces, one run:
   (1) SHELL statusbar - the bottom panel he wants quieter: inventory + strip shot.
   (2) The Send feedback window (the dialog he called "AI-looking"): computed inventory of the
       frame, fields and buttons + a shot.
   (3) The chart zoomed OUT into the regime that used to write "cell numbers need taller rows"
       - the note witness: __chartNote === '', zero narration fillText, bottom-strip shot.
   Run: node tools/_shot61-clean.mjs [before|after]   (json + png -> _mrk/r21z61-*) */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const tag = process.argv[2] ?? 'before';
const P = new URL('../_mrk/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 950 } });
const SEED = () => localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
  tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m',
    name: '', tpoMode: false, liqMode: false, followNow: true, tick: 8, shown: {} }],
  active: 0,
}));

/* ---- 1. the shell: statusbar + the feedback window ---- */
{
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
  await page.addInitScript(SEED);
  await page.goto('https://app.liquiditycharts.xyz/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('.statusbar'), null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(8000);

  const sb = await page.evaluate(() => {
    const bar = document.querySelector('.statusbar');
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    const cs = (el) => { const s = getComputedStyle(el); return { col: s.color, bg: s.backgroundColor, fs: s.fontSize }; };
    const kids = [...bar.children].filter((k) => k.getBoundingClientRect().width > 2)
      .map((k) => ({ cls: k.className?.toString?.().slice(0, 22), txt: k.textContent.trim().slice(0, 24), x: Math.round(k.getBoundingClientRect().x), w: Math.round(k.getBoundingClientRect().width), ...cs(k) }));
    return { h: Math.round(r.height), barBg: cs(bar).bg, barCol: cs(bar).col, gap: getComputedStyle(bar).columnGap, kids };
  });
  console.log('STATUSBAR:', JSON.stringify(sb, null, 1));
  writeFileSync(join(P, `r21z61-sb-${tag}.json`), JSON.stringify(sb, null, 1));
  const sclip = await page.evaluate(() => {
    const r = document.querySelector('.statusbar')?.getBoundingClientRect();
    return r ? { x: 0, y: Math.max(0, r.y - 6), width: 1680, height: r.height + 12 } : null;
  });
  if (sclip) await page.screenshot({ path: join(P, `r21z61-sb-${tag}.png`), clip: sclip });
  /* __PART2__ */
  /* the Send feedback window */
  await page.evaluate(() => document.getElementById('sbFeedback')?.click());
  await page.waitForFunction(() => document.querySelector('.fb-root'), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const fb = await page.evaluate(() => {
    const m = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
        fs: s.fontSize, fw: s.fontWeight, col: s.color, bg: s.backgroundColor, br: s.borderRadius,
        ring: s.boxShadow === 'none' ? '' : s.boxShadow.slice(0, 90), bd: s.borderTopWidth + ' ' + s.borderTopColor }; };
    const rootEl = document.querySelector('.fb-root');
    const winEl = rootEl?.closest('.win') || rootEl?.parentElement;
    return {
      rel: window.__REL || '(no __REL on shell)',
      titles: [...document.querySelectorAll('.fb-title')].map((n) => n.textContent.trim()),
      labels: [...document.querySelectorAll('.fb-label')].map((n) => n.textContent.trim()),
      placeholders: [...document.querySelectorAll('.fb-input')].map((n) => n.placeholder),
      hint: document.querySelector('.set-foot .kb-hint')?.textContent?.trim() ?? null,
      btns: [...document.querySelectorAll('.set-foot .btn')].map((n) => n.textContent.trim() + (n.className.includes('primary') ? ' [primary]' : '')),
      win: m(winEl), root: m(rootEl),
      label0: m(document.querySelector('.fb-label')),
      input0: m(document.querySelector('.fb-input')),
      text: m(document.querySelector('.fb-text')),
      send: m(document.querySelector('.set-foot .btn.primary')),
    };
  });
  console.log('FEEDBACK:', JSON.stringify(fb, null, 1));
  writeFileSync(join(P, `r21z61-fb-${tag}.json`), JSON.stringify(fb, null, 1));
  const w = fb.win;
  if (w && w.w > 40) await page.screenshot({ path: join(P, `r21z61-fb-${tag}.png`), clip: { x: Math.max(0, w.x - 8), y: Math.max(0, w.y - 8), width: Math.min(1680, w.w + 16), height: Math.min(950, w.h + 16) } });
  /* one full-shell shot for the edges/boxes audit */
  await page.screenshot({ path: join(P, `r21z61-full-${tag}.png`) });
  console.log('shell errors:', errs.length);
  await page.close();
}
/* ---- 2. the chart zoomed out: the note witness ---- */
{
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
  await page.addInitScript(() => {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m',
        name: '', tpoMode: false, liqMode: false, followNow: true, tick: 8, shown: {} }],
      active: 0,
    }));
    /* narration capture: the strings the dead note used to print */
    const ft = CanvasRenderingContext2D.prototype.fillText;
    const seen = [];
    window.__noteTexts = seen;
    CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...r) {
      const s = String(t);
      if (/taller rows|clusters hidden|ticks per cluster|zoom the price axis|zoom in/i.test(s)) seen.push(s);
      return ft.apply(this, [t, x, y, ...r]);
    };
  });
  await page.goto('https://app.liquiditycharts.xyz/chart.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  const rel = await page.evaluate(() => window.__REL);

  /* zoom OUT until the ladder rows fall under the text floor (the regime that used to narrate) */
  const c = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(c.x, c.y);
  let clus = null;
  for (let round = 0; round < 2; round++) {
    const dirY = round === 0 ? 240 : -240; // try wheel-down first, flip if it zoomed IN
    for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, dirY); await page.waitForTimeout(90); }
    await page.waitForTimeout(700);
    clus = await page.evaluate(() => window.__clusDiag ?? null);
    if (clus && Number(clus.cellH) < 7) break;
  }
  const note = await page.evaluate(() => ({ note: window.__chartNote ?? '(no diag)', texts: window.__noteTexts }));
  console.log('NOTE WITNESS:', JSON.stringify({ rel, clus, ...note }, null, 1));
  writeFileSync(join(P, `r21z61-note-${tag}.json`), JSON.stringify({ rel, clus, ...note }, null, 1));

  /* bottom strip of the chart: the old note sat here */
  await page.screenshot({ path: join(P, `r21z61-chartbot-${tag}.png`), clip: { x: 0, y: 950 - 320, width: 1680, height: 320 } });
  console.log('chart errors:', errs.length);
  await page.close();
}

await browser.close();
console.log('done', tag);