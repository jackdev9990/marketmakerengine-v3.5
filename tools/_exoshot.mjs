/* Shoot our chart on a given instrument, so it can be put beside the reference tool's own window.
 *   node tools/_exoshot.mjs binance-um BTCUSDT 15m 20
 */
import { boot } from './_mrkdrive.mjs';
import { mkdirSync } from 'node:fs';

const [venue, symbol, tf, tick] = process.argv.slice(2);
const out = process.env.OUT || 'C:/Users/elias/AppData/Local/Temp/claude/C--Users-elias/326bb2f3-18c8-44fe-9160-aa3117d800fd/scratchpad/exocap';
mkdirSync(out, { recursive: true });
const set = {
  'chart.clusterMode': 'Delta-Ladder Cluster',
  'chart.textMode': 'Bid-Ask',
  'chart.tickSize': Number(tick),
};
const { browser, page, errors } = await boot({
  set,
  width: 900, height: 1000, wait: 12000,
  path: `/chart.html?panel=p1&symbol=${symbol}&venue=${venue}&tf=${tf}&tick=${tick}`,
});
const name = `${venue}-${symbol}-${tf}-t${tick}.png`;
await page.screenshot({ path: `${out}/${name}` });
console.log('shot', name, 'errors', errors.slice(0, 5));
await browser.close();
