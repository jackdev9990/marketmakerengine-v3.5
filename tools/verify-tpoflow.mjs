/* THE TPO FLOW BOARD, in the states that break a view.
 *
 * A view is easy to make look right on the instrument it was built against. Every one of these
 * cases was a real fault when it was first run:
 *
 *   - a CHEAP COIN got a whole-dollar row and then a ten-cent one, because the tick ladder was
 *     absolute and then because the client's cached exchange tick was used as a floor. DOGEUSDT
 *     drew one row and reported a POC of 0.0.
 *   - a venue that publishes CANDLES ONLY had a live room opened for it, which is a 400 and an
 *     EventSource retrying it every three seconds forever.
 *   - an UNKNOWN SYMBOL has to say so rather than leave a blank pane.
 *   - the CONTROLS have to survive being clicked faster than a load completes.
 *
 * An HTTP status from the API is not a JavaScript fault - an unknown symbol 404s by definition,
 * a rate-limited venue 502s - so those are reported and not failed. What is failed is a board
 * that throws, or one that shows nothing and says nothing.
 *
 *   npm run verify:tpoflow
 *   URL=https://liquiditycharts.xyz/ npm run verify:tpoflow
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.env.TPF_OUT || '_tpo/hostile';
mkdirSync(OUT, { recursive: true });
const URL_BASE = process.env.URL ?? 'http://localhost:8080/';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}

const CASES = [
  { name: 'hyperliquid-no-footprint', venue: 'hyperliquid', symbol: 'BTC', market: 'perp' },
  { name: 'unknown-symbol', venue: 'bybit', symbol: 'ZZZNOTREAL', market: 'linear' },
  { name: 'thin-linear', venue: 'bybit', symbol: 'DOGEUSDT', market: 'linear' },
];

const browser = await chromium.launch({ executablePath: findChromium() });
let failures = 0;

for (const c of CASES) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e)));
  await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ fresh: true, name: 'TPO Flow', view: 'tpoflow', ...t, timeframe: '15m', tick: 100, date: null }],
      active: 0,
    }));
    localStorage.removeItem('orderflow.tpoflow.v1');
  }, c);
  await page.reload({ waitUntil: 'domcontentloaded' });

  let f = null;
  for (let i = 0; i < 90 && !f; i++) {
    for (const fr of page.frames()) if (await fr.locator('.tpf-canvas').count().catch(() => 0)) { f = fr; break; }
    if (!f) await page.waitForTimeout(500);
  }
  /* SAY SO, rather than dereferencing null three lines later. When the board is slow to arrive -
     which it is when several browsers are driving this server at once - the next line read
     `.locator` off nothing and the whole gate died with a TypeError, which reads as a broken
     product rather than as a check that ran out of patience. */
  if (!f) {
    console.error('  FAIL  the TPO Flow board never appeared - no frame carried .tpf-canvas');
    await browser.close();
    process.exit(1);
  }
  if (!f) {
    console.log(`  FAIL  ${c.name}: the board never mounted`);
    failures++;
    await page.close();
    continue;
  }
  await page.waitForTimeout(9000);
  const note = await f.locator('.tpf-note').textContent().catch(() => '');
  const rows = await f.locator('.tpf-table tbody tr').count().catch(() => 0);
  const stat = await f.locator('.tpf-stat').textContent().catch(() => '');
  await page.screenshot({ path: join(OUT, `${c.name}.png`) });

  /* A view that says nothing and shows nothing is the failure; a view that SAYS why is fine. */
  const silent = !note.trim() && rows === 0;
  /* An HTTP status from the API is not a JavaScript fault: an unknown symbol 404s by definition
     and a rate-limited venue 502s, and what matters is whether the board SAYS so. Reported, not
     failed. Anything else in the console is a real error. */
  const http = errors.filter((e) => /Failed to load resource/.test(e));
  const bad = errors.filter((e) => !/favicon|net::ERR_|Failed to load resource/.test(e));
  if (silent) { console.log(`  FAIL  ${c.name}: empty board with nothing said`); failures++; }
  else if (bad.length) { console.log(`  FAIL  ${c.name}: ${bad.length} console error(s) - ${bad[0].slice(0, 90)}`); failures++; }
  else {
    console.log(`  ok    ${c.name}: rows=${rows} note="${note.trim().slice(0, 60)}" stat="${stat.trim().slice(0, 40)}"`
      + (http.length ? `   (${http.length} expected HTTP error(s) from the API)` : ''));
  }
  await page.close();
}

/* And a hand on the controls: click every chip fast, twice round, and see if anything throws or
   the board ends up in a state it cannot draw. */
{
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e)));
  await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({
      tabs: [{ fresh: true, name: 'TPO Flow', view: 'tpoflow', venue: 'bybit', symbol: 'BTCUSD',
        market: 'inverse', timeframe: '15m', tick: 100, date: null }],
      active: 0,
    }));
    localStorage.removeItem('orderflow.tpoflow.v1');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  let f = null;
  for (let i = 0; i < 40 && !f; i++) {
    for (const fr of page.frames()) if (await fr.locator('.tpf-canvas').count().catch(() => 0)) { f = fr; break; }
    if (!f) await page.waitForTimeout(500);
  }
  await page.waitForTimeout(8000);
  const chips = await f.locator('.tpf-chip').all();
  for (let round = 0; round < 2; round++) {
    for (const chip of chips) {
      await chip.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(120);          // deliberately faster than a load
    }
  }
  await page.waitForTimeout(9000);
  const rows = await f.locator('.tpf-table tbody tr').count().catch(() => 0);
  const note = await f.locator('.tpf-note').textContent().catch(() => '');
  await page.screenshot({ path: join(OUT, 'rapid-controls.png') });
  const bad = errors.filter((e) => !/favicon|net::ERR_|Failed to load resource/.test(e));
  if (bad.length) { console.log(`  FAIL  rapid controls: ${bad.length} error(s) - ${bad[0].slice(0, 100)}`); failures++; }
  else if (!rows && !note.trim()) { console.log('  FAIL  rapid controls: board ended up blank and silent'); failures++; }
  else console.log(`  ok    rapid controls: ${chips.length} chips x2, rows=${rows}, no errors`);
  await page.close();
}

console.log(failures ? `\n${failures} FAILING` : '\nthe board survives its hostile states');
await browser.close();
process.exitCode = failures ? 1 : 0;
