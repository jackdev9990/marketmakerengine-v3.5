/* Shoot the chart, drag the pane RIGHT (into the future), shoot again. */
import { boot } from './_mrkdrive.mjs';
import { mkdirSync } from 'node:fs';
const [venue, symbol, tf, tick] = process.argv.slice(2);
const out = process.env.OUT || '_shots';
mkdirSync(out, { recursive: true });
const set = {
  'chart.clusterMode': 'Delta Ladder Profile',
  'chart.textMode': 'Bid-Ask',
  'chart.tickSize': Number(tick),
  'appearance.minCellPx': 26,
  'chart.minClusterHeightForText': 7,
  'chart.fastMode': false,
  'chart.clusterMergeText': true,
  'markers.show': true,
};
const { browser, page, errors } = await boot({
  set, width: 900, height: 1000, wait: 12000,
  path: `/chart.html?panel=p1&symbol=${symbol}&venue=${venue}&tf=${tf}&tick=${tick}`,
});
const name = `future-${venue}-${symbol}-${tf}-t${tick}.png`;
await page.screenshot({ path: `${out}/${name}` });
const vp0 = await page.evaluate(() => (globalThis.__vp ? globalThis.__vp() : null));
await page.mouse.move(450, 500);
await page.mouse.down();
for (let i = 1; i <= 10; i++) { await page.mouse.move(450 + i * 30, 500); await page.waitForTimeout(40); }
await page.mouse.up();
await page.waitForTimeout(1500);
const vp1 = await page.evaluate(() => (globalThis.__vp ? globalThis.__vp() : null));
await page.screenshot({ path: `${out}/panned-${name}` });
console.log('shot', name, 'vp0', JSON.stringify(vp0), 'vp1', JSON.stringify(vp1), 'errors', errors.slice(0, 5));
await browser.close();
