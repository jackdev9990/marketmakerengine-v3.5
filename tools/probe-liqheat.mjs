/* Drive the liquidation heatmap the way a reader does, and shoot each state.
 *
 * The gate next door (verify-liqheat.mjs) proves the field is built correctly; this proves the
 * SURFACE works - that the window buttons load, that the crosshair reads out, that a wheel zoom
 * and a drag leave the picture intact, and that none of it throws. Console and pageerror are
 * captured on every step, because a silent screenshot sails straight past a thrown handler.
 *
 *   node tools/probe-liqheat.mjs [outDir] [width] [height]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '_liqshots';
const W = Number(process.argv[3] ?? 1600);
const H = Number(process.argv[4] ?? 1000);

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

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
const warnings = [];
/* HYPERLIQUID'S REFUSALS ARE NOT THIS VIEW'S BUGS. Their per-IP weight budget is shared by every
   lane on this box, and a 502 from the candle proxy under load is one refused request, which the
   view already retries and survives. Counting it as a failure here would train the reader to
   ignore this probe, which is worse than not having one. It is reported, and it does not fail. */
const upstream = (t) => /status of 50\d|50\d \(Bad Gateway\)/.test(t);
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  (upstream(m.text()) ? warnings : errors).push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => {
  localStorage.setItem(key, JSON.stringify({ tabs: [{
    fresh: true, name: 'Liq Map', view: 'liqmap',
    venue: 'bybit', symbol: 'BTCUSD', market: 'inverse',
    timeframe: '15m', tick: 100, date: null,
  }], active: 0 }));
}, 'orderflow.tabs.v2');
await page.reload({ waitUntil: 'domcontentloaded' });

const frame = page.frameLocator('iframe[src*="chart.html"]');
await frame.locator('.lv-canvas').waitFor({ timeout: 40_000 });
await page.waitForTimeout(6000);
await frame.locator('.lv-moderow button', { hasText: 'Heatmap' }).first().click();
await page.waitForTimeout(7000);

const cv = frame.locator('.lv-canvas');
const box = await cv.boundingBox();
const fails = [];
const step = async (name, fn) => {
  const before = errors.length;
  await fn();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(OUT, `probe-${name}.png`) });
  const fresh = errors.slice(before);
  console.log(`${fresh.length ? 'FAIL' : ' ok '}  ${name}${fresh.length ? `  ${fresh[0]}` : ''}`);
  if (fresh.length) fails.push(name);
};

/* The crosshair, parked on the densest part of the field. */
await step('hover', async () => {
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.78);
});

/* Zoom in on the cursor, then drag the window sideways - the two gestures the old view could not
   do at all until it had been zoomed once. */
await step('zoom', async () => {
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
  for (let i = 0; i < 5; i++) {
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(120);
  }
});
await step('pan', async () => {
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, { steps: 12 });
  await page.mouse.up();
});
await step('reset', async () => {
  await frame.locator('.lv-reset').click({ timeout: 4000 }).catch(() => {});
});

/* Intensity all the way up, then back to the middle. */
await step('intensity-high', async () => {
  const t = await frame.locator('.lv-gaintrack').boundingBox();
  await page.mouse.move(t.x + t.width - 1, t.y + t.height / 2);
  await page.mouse.down();
  await page.mouse.up();
});
await step('ramp-inferno', async () => {
  await frame.locator('.lv-ramp').nth(1).click();
});
await step('intensity-mid', async () => {
  const t = await frame.locator('.lv-gaintrack').boundingBox();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await frame.locator('.lv-ramp').nth(0).click();
});

for (const w of ['3D', '7D', '30D', '24H']) {
  await step(`window-${w}`, async () => {
    await frame.locator('.lv-heatrow .lv-tf', { hasText: new RegExp(`^${w}$`) }).first().click();
    await page.waitForTimeout(6000);
  });
}

/* And back to the other two tabs, because a view that only works when opened fresh is not fixed. */
for (const tab of ['Map', 'Stops', 'Heatmap']) {
  await step(`tab-${tab}`, async () => {
    await frame.locator('.lv-moderow button', { hasText: new RegExp(`^${tab}$`) }).first().click();
    await page.waitForTimeout(4000);
  });
}

if (warnings.length) console.log(`\n${warnings.length} upstream refusal(s) tolerated: ${warnings[0]}`);
console.log(fails.length ? `\n${fails.length} FAILING: ${fails.join(', ')}` : '\nevery control drove clean');
console.log(`shots in ${OUT}`);
await browser.close();
process.exitCode = fails.length ? 1 : 0;
