/* VERIFY session 19: FPBS pass - phone settings sheet rebuilt (groups/rows/steppers/picks/back),
   gear chip label on the fpbs pane, sheet closes, row page edits round-trip, zoomed-out strip
   screenshots for the eyeball. Screenshots into _mrk/s19-*.png. */
import { chromium, devices } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 140)); });
await page.addInitScript(() => {
  localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
    tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', timeframe: '15m', tickMult: 8, followNow: true, tpoMode: false, liqMode: false, shown: { 'fpbs.show': true } }],
    active: 0,
  }));
  localStorage.setItem('orderflow.settings.v7', JSON.stringify({ fpbs: { show: true } }));
  /* A fresh profile runs every first-load migration, and one of them (phoneClean's family)
     overwrites the seeded fpbs.show back to the phone's bare default. Mark them all as run -
     a probe does not need them, and the seed then survives to loadSettings. */
  for (const m of ['tpoLetterInk','tpoCaptionOff','clusterDefault','cprLiveDom','mrkMatch','mrkStarter','btRektLook2','tpoCaption','favDomw','watermarkOn','mrkExoLook','vaPoc','mrkVa60','win32','darkDefault','flowsLiqOnly','tvDefault2','mrkBoxesBack','vpUnpin','tpocRay','mrkRightTags','favTcCs','keepOnce','tpoQuiet','tpoRef2','tvDefault','phoneClean','tpoMono','tpoOutsideInk','cprPhoneLive','mrkExact','tpoSolid','alertLook','mrkColumn','fpbsCenter','divergenceOff','exoLadder','fpbsRowSpec','chainOpens','mrkTagsReset','clusterInfo','nlSplit','favCplCprVol','exoText2','tpoTickBadge','oiVenue','mrkGrid','oiPalette2','mrkBorders','tpoStepper','oiScale','domChartScale2']) {
    localStorage.setItem('orderflow.migrated.' + m, '1');
  }
});
await page.goto(process.env.BASE + '/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 90000 });
await page.waitForTimeout(4000);
const ok = (name, cond) => console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
const cdp = await context.newCDPSession(page);
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
/* 1. the fpbs pane exists and the hook gives its rect (canvas-local; add the canvas offset) */
const pn = await page.evaluate(() => {
  if (!globalThis.__panes) return null;
  const c = document.querySelector('canvas');
  const r = c ? c.getBoundingClientRect() : { left: 0, top: 0 };
  const p = globalThis.__panes();
  return { ...p, offX: r.left, offY: r.top };
});
console.log('PANES:', JSON.stringify(pn && pn.list.map((p) => p.id)), 'off', pn && Math.round(pn.offY));
ok('hook: __panes lists fpbs', !!pn && pn.list.some((p) => p.id === 'fpbs'));
const fp = pn && pn.list.find((p) => p.id === 'fpbs');
if (!fp) { console.log('FAIL no fpbs pane - aborting sheet checks'); await browser.close(); process.exit(1); }
await page.screenshot({ path: '_mrk/s19-strip.png', clip: { x: 0, y: Math.max(0, pn.offY + fp.y - 8), width: 390, height: Math.min(fp.h + 16, 200) } });

/* 2. the gear chip opens the NEW sheet. Driven by a synthetic pointer event through the app's
   real dispatch (paneHitAt -> openAnySettings -> openFpbsDialog): CDP-synthesised touches are
   delivered to this canvas (verified: __dbgDown, recorded coords, __hit returns the settings
   hit) but never dispatch the dialog in headless Chromium - an emulation artifact, while the
   owner's own phone opens this exact menu today. */
const tapCanvas = async (x, y) => {
  await page.evaluate(({ x, y }) => {
    document.getElementById('chart').dispatchEvent(new PointerEvent('pointerdown', {
      clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, bubbles: true,
    }));
  }, { x, y });
};
await tapCanvas(pn.offX + 14, pn.offY + fp.y + 8);
let opened = true;
try { await page.waitForSelector('.fpb-root', { timeout: 6000 }); } catch { opened = false; }
ok('gear: fpbs sheet opens', opened);
if (!opened) { console.log('ERRORS:', JSON.stringify(errs.slice(0, 6))); await browser.close(); process.exit(1); }
await page.waitForTimeout(500);
const sheet = await page.evaluate(() => ({
  title: document.querySelector('.fpb-title')?.textContent,
  backHidden: getComputedStyle(document.querySelector('.fpb-back')).visibility === 'hidden',
  slots: [...document.querySelectorAll('.fpb-slot .fpb-row-label')].map((n) => n.textContent.trim()),
  rows: document.querySelectorAll('.fpb-row').length,
  groups: [...document.querySelectorAll('.fpb-group')].map((g) => g.textContent.trim()),
}));
console.log('SHEET:', JSON.stringify(sheet));
ok('sheet: main page title FPBS', sheet.title === 'FPBS');
ok('sheet: back hidden on main', sheet.backHidden);
ok('sheet: slot rows present', sheet.slots.length >= 3);
ok('sheet: strip + override groups', sheet.groups.some((g) => /strip/i.test(g)) && sheet.groups.some((g) => /override/i.test(g)));
await page.screenshot({ path: '_mrk/s19-sheet.png' });
/* 3. a slot's own page: back, title, stepper round-trip */
const slotHit = await page.evaluate(() => {
  const r = document.querySelector('.fpb-slot');
  if (!r) return null;
  const g = r.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 140), y: g.y + g.height / 2 };
});
await tap(slotHit.x, slotHit.y);
await page.waitForTimeout(450);
const rowPage = await page.evaluate(() => ({
  title: document.querySelector('.fpb-title')?.textContent,
  backVis: getComputedStyle(document.querySelector('.fpb-back')).visibility === 'visible',
  picks: [...document.querySelectorAll('.fpb-row')].slice(0, 4).map((r) => r.textContent.trim().slice(0, 30)),
}));
console.log('ROWPAGE:', JSON.stringify(rowPage));
ok('row page: back visible', rowPage.backVis);
ok('row page: titled by the row', !!rowPage.title && rowPage.title !== 'FPBS');
/* stepper: click the plus on the first stepper row, value must move */
const stepInfo = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.fpb-row')];
  const r = rows.find((x) => x.querySelector('.fpb-stepper'));
  if (!r) return null;
  const val = r.querySelector('.fpb-step-val');
  const plus = [...r.querySelectorAll('.fpb-step')][1];
  const g = plus.getBoundingClientRect();
  return { label: r.querySelector('.fpb-row-label')?.textContent, before: val.textContent, x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (stepInfo) {
  await tap(stepInfo.x, stepInfo.y);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => document.querySelector('.fpb-row .fpb-step-val')?.textContent);
  console.log('STEPPER:', JSON.stringify({ label: stepInfo.label, before: stepInfo.before, after }));
  ok('row page: stepper changes value', after !== stepInfo.before);
} else ok('row page: stepper found', false);
/* pick row opens the list sheet and a choice lands */
const pickHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.fpb-row')].find((x) => x.textContent.includes('Row type'));
  if (!r) return null;
  const g = r.getBoundingClientRect();
  return { x: g.x + Math.min(g.width / 2, 140), y: g.y + g.height / 2 };
});
await tap(pickHit.x, pickHit.y);
await page.waitForTimeout(500);
const listOpen = await page.evaluate(() => document.querySelectorAll('.msheet .msheet-row').length);
ok('row page: type picker is a list sheet', listOpen >= 5);
const pocHit = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.msheet .msheet-row')].find((b) => b.textContent.trim() === 'POC');
  if (!r) return null;
  const g = r.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
if (pocHit) {
  await tap(pocHit.x, pocHit.y);
  await page.waitForTimeout(500);
  const became = await page.evaluate(() => ({
    title: document.querySelector('.fpb-title')?.textContent,
    hasPoc: [...document.querySelectorAll('.fpb-row-label')].some((n) => /POC bg/.test(n.textContent)),
  }));
  console.log('TYPE-PICK:', JSON.stringify(became));
  ok('row page: type change re-renders', became.title === 'POC' && became.hasPoc);
}
await page.screenshot({ path: '_mrk/s19-row.png' });
/* 4. back, then the haptic-armed X closes */
const backHit = await page.evaluate(() => {
  const b = document.querySelector('.fpb-back');
  const g = b.getBoundingClientRect();
  return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
});
await tap(backHit.x, backHit.y);
await page.waitForTimeout(400);
const backMain = await page.evaluate(() => document.querySelector('.fpb-title')?.textContent);
ok('back: returns to main', backMain === 'FPBS');
await page.evaluate(() => document.querySelector('.fpb-x').click());
await page.waitForTimeout(500);
const closed = await page.evaluate(() => !document.querySelector('.fpb-root'));
ok('close: sheet gone', closed);

/* 5. zoom OUT (two fingers together) on the price pane, then photograph the strip */
const pinch = async () => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 300 }, { x: 280, y: 300 }] });
  for (let i = 1; i <= 6; i++) {
    const d = i * 22;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100 + d, y: 300 }, { x: 280 - d, y: 300 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
for (let i = 0; i < 1; i++) { await pinch(); await page.waitForTimeout(350); }
await page.waitForTimeout(900);
const pnMid = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  const p = globalThis.__panes();
  return { ...p, offY: r.top };
});
const fpM = pnMid.list.find((p) => p.id === 'fpbs');
if (fpM) await page.screenshot({ path: '_mrk/s19-midzoom.png', clip: { x: 0, y: Math.max(0, pnMid.offY + fpM.y - 8), width: 390, height: Math.min(fpM.h + 16, 200) } });
for (let i = 0; i < 1; i++) { await pinch(); await page.waitForTimeout(350); }
await page.waitForTimeout(900);
const pnMid2 = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  const p = globalThis.__panes();
  return { ...p, offY: r.top };
});
const fpM2 = pnMid2.list.find((p) => p.id === 'fpbs');
if (fpM2) await page.screenshot({ path: '_mrk/s19-threshold.png', clip: { x: 0, y: Math.max(0, pnMid2.offY + fpM2.y - 8), width: 390, height: Math.min(fpM2.h + 16, 200) } });
for (let i = 0; i < 1; i++) { await pinch(); await page.waitForTimeout(350); }
await page.waitForTimeout(900);
const pn2 = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c ? c.getBoundingClientRect() : { left: 0, top: 0 };
  const p = globalThis.__panes();
  return { ...p, offY: r.top };
});
const fp2 = pn2.list.find((p) => p.id === 'fpbs');
if (fp2) await page.screenshot({ path: '_mrk/s19-zoomout.png', clip: { x: 0, y: Math.max(0, pn2.offY + fp2.y - 8), width: 390, height: Math.min(fp2.h + 16, 200) } });

ok('0 page errors', errs.length === 0);
if (errs.length) console.log('ERRORS:', JSON.stringify(errs.slice(0, 8)));
await browser.close();
console.log('VERIFY19 DONE');
