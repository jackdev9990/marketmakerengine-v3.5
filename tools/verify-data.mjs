/* Invariants on the stored bars themselves.
 *
 * Every other check in this repo is about code. This one is about the NUMBERS, which is the only
 * thing a trader actually consumes: a chart that renders beautifully and prints a delta that does
 * not match its own cells is worse than one that fails to draw, because nothing announces it.
 *
 * These are relationships that must hold for any correctly built bar, whatever the venue, grid or
 * day - so a violation is a bug in the accumulator, the rollup or the writer, never a market
 * condition. Sampled across the archive rather than exhaustive, because 2,514 days is minutes of
 * reading and the point is a tripwire, not an audit.
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join('data', 'bars', 'bybit', 'BTCUSD');
if (!existsSync(ROOT)) {
  console.log('no local archive: nothing to check');
  process.exit(0);
}

const grids = readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d)) && d.startsWith('t'));
const EPS = 1e-6;
let checked = 0;
let bad = 0;
const say = (file, line, msg) => { console.error(`  ${file}:${line}  ${msg}`); bad++; };

for (const grid of grids) {
  const dir = join(ROOT, grid);
  const days = readdirSync(dir).filter((f) => f.endsWith('.ndjson')).sort();
  if (!days.length) continue;
  // newest, oldest and one in the middle: enough to catch a format or maths change at either end
  const sample = [days[0], days[Math.floor(days.length / 2)], days[days.length - 1]];

  for (const day of new Set(sample)) {
    const file = join(dir, day);
    const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
    let prevStart = -Infinity;

    lines.forEach((line, i) => {
      let b;
      try { b = JSON.parse(line); } catch { return say(file, i + 1, 'unparseable line'); }
      checked++;

      const cellVol = b.cells.reduce((s, c) => s + c.bidVol + c.askVol, 0);
      const cellDelta = b.cells.reduce((s, c) => s + (c.askVol - c.bidVol), 0);

      if (Math.abs(b.volume - (b.totalBid + b.totalAsk)) > EPS) {
        say(file, i + 1, `volume ${b.volume} != totalBid+totalAsk ${b.totalBid + b.totalAsk}`);
      }
      if (Math.abs(b.delta - (b.totalAsk - b.totalBid)) > EPS) {
        say(file, i + 1, `delta ${b.delta} != totalAsk-totalBid ${b.totalAsk - b.totalBid}`);
      }
      if (Math.abs(cellVol - b.volume) > Math.max(EPS, b.volume * 1e-9)) {
        say(file, i + 1, `cells sum to ${cellVol} but the bar says ${b.volume}`);
      }
      if (Math.abs(cellDelta - b.delta) > Math.max(EPS, Math.abs(b.delta) * 1e-9)) {
        say(file, i + 1, `cell deltas sum to ${cellDelta} but the bar says ${b.delta}`);
      }

      /* The bar's range must contain every price that traded in it - but a cell is labelled with
         its BUCKET's lower bound, so a trade at 68176 on a $5 grid lives in the cell called 68175.
         The cell may therefore sit up to one tick below the low; anything more is a real bug. */
      for (const c of b.cells) {
        if (c.price > b.high + EPS) return say(file, i + 1, `cell ${c.price} above high ${b.high}`);
        if (c.price + tick < b.low - EPS) return say(file, i + 1, `cell ${c.price} more than a tick below low ${b.low}`);
      }
      if (b.high < b.low) say(file, i + 1, `high ${b.high} below low ${b.low}`);
      if (b.open > b.high + EPS || b.open < b.low - EPS) say(file, i + 1, 'open outside the range');
      if (b.close > b.high + EPS || b.close < b.low - EPS) say(file, i + 1, 'close outside the range');

      // the POC is the cell with the most volume, not merely some cell
      if (b.cells.length) {
        let best = -1;
        let bestPrice = null;
        for (const c of b.cells) {
          const v = c.bidVol + c.askVol;
          if (v > best) { best = v; bestPrice = c.price; }
        }
        const pocCell = b.cells.find((c) => Math.abs(c.price - b.poc) < EPS);
        const pocVol = pocCell ? pocCell.bidVol + pocCell.askVol : -1;
        if (pocVol < best - EPS) {
          say(file, i + 1, `poc ${b.poc} holds ${pocVol} but ${bestPrice} holds ${best}`);
        }
      }

      if (b.timeStart <= prevStart) say(file, i + 1, 'bars are not in ascending time order');
      prevStart = b.timeStart;
      if (b.timeEnd <= b.timeStart) say(file, i + 1, 'timeEnd is not after timeStart');
    });
  }
}

console.log(`bars checked: ${checked}, violations: ${bad}`);
process.exitCode = bad ? 1 : 0;
