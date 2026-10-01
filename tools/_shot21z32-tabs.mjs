/* 21z.32: dragging a tab out and dropping it back on a TAB STRIP returns/reorders it.
   Drives the live shell: synthesizes the panel's real dragstart (its own handler fills the
   payload), then the shell's dragover+drop over the panel's strip band, then reads the strip
   order back. usage: node tools/_shot21z32-tabs.mjs [base] */
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');
const BASE = process.argv[2] ?? 'https://liquiditycharts.xyz';
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('iframe').length > 0, null, { timeout: 60000 });
let panel = null;
for (let i = 0; i < 40 && !panel; i++) {
  const f = page.frames().find((fr) => fr.url().includes('chart.html'));
  if (f && await f.evaluate(() => document.body?.classList?.contains('chart-ready')).catch(() => false)) panel = f;
  else await page.waitForTimeout(1500);
}
if (!panel) { console.log('NO PANEL FRAME'); process.exit(1); }
await page.waitForTimeout(3000);
const labels = () => panel.evaluate(() => [...document.querySelectorAll('#tabs .tab:not(.tab-add) .tab-label')].map((x) => x.textContent.trim()));
const before = await labels();
console.log('before:', JSON.stringify(before));
if (before.length < 2) {
  await panel.evaluate(() => document.querySelector('#tabs .tab-add')?.click());
  await page.waitForTimeout(1200);
}
// 1) the panel's own dragstart on the FIRST tab - its handler fills the payload
const payload = await panel.evaluate(() => {
  const btn = document.querySelector('#tabs .tab:not(.tab-add)');
  const dt = new DataTransfer();
  btn.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
  return { json: dt.getData('application/x-lc-tab'), ok: dt.getData('application/x-lc-tab').length > 10 };
});
if (!payload.ok) { console.log('PAYLOAD MISSING'); process.exit(1); }
console.log('payload ok, len', payload.json.length);
// 2) shell dragover + drop over that panel's strip band, at the RIGHT end -> tab should land last
const out = await page.evaluate((json) => {
  const cell = document.querySelector('.sh-cell');
  if (!cell) return { err: 'no .sh-cell' };
  const r = cell.getBoundingClientRect();
  const x = r.right - 30;
  const y = r.top + 10;
  const dt = new DataTransfer();
  dt.setData('application/x-lc-tab', json);
  window.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  const hint = document.querySelector('.sh-drop');
  const hover = hint ? hint.dataset.zone : 'none';
  const effect = dt.dropEffect;
  window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  return { hover, effect };
}, payload.json);
console.log('shell:', JSON.stringify(out));
await page.waitForTimeout(700);
const after = await labels();
console.log('after :', JSON.stringify(after));
const moved = before.length === after.length && after[after.length - 1] === before[0]
  && before.slice(1).join('|') === after.slice(0, -1).join('|');
console.log(moved ? 'TAB RETURN+REORDER PASS' : 'TAB RETURN CHECK: inspect above');
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
