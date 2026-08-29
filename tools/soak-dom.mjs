/* AN HOUR OF THE BOOK, MEASURED.
 *
 * Everything shipped for the DOM so far has been verified over about forty seconds - long enough
 * to prove it draws the right thing, nowhere near long enough to answer "can someone leave this
 * open all day". Those are different questions with different failure modes: a leak does not show
 * up in a screenshot, and neither does a stream that quietly stops reconnecting.
 *
 * Two pages, because there are two real ways to run it and they stress different things:
 *   A  the standalone book view      - isolates the ladder; nothing else on the page allocates
 *   B  a chart with the docked panel - what someone actually leaves open, ladder plus chart
 *
 * Sampled once a minute after a forced collection, so what is reported is RETAINED memory rather
 * than whatever the allocator happened to be holding. The four numbers are the standard leak
 * signature: heap that never comes down, nodes that only climb, listeners that only climb,
 * documents that never close.
 *
 *   node tools/soak-dom.mjs [minutes]
 *
 * Writes a CSV line per sample to _soak/soak.csv as it goes, so an interrupted run still has
 * everything up to the interruption.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MINUTES = Number(process.argv[2] ?? 60);
const OUT_DIR = '_soak';
const CSV = join(OUT_DIR, 'soak.csv');
const KEY = 'orderflow.settings.v7';
const BASE = 'http://localhost:8080';

/* The heaviest honest configuration: every column the ladder can draw, both feeds, and the
   session profile refetching on its timer. Measuring the cheap setup would prove nothing. */
const DOM_SETTINGS = {
  show: true, range: 'Fit', traded: 'Session', levels: true,
  showTape: true, cumulative: true, flash: true, hideBelow: 0, rowHeight: 18,
};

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

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(CSV, 'minute,page,heapMB,nodes,listeners,documents,barsReq,domSSE,tapeSSE,errors\n');

const browser = await chromium.launch({ executablePath: findChromium() });

/** One page under test, with its own counters and its own CDP session. */
async function makeSubject(name, url, patch) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const s = { name, page, errors: [], bars: 0, domSSE: 0, tapeSSE: 0 };
  page.on('console', (m) => { if (m.type() === 'error') s.errors.push(m.text()); });
  page.on('pageerror', (e) => s.errors.push(String(e)));
  /* Request counts answer two questions a heap graph cannot: whether the profile timer is firing
     at the cadence it claims, and whether the event streams are reconnecting in a loop - which
     looks like healthy memory right up until the venue rate-limits the box. */
  page.on('request', (r) => {
    const u = r.url();
    if (u.includes('/api/bars')) s.bars++;
    else if (u.includes('/api/dom')) s.domSSE++;
    else if (u.includes('/api/tape')) s.tapeSSE++;
  });

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([k, p]) => {
    const saved = JSON.parse(localStorage.getItem(k) || '{}');
    const q = JSON.parse(p);
    for (const g of Object.keys(q)) saved[g] = { ...(saved[g] || {}), ...q[g] };
    localStorage.setItem(k, JSON.stringify(saved));
  }, [KEY, JSON.stringify(patch)]);
  await page.reload({ waitUntil: 'domcontentloaded' });

  s.cdp = await page.context().newCDPSession(page);
  await s.cdp.send('Performance.enable');
  await s.cdp.send('HeapProfiler.enable');
  return s;
}

/* IS IT STILL DRAWING? A leak shows up in the heap; a book that quietly stopped updating does
   not - the page sits there looking perfectly healthy with an hour-old ladder on it. So each
   sample takes a cheap checksum of a strip of the ladder canvas, and two identical checksums a
   minute apart mean the thing has frozen. Prices move every second on this instrument, so a
   repeat is never a coincidence. */
async function pulse(s) {
  try {
    return await s.page.evaluate(() => {
      const cv = document.querySelector('.ladder-cv');
      if (!cv || !cv.width) return -1;
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, Math.min(cv.height, 400)).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0;
      return h;
    });
  } catch { return -2; }
}

async function sample(s, minute) {
  /* Collect first. Without it the reading is "what has been allocated since the last GC", which
     climbs and falls at random and tells you nothing about what is being RETAINED. */
  try { await s.cdp.send('HeapProfiler.collectGarbage'); } catch { /* keep sampling */ }
  const { metrics } = await s.cdp.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  const beat = await pulse(s);
  if (beat === s.lastBeat) s.frozen = (s.frozen || 0) + 1;
  s.lastBeat = beat;
  const row = {
    minute,
    page: s.name,
    beat,
    heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(2),
    nodes: m.Nodes ?? 0,
    listeners: m.JSEventListeners ?? 0,
    documents: m.Documents ?? 0,
    barsReq: s.bars,
    domSSE: s.domSSE,
    tapeSSE: s.tapeSSE,
    errors: s.errors.length,
  };
  appendFileSync(CSV, `${row.minute},${row.page},${row.heapMB},${row.nodes},${row.listeners},${row.documents},${row.barsReq},${row.domSSE},${row.tapeSSE},${row.errors}\n`);
  return row;
}

const subjects = [
  await makeSubject('book-view', `${BASE}/chart.html?panel=p2&view=book&symbol=BTCUSD&venue=bybit&market=inverse&bare=1`,
    { domWin: DOM_SETTINGS }),
  await makeSubject('chart+dock', `${BASE}/chart.html?panel=p1&symbol=BTCUSD&venue=bybit&market=inverse&bare=1`,
    { domWin: { ...DOM_SETTINGS, dock: 'Right panel' } }),
];

console.log(`soak: ${MINUTES} minutes, ${subjects.length} pages, sampling every 60s`);
await new Promise((r) => setTimeout(r, 25_000));   // let both settle and draw
for (const s of subjects) await s.page.screenshot({ path: join(OUT_DIR, `${s.name}-start.png`) });

const history = [];
for (let minute = 0; minute <= MINUTES; minute++) {
  for (const s of subjects) {
    const row = await sample(s, minute);
    history.push(row);
    console.log(`  t=${String(minute).padStart(3)}m ${row.page.padEnd(11)} heap ${String(row.heapMB).padStart(7)}MB  nodes ${String(row.nodes).padStart(6)}  listeners ${String(row.listeners).padStart(5)}  docs ${row.documents}  bars ${row.barsReq}  errs ${row.errors}`);
  }
  if (minute < MINUTES) await new Promise((r) => setTimeout(r, 60_000));
}

/* ------------------------------------------------------------------ verdict */
console.log('\n================ VERDICT ================');
for (const s of subjects) {
  const rows = history.filter((r) => r.page === s.name);
  if (rows.length < 3) continue;
  const first = rows[0];
  const last = rows[rows.length - 1];
  /* The second half against the first: a page that allocates while it warms up and then holds
     steady is healthy, and comparing only the endpoints would call that a leak. */
  const half = Math.floor(rows.length / 2);
  const avg = (a, k) => a.reduce((t, r) => t + r[k], 0) / a.length;
  const h1 = avg(rows.slice(0, half), 'heapMB');
  const h2 = avg(rows.slice(half), 'heapMB');
  const peak = Math.max(...rows.map((r) => r.heapMB));
  console.log(`\n${s.name}`);
  console.log(`  heap       first ${first.heapMB}MB -> last ${last.heapMB}MB   peak ${peak}MB`);
  console.log(`  heap       first half avg ${h1.toFixed(2)}MB -> second half avg ${h2.toFixed(2)}MB  (${((h2 - h1) / h1 * 100).toFixed(1)}%)`);
  console.log(`  nodes      ${first.nodes} -> ${last.nodes}`);
  console.log(`  listeners  ${first.listeners} -> ${last.listeners}`);
  console.log(`  documents  ${first.documents} -> ${last.documents}`);
  console.log(`  /api/bars  ${last.barsReq} requests in ${MINUTES}m  (expected about ${Math.round(MINUTES * 3)} at one per 20s)`);
  console.log(`  SSE opens  dom ${last.domSSE}, tape ${last.tapeSSE}  (expected 1 each; more means reconnects)`);
  console.log(`  console    ${last.errors} errors`);
  console.log(`  liveness   ${s.frozen ? `FROZEN on ${s.frozen} of ${rows.length} samples` : 'redrew between every sample'}`);
  if (s.errors.length) {
    for (const e of [...new Set(s.errors)].slice(0, 6)) console.log(`     ! ${e}`);
  }
}
console.log('\nCSV:', CSV);
for (const s of subjects) {
  await s.page.screenshot({ path: join(OUT_DIR, `${s.name}-end.png`) });
}
await browser.close();
