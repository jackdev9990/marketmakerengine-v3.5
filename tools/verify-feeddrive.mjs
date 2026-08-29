/* The liquidations feed, opened the way a reader opens it.
 *
 * Sibling to verify-flows.mjs (how a row is spelled) and verify-flows-filters.mjs (which rows
 * exist at all). This one checks the thing neither can see from the source: WHERE THE FEED IS
 * LOOKING when it finishes opening.
 *
 * The bug it exists for: the opening pull pages older rows in until the list overflows, and it
 * went through the same path a reader-driven scroll up does - the one that deliberately drops
 * stick-to-bottom so a page inserted above somebody's place does not move them. On open there is
 * no place to hold, so each page pushed the newest rows further down and it settled twenty-eight
 * pixels short of the bottom. Four pixels outside the stick threshold, which meant the feed then
 * stayed unstuck and every new print arrived below the fold. On a quiet morning it opened on last
 * night's rows and never corrected itself, because nothing was arriving to correct it.
 *
 * Twenty-eight pixels. Nothing in the source looks wrong, no console error, and every screenshot
 * taken during the pull looks like a feed mid-load. It is only visible by driving it.
 *
 *   node tools/verify-feeddrive.mjs
 *   LC_ORIGIN=https://liquiditycharts.xyz node tools/verify-feeddrive.mjs
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ORIGIN = process.env.LC_ORIGIN ?? 'http://localhost:8080';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium - npx playwright install chromium');
}

let fails = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `   ${detail}` : ''}`);
  if (!ok) fails++;
};

const b = await chromium.launch({ executablePath: findChromium() });
try {
  const p = await b.newPage({ viewport: { width: 1500, height: 940 } });
  const noise = [];
  p.on('pageerror', (e) => noise.push('pageerror: ' + String(e).slice(0, 120)));
  p.on('console', (m) => { if (m.type() === 'error') noise.push('console: ' + m.text().slice(0, 120)); });

  await p.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
  await p.evaluate((k) => localStorage.setItem(k, JSON.stringify({ tabs: [{ fresh: true, name: 'New Tab' }], active: 0 })), 'orderflow.tabs.v2');
  await p.reload({ waitUntil: 'domcontentloaded' });
  const f = p.frameLocator('iframe[src*="chart.html"]');
  await p.waitForTimeout(3500);
  await f.getByText(/^Liquidations feed$/).first().click({ timeout: 20000 });

  /* Long enough for the opening pull to finish its pages. It is bounded at ten, each one request. */
  await p.waitForTimeout(14000);

  const list = f.locator('.fl-list').first();
  const geom = await list.evaluate((el) => ({
    top: Math.round(el.scrollTop),
    max: Math.round(el.scrollHeight - el.clientHeight),
    rows: el.querySelectorAll('.fl-row').length,
  }));

  check('the feed drew rows', geom.rows > 0, `${geom.rows} rows`);

  if (geom.max <= 0) {
    /* A recording too short to overflow the window cannot show this bug either way. Said out loud
       rather than passed quietly, because a gate that reports "ok" on no evidence is worse than
       one that reports nothing. */
    console.log('  --    not enough history here to overflow the window; the open position is untested');
  } else {
    /* AT the bottom, not near it: the difference between the two is the whole bug. */
    check('the feed opens on its newest row', geom.top === geom.max, `top ${geom.top} of ${geom.max}`);

    /* And stuck there, which is what being exactly at the bottom buys: nearBottom() allows 24px,
       so landing 28 short passed every eye test and still left the feed unstuck. */
    const stuck = await list.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 24);
    check('and is stuck to it, so a new print lands in view', stuck);
  }

  check('nothing was logged along the way', noise.length === 0, [...new Set(noise)].slice(0, 2).join(' | '));
} finally {
  await b.close();
}

console.log(fails ? `\nverify:feeddrive - ${fails} problem${fails > 1 ? 's' : ''}` : '\nthe feed opens where a reader is looking');
process.exit(fails ? 1 : 0);
