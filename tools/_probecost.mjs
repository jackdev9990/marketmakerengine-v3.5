/* WHAT A GRID COSTS. Every panel is a whole application in its own document, which is the choice
   that makes two charts genuinely independent - and the bill for it has never been measured. This
   opens one pane, then his three-pane desk, and reports heap and CPU for each, live tape running.

     node tools/_probecost.mjs */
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

const ONE = { root: { size: 1, id: 'p1', src: {} } };
const THREE = { root: { size: 1, axis: 'x', kids: [
  { size: 0.34, axis: 'y', kids: [
    { size: 0.4, id: 'p2', src: { view: 'flows' } },
    { size: 0.6, id: 'p3', src: { view: 'news' } },
  ] },
  { size: 0.66, id: 'p1', src: {} },
] } };

const browser = await chromium.launch({ executablePath: findChromium() });

/** Open a layout, let it settle and run live for a while, then report what it is using. */
async function measure(name, layout) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(([l]) => {
    localStorage.setItem('orderflow.layout.v1', JSON.stringify(l));
    localStorage.setItem('orderflow.tabs.v2', JSON.stringify({ tabs: [
      { venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null },
    ], active: 0 }));
  }, [layout]);
  await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
  await page.locator('.sh-cell').first().waitFor({ timeout: 40_000 });
  await page.waitForTimeout(20_000);          // bars, tape and the feeds all up and running

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics
    .map((m) => [m.name, m.value]));
  const a = await read();
  await page.waitForTimeout(30_000);          // thirty seconds of live tape
  const b = await read();

  const heap = await page.evaluate(() => {
    const frames = [...document.querySelectorAll('.sh-cell iframe')];
    return { frames: frames.length, heap: performance.memory ? performance.memory.usedJSHeapSize : 0 };
  });
  const cpuSeconds = (b.TaskDuration ?? 0) - (a.TaskDuration ?? 0);
  console.log(`${name}: ${heap.frames} panel(s)`);
  console.log(`  main-document heap ${(heap.heap / 1e6).toFixed(1)} MB`);
  console.log(`  documents ${b.Documents}, frames ${b.Frames}, listeners ${b.JSEventListeners}`);
  console.log(`  CPU over 30s of live tape: ${cpuSeconds.toFixed(1)}s of task time (${(cpuSeconds / 30 * 100).toFixed(0)}% of one core)`);
  await page.close();
}

await measure('one pane ', ONE);
await measure('the desk ', THREE);
await browser.close();
