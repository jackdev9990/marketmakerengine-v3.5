/* Reproduce the split-screen zoom report: a VIEW in the left cell, the chart in the right one,
 * then try to zoom the chart with the wheel and with the keyboard.
 *
 *   node tools/_splitzoom.mjs out/dir [width] [height]
 *
 * The report is "it won't let me zoom in on the chart to see the cluster - I can only see the
 * colours, not the numbers", which is two claims: the numbers are gone at that panel width, and
 * zooming does not bring them back. Both are measurable rather than matters of opinion, so this
 * prints the bar width, the row height and the blocked-text reason at every step.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2] ?? '_split';
const W = Number(process.argv[3] ?? 1680);
const H = Number(process.argv[4] ?? 1000);
const BASE = process.argv[5] ?? 'http://localhost:8080';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

/* Seed the layout his way round: the liquidation feed on the left, the chart on the right. */
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  localStorage.setItem('orderflow.layout.v1', JSON.stringify({
    root: { size: 1, axis: 'x', kids: [
      { size: 0.5, id: 'p2', src: { view: 'flows' } },
      { size: 0.5, id: 'p1', src: {} },
    ] },
  }));
  localStorage.removeItem('orderflow.tabs.v2.p1');
});
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('iframe', { timeout: 30_000 });

/* The CHART frame, which is the one whose src carries no view. */
const handle = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    if (/view=/.test(f.getAttribute('src') || '')) continue;
    const d = f.contentDocument;
    /* A panel frame wears .panel, never .chart-ready - that class belongs to the standalone
       document. The canvas existing and the toolbar having painted is what ready means here. */
    if (d && d.body && d.getElementById('chart') && d.getElementById('clusterBtn')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frameEl = handle.asElement();
const frame = await frameEl.contentFrame();
await page.waitForTimeout(4000);

const box = await frame.locator('#chart').boundingBox();
const el = await frameEl.boundingBox();
console.log(`chart panel: ${Math.round(el.width)}x${Math.round(el.height)} css px`);

/* What the chart itself says about why the numbers are or are not there. The legend line carries
   the cluster/text pair, and the app raises a blocked-text note when it drops them. */
const readState = async (label) => {
  const s = await frame.evaluate(() => {
    const t = document.body.innerText || '';
    const note = [...document.querySelectorAll('*')]
      .map((n) => n.textContent || '')
      .find((x) => /needs ~?\d+px|zoom the price axis|cell numbers/.test(x)) || '';
    return { note: note.slice(0, 160), legend: (t.match(/(Void|Volume|Delta|Bid-Ask|Boxed)[^\n]*\/[^\n]*/) || [''])[0] };
  });
  console.log(`  ${label.padEnd(22)} ${s.legend || '(no legend)'}   ${s.note ? 'NOTE: ' + s.note : ''}`);
};

await readState('as loaded');

/* Wheel over the chart, the way a hand does it. */
for (let i = 0; i < 12; i++) {
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.wheel(0, -240);
  await page.waitForTimeout(120);
}
await page.waitForTimeout(800);
await readState('after 12 wheel-ups');
await page.screenshot({ path: join(DIR, 'wheel.png') });

/* And the keyboard, which is a different code path. */
await frame.locator('#chart').click({ position: { x: box.width * 0.5, y: box.height * 0.5 } });
for (let i = 0; i < 10; i++) { await page.keyboard.press('+'); await page.waitForTimeout(100); }
await page.waitForTimeout(800);
await readState('after 10 key-ins');
await page.screenshot({ path: join(DIR, 'keys.png') });

await browser.close();
console.log(errors.length ? 'CONSOLE ERRORS: ' + [...new Set(errors)].slice(0, 6).join(' | ') : 'no console errors');
