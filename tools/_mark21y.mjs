/* 21y probe: prove on PROD that (1) the ladder's colour settings no longer reach the CHART -
 * after setting domWin bid/ask to magenta/cyan the main chart canvas (candles, vol pane, heat)
 * must hold ZERO magenta/cyan pixels while the ladder canvas is full of them, and (2) the
 * automarker name plates ship glued to the last candle (screenshot for the eyeball). */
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

const OUT = join(process.cwd(), process.env.OUT || '_mrk/21y-probe');
mkdirSync(OUT, { recursive: true });
const ORIGIN = process.env.ORIGIN || 'https://app.liquiditycharts.xyz/';
const browser = await chromium.launch({ executablePath: findChromium() });
const CHART_TAB = { name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null };
const SET_COLORS = { bidColor: '#ff00ff', askColor: '#00ffff' };

async function frame(page) {
  return page.frames().find((f) => f.url().includes('chart.html'));
}

/* Log every writer of the settings store, with the stack that drove it. */
async function spy(page) {
  await page.addInitScript(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === 'orderflow.settings.v7') {
        const d = JSON.parse(v || '{}');
        console.warn('[SET] labelSide=' + (d.mrk && d.mrk.labelSide) + ' bid=' + (d.domWin && d.domWin.bidColor)
          + ' | ' + new Error().stack.split('\n').slice(2, 7).map((s) => s.trim().replace(/\s+/g, ' ')).join(' <- '));
      }
      orig.call(this, k, v);
    };
  });
  page.on('console', (m) => {
    if (m.text().startsWith('[SET]')) console.log('  ' + m.text());
  });
}

/* A. CHART view: boot; store must carry labelSide 'Last candle'; shot the plates at the last
 *    candle. Then recolor the ladder (flat keys) and reload: the CHART canvas (candles, vol
 *    pane) must hold ZERO magenta/cyan. */
{
  const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
  await spy(page);
  await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => {
    localStorage.removeItem('orderflow.tabs.v2');
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: t, active: 0 }));
  }, [{ name: 'BTCUSD', ...CHART_TAB }]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(20_000);
  let f = await frame(page);
  const dump = (tag) => f.evaluate((tag2) => {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    return `${tag2}: labelSide=${s.mrk && s.mrk.labelSide} bid=${s.domWin && s.domWin.bidColor}`
      + ` flags=[ladderColors21y=${!!localStorage.getItem('orderflow.migrated.ladderColors21y')}`
      + ` mrkLabelTip21y=${!!localStorage.getItem('orderflow.migrated.mrkLabelTip21y')}`
      + ` mrkTagsReset=${!!localStorage.getItem('orderflow.migrated.mrkTagsReset')}]`;
  }, tag);
  console.log(await dump('chart boot 1'));
  await page.screenshot({ path: join(OUT, '1-chart-plates.png') });
  await f.evaluate((c) => {
    const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
    s.domWin = Object.assign({}, s.domWin, c);
    localStorage.setItem('orderflow.settings.v7', JSON.stringify(s));
  }, SET_COLORS);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(15_000);
  f = await frame(page);
  console.log(await dump('chart boot 2'));
  const scan = await f.evaluate(() => {
    const isMag = (r, g, b) => r > 200 && g < 110 && b > 200;
    const isCyn = (r, g, b) => r < 110 && g > 180 && b > 180;
    return [...document.querySelectorAll('canvas')].map((cv) => {
      const ctx = cv.getContext('2d');
      let mag = 0;
      let cyn = 0;
      try {
        const img = ctx.getImageData(0, 0, cv.width, cv.height).data;
        for (let i = 0; i < img.length; i += 16) {
          const r = img[i], g = img[i + 1], b = img[i + 2];
          if (isMag(r, g, b)) mag++;
          else if (isCyn(r, g, b)) cyn++;
        }
      } catch { return { w: cv.width, h: cv.height, mag: -1, cyn: -1 }; }
      return { w: cv.width, h: cv.height, mag, cyn };
    });
  });
  for (const c of scan) console.log(`  chart canvas ${c.w}x${c.h} magenta=${c.mag} cyan=${c.cyn}`);
  await page.screenshot({ path: join(OUT, '2-chart-recolor.png') });
  console.log(errs.length ? errs.slice(0, 8).join('\n') : '(no errors)');
  await page.close();
}

/* B. REAL-USER PATH: one context, two pages - the book view and the chart view. Change the
 *    ladder's colours THROUGH ITS OWN MENU (right-click, 'Teal / red'), then the ladder must go
 *    teal while the chart page (vol pane, candles) stays on the shared palette. */
{
  const context = await browser.newContext({ viewport: { width: 1680, height: 1050 } });
  const mkPage = async (tabs, waitMs) => {
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('pageerror: ' + String(e).slice(0, 160)));
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    await page.evaluate((t) => {
      localStorage.removeItem('orderflow.tabs.v2');
      localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: t.tabs, active: 0 }));
    }, { tabs });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(waitMs);
    return page;
  };
  const pBook = await mkPage([{ fresh: true, name: 'DOM', view: 'book', ...CHART_TAB }], 40_000);
  const pChart = await mkPage([{ name: 'BTCUSD', ...CHART_TAB }], 20_000);

  /* Right-click the ladder (the frame fills the cell; 500,400 is mid-ladder) and pick the preset. */
  const f = await frame(pBook);
  const box = await f.frameElement().then((el) => el.boundingBox());
  await pBook.mouse.click(box.x + 500, box.y + 400, { button: 'right' });
  await pBook.waitForTimeout(800);
  const item = f.locator('text=Teal / red').first();
  await item.click({ timeout: 5000 });
  await pBook.waitForTimeout(4_000);

  const scan = async (page, tag) => {
    const fr = await frame(page);
    const out = await fr.evaluate(() => {
      const isTeal = (r, g, b) => r > 15 && r < 90 && g > 135 && g < 190 && b > 120 && b < 180;
      const s = JSON.parse(localStorage.getItem('orderflow.settings.v7') || '{}');
      const res = { bid: s.domWin && s.domWin.bidColor, ask: s.domWin && s.domWin.askColor, canvases: [] };
      for (const cv of document.querySelectorAll('canvas')) {
        let n = 0;
        try {
          const img = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
          for (let i = 0; i < img.length; i += 16) {
            if (isTeal(img[i], img[i + 1], img[i + 2])) n++;
          }
        } catch { n = -1; }
        res.canvases.push({ w: cv.width, h: cv.height, teal: n });
      }
      return res;
    });
    console.log(`${tag}: stored bid=${out.bid} ask=${out.ask}`);
    for (const c of out.canvases) console.log(`  ${tag} canvas ${c.w}x${c.h} tealPx=${c.teal}`);
    return out;
  };
  const book = await scan(pBook, 'book');
  const chart = await scan(pChart, 'chart');
  console.log(book.canvases.some((c) => c.teal > 200) ? 'LADDER WENT TEAL (menu path works)' : 'LADDER DID NOT CHANGE');
  console.log(chart.canvases.every((c) => c.teal === 0) ? 'CHART STAYED ON THE SHARED PALETTE (no teal)' : 'CHART PICKED UP THE LADDER COLOUR');
  await pBook.screenshot({ path: join(OUT, '3-dom-menu-teal.png') });
  await pChart.screenshot({ path: join(OUT, '4-chart-while-book-teal.png') });
  await context.close();
}

await browser.close();
console.log('done ->', OUT);