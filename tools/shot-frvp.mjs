/* Screenshot a fixed-range profile drawn on the real chart.
 *
 * The tool is a DRAWING, so it does not exist until someone drags one. This clicks the FRVP
 * button and drags across the plot, waits for the canvas to settle, and shoots - optionally
 * zoomed into the crop around the profile so its rows can actually be judged.
 *
 *   node tools/shot-frvp.mjs out.png [width] [height] [dragFrac0] [dragFrac1]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'frvp.png';
const W = Number(process.argv[3] ?? 1680);
const H = Number(process.argv[4] ?? 1050);
const F0 = Number(process.argv[5] ?? 0.42);
const F1 = Number(process.argv[6] ?? 0.72);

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

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

/* The root page is the SHELL; the chart lives in a panel iframe. Everything below drives the
   frame, and the shot is still taken on the page so the chrome around it is in the picture. */
/* Point at PRODUCTION when asked. Localhost proves the code runs; only the live site proves the
   thing he actually opens is the thing that was built. */
const ORIGIN = process.env.FRVP_ORIGIN || 'http://localhost:8080';

await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('iframe', { timeout: 30_000 });
const fh = await page.waitForFunction(() => {
  for (const f of document.querySelectorAll('iframe')) {
    const d = f.contentDocument;
    if (d && d.body && d.body.classList.contains('chart-ready') && d.getElementById('chart')) return f;
  }
  return null;
}, null, { timeout: 60_000 });
const frameEl = fh.asElement();
const frame = await frameEl.contentFrame();
await page.waitForTimeout(3000);

/* Clicked in the page rather than through the pointer: the tool lives on the left rail now
   (21z.77), and arming through the module - the unstamped URL is the same instance app.js runs -
   reaches the live state without hunting the rail. */
const box = await frame.locator('#chart').boundingBox();
await frame.evaluate(async () => { const T = await import('/lib/tools.js'); T.setActive('frvp'); });
await page.waitForTimeout(300);
const y = box.y + box.height * 0.45;
await page.mouse.move(box.x + box.width * F0, y);
await page.mouse.down();
await page.mouse.move(box.x + box.width * F1, y, { steps: 12 });
await page.mouse.up();
/* Move the cursor off the drawing so the hover chrome is not in the shot - a finished profile
   is what has to look right, not one being worked on. */
await page.mouse.move(box.x + box.width * 0.05, box.y + 12);
await page.waitForTimeout(1200);

/* ...and then a second shot WITH the pointer parked on the histogram, because the row readout
   only exists under the cursor and a shot taken away from it can never show whether it works. */
await page.mouse.move(box.x + box.width * (F0 + 0.02), box.y + box.height * 0.46);
await page.waitForTimeout(700);
await page.screenshot({
  path: OUT.replace(/\.png$/, '-hover.png'),
  clip: {
    x: box.x + box.width * (F0 - 0.04),
    y: box.y + box.height * 0.30,
    width: Math.min(box.width * 0.42, W - (box.x + box.width * (F0 - 0.04))),
    height: box.height * 0.34,
  },
});
await page.mouse.move(box.x + box.width * 0.05, box.y + 12);
await page.waitForTimeout(500);

await page.screenshot({ path: OUT });
/* The settings window is half the tool: a profile whose stored options have no door is the same
   as a profile that does not have them. Double-click opens it, exactly as it does on the chart. */
await page.mouse.dblclick(box.x + box.width * (F0 + 0.04), y + 40);
await page.waitForTimeout(900);
/* Every tab, because a settings window is only as checked as its least-visited page. */
for (const tab of ['Inputs', 'Style', 'Coordinates', 'Visibility']) {
  await frame.getByRole('button', { name: tab, exact: true }).first().click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: OUT.replace(/\.png$/, `-${tab.toLowerCase()}.png`) });
  /* The Style page is taller than any sane window, so the rows below the fold are the ones most
     likely to be laid out wrong and least likely to be looked at. */
  const more = await frame.evaluate(() => {
    const pg = document.querySelector('.dd-page');
    if (!pg || pg.scrollHeight <= pg.clientHeight + 8) return false;
    pg.scrollTop = pg.scrollHeight;
    return true;
  });
  if (more) {
    await page.waitForTimeout(250);
    await page.screenshot({ path: OUT.replace(/\.png$/, `-${tab.toLowerCase()}-end.png`) });
  }
}
await page.keyboard.press('Escape').catch(() => {});
await page.waitForTimeout(400);
const cropped = OUT.replace(/\.png$/, '-crop.png');
await page.screenshot({
  path: cropped,
  clip: {
    x: box.x + box.width * (F0 - 0.06),
    y: box.y,
    width: box.width * (F1 - F0 + 0.14),
    height: box.height,
  },
});
console.log(`${OUT} + ${cropped}`);
if (errors.length) {
  console.log('CONSOLE ERRORS:');
  for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ' + e);
} else console.log('no console errors');
await browser.close();
