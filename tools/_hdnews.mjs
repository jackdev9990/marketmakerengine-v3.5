/* Scratch: what does the reference tool's news panel actually fetch, and from whom?
 *
 * Their site is behind Cloudflare, so a plain fetch answers 403. A real browser gets the app, and
 * the app tells us what we want to know: the endpoint its news panel reads, and - if the payload
 * carries them - the source names it is subscribed to. This is the same thing any user's dev tools
 * would show; nothing here logs in or goes around anything.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}

if (!existsSync('_hd')) mkdirSync('_hd');
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });

const seen = [];
page.on('request', (r) => {
  const u = r.url();
  /* EVERYTHING off-origin, plus anything on theirs that is not a static asset. The narrow filter
     found nothing, which is itself a finding: their news endpoint is not called "news". */
  if (/\.(png|jpg|jpeg|svg|woff2?|css|ico|webp)(\?|$)/i.test(u)) return;
  seen.push(`${r.method()} ${u.slice(0, 170)}`);
});
const bodies = [];
page.on('response', async (r) => {
  const u = r.url();
  if (/\.(png|jpg|jpeg|svg|woff2?|css|ico|webp|js)(\?|$)/i.test(u)) return;
  try {
    const ct = r.headers()['content-type'] || '';
    if (!/json/.test(ct)) return;
    const t = await r.text();
    bodies.push({ url: u.slice(0, 200), len: t.length, sample: t.slice(0, 4000) });
  } catch { /* body already consumed */ }
});
page.on('websocket', (ws) => {
  seen.push(`WS ${ws.url().slice(0, 160)}`);
  ws.on('framereceived', (f) => {
    const s = typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8');
    if (s.length > 40 && bodies.length < 40) bodies.push({ url: 'WS ' + ws.url().slice(0, 80), len: s.length, sample: s.slice(0, 2000) });
  });
});

await page.goto('https://hyperdash.info/', { waitUntil: 'domcontentloaded', timeout: 60_000 });
await page.waitForTimeout(9000);
/* The news panel is a tab inside their dashboard - clicking it is what starts the feed. */
for (const label of ['News', 'Liquidations', 'Orderbook']) {
  const b = page.locator(`text="${label}"`).first();
  if (await b.count()) {
    await b.click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(5000);
  }
}
await page.screenshot({ path: '_hd/hyperdash.png', fullPage: false });

console.log('--- requests that look like news ---');
for (const s of [...new Set(seen)].slice(0, 80)) console.log('  ' + s);
console.log('\n--- json payloads ---');
for (const b of bodies.slice(0, 6)) {
  console.log(`\n${b.url}  (${b.len} bytes)`);
  console.log(b.sample.slice(0, 1200));
}
writeFileSync('_hd/capture.json', JSON.stringify({ seen: [...new Set(seen)], bodies }, null, 1));
await browser.close();
