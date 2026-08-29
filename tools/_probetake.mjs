/* Does a bare view panel take a tab when the shell hands it one? Posts the message by hand and
   reports what the panel did, plus anything its own document threw. */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('page: ' + e));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('frameattached', (f) => f.page());
await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  localStorage.setItem('orderflow.layout.v1', JSON.stringify({ root: { size: 1, axis: 'x', kids: [
    { size: 0.5, id: 'p1', src: {} },
    { size: 0.5, id: 'p2', src: { view: 'news' } },
  ] } }));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
await page.waitForTimeout(8000);

const before = await page.evaluate(() => {
  const d = document.querySelector('.sh-cell[data-id="p2"] iframe').contentDocument;
  return { tabs: d.querySelectorAll('.tabstrip .tab').length, bare: d.body.classList.contains('bare-chart') };
});
const trace = await page.evaluate(async () => {
  const out = [];
  const dt = new DataTransfer();
  const doc = document.querySelector('.sh-cell[data-id="p1"] iframe').contentDocument;
  const tab = doc.querySelectorAll('.tabstrip .tab')[0];
  tab.dispatchEvent(new doc.defaultView.DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
  await new Promise((r) => setTimeout(r, 400));
  out.push('types: ' + JSON.stringify([...dt.types]));
  out.push('tabdrag class: ' + document.getElementById('grid').classList.contains('tabdrag'));
  const r = document.querySelector('.sh-cell[data-id="p2"]').getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const at = document.elementFromPoint(x, y);
  out.push('elementFromPoint: ' + (at ? at.className || at.tagName : 'null'));
  at.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  await new Promise((rr) => setTimeout(rr, 200));
  const hint = document.querySelector('.sh-drop');
  out.push('hint: ' + (hint ? JSON.stringify({ zone: hint.dataset.zone, cell: hint.dataset.cell }) : 'none'));
  at.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  await new Promise((rr) => setTimeout(rr, 300));
  return out;
});
console.log(trace.join(String.fromCharCode(10)));
await page.waitForTimeout(3500);
const after = await page.evaluate(() => {
  const d = document.querySelector('.sh-cell[data-id="p2"] iframe').contentDocument;
  return {
    tabs: [...d.querySelectorAll('.tabstrip .tab')].map((t) => t.textContent.trim()),
    bare: d.body.classList.contains('bare-chart'),
    stripHidden: !!d.getElementById('tabstrip')?.hidden,
    x: !!document.querySelector('.sh-cell[data-id="p2"] .sh-viewx'),
  };
});
console.log('before:', JSON.stringify(before));
console.log('after: ', JSON.stringify(after));
for (const e of [...new Set(errors)].slice(0, 8)) console.log('  ' + e);
await browser.close();
