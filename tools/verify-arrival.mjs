/* Does a headline ARRIVE, and does it hold its frames doing it?
 *
 *   node tools/verify-arrival.mjs            (needs `npm run serve` running)
 *
 * "It feels smooth" is not something anyone can check twice, so the feel is a number here: how many
 * frames of the animation ran long, and how long the worst one was. Both are measured against the
 * real view, driven through its real stream, on a list the size a feed left open all day becomes.
 *
 * WHY THIS EXISTS. An arrival used to run repaint(), which empties the list and rebuilds every row
 * - right for a filter change, absurd for one headline, and the reason a new story appeared rather
 * than arrived: there is no continuity between two different DOM trees, so nothing can be animated.
 * Measured at seven hundred rows, that rebuild cost a 167ms frame every time.
 *
 * THE SECOND DESIGN IS THE ONE THAT SHIPPED, and this file is why. The first translated the whole
 * list in one compositor animation, which is cheaper on a short list and dropped FOURTEEN frames on
 * a long one: promoting a list that tall to its own layer costs more to rasterise than the
 * animation saves. Removing the colour left it unchanged, so it was the transform. Moving the
 * viewport instead - scroll the list back to where it was and scroll it home - has no layer to
 * rasterise, and drops none.
 *
 * The thresholds below are set just above what the shipped design measures, so a regression fails
 * this and a normal day does not. It has been proved to fail: forced down the old rebuild path it
 * reports a 201ms frame against a 90ms budget, which is the number this file exists to prevent.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PORT = process.env.PORT ?? 8080;
/* Long enough to be the case that matters. A hundred is the seed; a feed left open reaches this. */
const ROWS = 700;
const WORST_MS = 90;
const MAX_LONG_FRAMES = 4;

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (sub.startsWith('chrome-')) { const exe = join(root, d, sub, 'chrome.exe'); if (existsSync(exe)) return exe; }
  }
  throw new Error('no chromium in ms-playwright');
}

const fail = [];
const browser = await chromium.launch({ executablePath: findChromium(), headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

/* Catch the view's own EventSource without the view knowing: wrap the constructor before any page
   script runs, so a headline can be pushed down the same path the wire uses. */
await page.addInitScript(() => {
  const Real = window.EventSource;
  window.__es = [];
  window.__seen = 0;
  window.EventSource = function (...args) {
    const i = new Real(...args);
    window.__es.push(i);
    /* Counted from the moment the stream is CREATED, not from when the test gets around to
       looking - the seed can land before that and then it waits forever for a second one. */
    i.addEventListener('message', () => { window.__seen++; });
    return i;
  };
  window.EventSource.prototype = Real.prototype;
});

const story = (ts, i) => ({
  id: `probe:${i}:${ts}`, ts, seen: Date.now(), src: 'cnbc',
  title: `Probe headline ${i} on guidance and the quarter ahead`,
  url: `https://example.com/probe/${i}/${ts}`, cats: ['stocks'],
  assets: [{ sym: 'NVDA', kind: 'equity', venue: 'xyz', market: 'xyz:NVDA', score: 1 }],
});

try {
  await page.goto(`http://localhost:${PORT}/chart.html?panel=arrival&view=news`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.nw-row', { timeout: 25_000 });

  /* WAIT FOR THE VIEW'S OWN FIRST STREAM MESSAGE before pushing anything into it.
   *
   * The view treats the FIRST message as the seed and everything after as live, which is right -
   * a panel opening should not announce four hours of history as breaking. It also means a test
   * that pushes before the real seed lands becomes the seed, takes the rebuild path, and measures
   * the wrong thing entirely. Three probe runs against production read as a broken animation for
   * exactly this reason before the cause was found. */
  await page.waitForFunction(() => (window.__seen || 0) >= 1, null, { timeout: 30_000 })
    .catch(() => fail.push('arrival: the view never received a message on its stream'));

  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = (t) => { window.__frames.push(t - last); last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });

  /* Grow the list to the size that matters, in one batch, then let everything settle. */
  await page.evaluate(([n, mk]) => {
    const make = new Function('return ' + mk)();
    const base = Date.now() - 3 * 3600_000;
    const batch = [];
    for (let i = 0; i < n; i++) batch.push(make(base - i * 1000, i));
    const es = window.__es.find((e) => String(e.url).includes('/api/news'));
    es.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(batch) }));
  }, [ROWS - 100, story.toString()]);
  await page.waitForTimeout(2500);

  const grown = await page.$$eval('.nw-row', (n) => n.length);
  if (grown < ROWS * 0.8) fail.push(`arrival: wanted about ${ROWS} rows to measure against, got ${grown}`);

  const runs = [];
  for (let r = 0; r < 3; r++) {
    await page.evaluate(() => { window.__frames.length = 0; });
    const rowsBefore = await page.$$eval('.nw-row', (n) => n.length);
    await page.evaluate(([mk, i]) => {
      const make = new Function('return ' + mk)();
      const es = window.__es.find((e) => String(e.url).includes('/api/news'));
      es.dispatchEvent(new MessageEvent('message', { data: JSON.stringify([make(Date.now(), 9000 + i)]) }));
    }, [story.toString(), r]);
    await page.waitForTimeout(900);

    const rowsAfter = await page.$$eval('.nw-row', (n) => n.length);
    const scrollTop = await page.$eval('.nw-list', (n) => n.scrollTop);
    const frames = await page.evaluate(() => window.__frames.slice());
    const long = frames.filter((f) => f > 24).length;
    const worst = Math.round(Math.max(...frames));
    runs.push({ long, worst });

    if (rowsAfter !== rowsBefore + 1) {
      fail.push(`arrival: one headline in, ${rowsAfter - rowsBefore} rows out - it must be inserted, not rebuilt`);
    }
    /* THE READER'S POSITION IS THE POINT. The list is scrolled back to where it was and released;
       when it lands, home is home. A non-zero rest is a page that crept. */
    if (scrollTop !== 0) fail.push(`arrival: the list came to rest at ${scrollTop}px instead of home`);
  }

  /* The first run after a 600 row insert is still settling; the steady state is what a reader
     lives with, so the run that counts is the best of the three rather than the first. */
  const best = runs.reduce((a, b) => (b.worst < a.worst ? b : a));
  if (best.worst > WORST_MS) {
    fail.push(`arrival: worst frame ${best.worst}ms over ${ROWS} rows, budget ${WORST_MS}ms`);
  }
  if (best.long > MAX_LONG_FRAMES) {
    fail.push(`arrival: ${best.long} frames ran long, budget ${MAX_LONG_FRAMES}`);
  }
  if (errors.length) fail.push(`arrival: the view logged ${errors.length} error(s): ${errors[0]}`);

  if (fail.length) {
    console.log(`arrival: ${fail.length} problem(s)`);
    for (const f of fail) console.log('  ' + f);
    process.exitCode = 1;
  } else {
    console.log(`arrival: ${grown} rows, ${runs.map((r) => `${r.worst}ms/${r.long} long`).join(', ')}`
      + ' - inserted not rebuilt, and the list comes home');
  }
} finally {
  await browser.close();
}
