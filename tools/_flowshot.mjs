/* The flows feed, photographed over a KNOWN set of prints.
 *
 * A run of liquidations happens when it happens, so waiting for one to walk past the camera is not
 * a test. Both feed routes are answered here with a fixture built from the reference channel's own
 * 2026-08-23 minute, which is how a screenful of rows - majors, a sub-cent coin, a HIP-3 market,
 * one of every kind - can be looked at in a single pass.
 *
 *   node tools/_flowshot.mjs out.png [width] [height]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const e = join(root, d, sub, 'chrome.exe');
    if (existsSync(e)) return e;
  }
  throw new Error('no chromium');
}

const now = Date.now();
const t = (secondsAgo) => now - secondsAgo * 1000;
/* Ordinary prints, then the reference channel's own busiest minute, then one more after it. */
const rows = [
  { ts: t(3600), coin: 'BTC', price: 77_590, size: 0.87, usd: 67_700, side: 'short', address: '0xeb807f2b47e789e10e06955efd4e24988d57e6c7', method: 'market', kind: 'liq', dp: 1 },
  { ts: t(3200), coin: 'ZEC', price: 831.406, size: 96.9, usd: 80_550, side: 'short', address: '0x866840b2f1d32ed1fe3993a7d9c6f46cb0489665', method: 'market', kind: 'liq', dp: 3 },
  { ts: t(2400), coin: 'BTC', price: 77_915.84, size: 151, usd: 11_760_000, side: 'short', address: '0xd1d4c361d93c185ce134cef55efba0cb52475af9', method: 'imminent', kind: 'imminent', away: 0.004 },
  { ts: t(1200), coin: 'TRUMP', price: 2.7851, size: 41_417, usd: 115_350, side: 'short', address: '0x0daa121202238a2dc5aaafda7d8c23673bcb9b23', method: 'market', kind: 'liq', dp: 4 },
  /* The run: six forced closes inside forty seconds, four coins, $420.13K. */
  { ts: t(320), coin: 'ETH', price: 2405.79, size: 29.64, usd: 71_310, side: 'long', address: '0x4058aa7cf4ac2f32771d3c39d6ea2274e58fae6d', method: 'market', kind: 'liq', dp: 2 },
  { ts: t(314), coin: 'ETH', price: 2404.29, size: 79.99, usd: 192_340, side: 'long', address: '0x0b5a0354eff79f2a18b6e02c3fac2dd2cd83fb84', method: 'market', kind: 'liq', dp: 2 },
  { ts: t(308), coin: 'TRUMP', price: 2.896, size: 32_500, usd: 94_120, side: 'long', address: '0x1eee88c09b7320453e2e709c61204c99ef5f7ba5', method: 'market', kind: 'liq', dp: 4 },
  { ts: t(300), coin: 'XRP', price: 1.4737, size: 296_343, usd: 436_720, side: 'long', address: '0x803d7e301ce25f8285f79ece057a93ed2fd2ece9', method: 'market', kind: 'liq', dp: 4 },
  { ts: t(292), coin: 'XRP', price: 1.4737, size: 37_463, usd: 55_210, side: 'long', address: '0xa315f4385c1cc084770899aa79f72774b5de744a', method: 'market', kind: 'liq', dp: 4 },
  { ts: t(285), coin: 'FARTCOIN', price: 0.174629, size: 394_378, usd: 68_870, side: 'long', address: '0xa0f17d88b6f3f9d0e2f0b0f8bb3d7f6c1d0a5b21', method: 'market', kind: 'liq', dp: 6 },
  { ts: t(20), coin: 'PUMP', price: 0.00507682, size: 13_335_121, usd: 67_700, side: 'long', address: '0x07db2041735dd5629bef288698606bf0b258acd6', method: 'market', kind: 'liq', dp: 8 },
  /* One of every other kind, because a row type nobody photographs is a row type nobody checks.
     The TWAP and the close are the reference channel's own, verbatim. */
  { ts: t(900), coin: 'xyz:DRAM', price: 58.78, size: 193_954.9, usd: 11_400_000, side: 'long', address: '0x30afce2f6842bf183c7e3fe7162e279ff0b6393e', method: 'twap', kind: 'twap', minutes: 150 },
  { ts: t(150), coin: 'HYPE', price: 34.21, size: 92_663, usd: 3_170_000, side: 'long', address: '0xa43682a1f129e4faf0152175cc03c44e4957e8cf', method: 'close', kind: 'close', pnl: 775_770, dp: 2 },
].map((r) => ({ ...r, symbol: r.coin }));

const b = await chromium.launch({ executablePath: findChromium() });
const W = Number(process.argv[3] || 1500);
const H = Number(process.argv[4] || 940);
const p = await b.newPage({ viewport: { width: W, height: H } });
const bad = [];
p.on('pageerror', (e) => bad.push('pageerror: ' + String(e).slice(0, 160)));
p.on('console', (m) => { if (m.type() === 'error') bad.push('console: ' + m.text().slice(0, 160)); });

await p.route('**/api/flows/history*', (route) => route.fulfill({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ rekt: rows, symbols: [...new Set(rows.map((r) => r.coin))], oldest: rows[0].ts, more: false }),
}));
/* The live route is a stream. One batch and then silence is enough to paint - the fixture above is
   what the view actually renders, and this proves the socket path draws the same rows. */
await p.route('**/api/flows?*', (route) => route.fulfill({
  status: 200,
  contentType: 'text/event-stream',
  body: `event: source\ndata: ${JSON.stringify({ venue: 'hyperliquid', coins: 40 })}\n\ndata: ${JSON.stringify(rows)}\n\n`,
}));

await p.goto(process.env.LC_ORIGIN ?? 'http://localhost:8080', { waitUntil: 'domcontentloaded' });
await p.evaluate((k) => localStorage.setItem(k, JSON.stringify({ tabs: [{ fresh: true, name: 'New Tab' }], active: 0 })), 'orderflow.tabs.v2');
/* Large closes are off by default and this is the one place they have to be looked at. The two
   migration flags are set with them: a fresh profile would otherwise run the one-shot that moved
   old installs to liquidations only, and photograph a feed with three of its four kinds hidden. */
await p.evaluate(() => {
  localStorage.setItem('orderflow.flows.kinds.v1', JSON.stringify(['liq', 'imminent', 'twap', 'close']));
  localStorage.setItem('orderflow.migrated.flowsLiqOnly', '1');
  localStorage.setItem('orderflow.migrated.flowsTwap', '1');
  /* And the one-shot that narrows an existing reader to the three kinds this window is for, which
     would otherwise strip the large close out of the set chosen just above. */
  localStorage.setItem('orderflow.migrated.flowsQuiet', '1');
});
await p.reload({ waitUntil: 'domcontentloaded' });
const f = p.frameLocator('iframe[src*="chart.html"]');
await p.waitForTimeout(3500);
/* The entry has been called both "Liquidations" and "Liquidations feed"; match either rather than
   failing a visual check over a label. */
await f.getByText(/^Liquidations( feed)?$/).first().click({ timeout: 20000 });
await f.locator('.fl-row').first().waitFor({ timeout: 20000 }).catch(() => {});
await p.waitForTimeout(2500);
/* FLOW_OPEN=filter photographs the panel open - the menus are half of what this view is. */
if (process.env.FLOW_OPEN === 'filter') {
  await f.locator('.fl-fbtn').first().click({ timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(900);
}
await p.screenshot({ path: process.argv[2] });
/* THE MOTION IS CHECKED, NOT ASSUMED. A still cannot show a transition, and an animation that
   silently stopped existing - a renamed keyframe, a dropped rule - would look exactly like this
   screenshot. So a row is given the arrival class in the page and the browser is asked whether it
   actually plays and finishes. */
const motion = await f.locator('.fl-stack').first().evaluate((stack) => new Promise((res) => {
  const probe = document.createElement('div');
  probe.className = 'fl-row up fresh';
  stack.appendChild(probe);
  const name = getComputedStyle(probe).animationName;
  const t0 = performance.now();
  probe.addEventListener('animationend', () => {
    res({ name, ms: Math.round(performance.now() - t0) });
    probe.remove();
  }, { once: true });
  setTimeout(() => { res({ name, ms: -1 }); probe.remove(); }, 1500);
})).catch(() => null);
const n = await f.locator('.fl-row').count().catch(() => 0);
/* THE MARKS, COUNTED. Art that never arrives looks exactly like art that was never asked for, so
   the camera says how many rows are wearing a logo and how many are still on their initials. */
const art = await f.locator('.fl-mark.art').count().catch(() => 0);
const marks = await f.locator('.fl-mark').count().catch(() => 0);
console.log(`${process.argv[2]}  rows: ${n}  marks: ${art}/${marks} with art`);
console.log(`  arrival: ${motion ? `${motion.name} in ${motion.ms}ms` : 'not measured'}`);
console.log(bad.length ? '  ' + [...new Set(bad)].slice(0, 5).join('\n  ') : '  clean');
await b.close();
