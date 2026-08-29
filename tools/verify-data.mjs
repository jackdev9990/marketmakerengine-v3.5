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
    // the grid directory names its own tick: t10_15m is a $10 ladder on 15-minute bars
    const tick = Number(/^t([0-9.]+)_/.exec(grid)?.[1] ?? 1);
    let prevStart = -Infinity;

    lines.forEach((line, i) => {
      let b;
      try { b = JSON.parse(line); } catch { return say(file, i + 1, 'unparseable line'); }
      checked++;

      /* A CANDLE-FILLED BAR is a different object and says so.
       *
       * The recorder cannot hear minutes it was not running for, and the archive that repairs
       * them properly lands about a day later; until then the venue's own candle gives those
       * minutes their open, high, low, close and volume. What a candle cannot give is where
       * inside its range the volume sat, so the bar carries no cells and claims no side split -
       * and the cell relationships below would be a lie to assert about it.
       *
       * The invariants that DO apply are checked instead, and they are the strict ones: it must
       * claim nothing it cannot support. */
      if (b.src === 'candle') {
        if (b.cells.length) say(file, i + 1, 'a candle-filled bar must carry no cells');
        if (b.totalBid !== 0 || b.totalAsk !== 0 || b.delta !== 0) {
          say(file, i + 1, `a candle carries no side split, so bid/ask/delta must be zero - got ${b.totalBid}/${b.totalAsk}/${b.delta}`);
        }
        if (b.trades !== 0) say(file, i + 1, 'a candle does not count trades');
        if (!(b.high >= b.low && b.high >= b.open && b.high >= b.close
          && b.low <= b.open && b.low <= b.close)) {
          say(file, i + 1, `candle OHLC out of order: o${b.open} h${b.high} l${b.low} c${b.close}`);
        }
        if (!(b.volume >= 0)) say(file, i + 1, `candle volume ${b.volume}`);
        if (b.timeStart <= prevStart) say(file, i + 1, 'bars out of order');
        prevStart = b.timeStart;
        return;
      }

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

/* CROSS-GRID. The same tape stored at two resolutions must agree on the day's totals: a $1/1m
 * ladder and a $10/15m one are the same trades bucketed differently, so volume and delta are
 * invariant. This is the check that would catch a rollup dropping or double-counting a bar, which
 * no amount of looking at a chart reveals - the shape stays plausible either way. */
const dayTotals = (dir, day) => {
  const file = join(dir, `${day}.ndjson`);
  if (!existsSync(file)) return null;
  let volume = 0;
  let delta = 0;
  let bars = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const b = JSON.parse(line);
    volume += b.volume;
    delta += b.delta;
    bars++;
  }
  return { volume, delta, bars };
};

const base = grids.find((g) => g.startsWith('t1_1m'));
if (base) {
  const baseDays = readdirSync(join(ROOT, base)).filter((f) => f.endsWith('.ndjson')).map((f) => f.slice(0, -7));
  for (const grid of grids) {
    if (grid === base) continue;
    const days = readdirSync(join(ROOT, grid)).filter((f) => f.endsWith('.ndjson')).map((f) => f.slice(0, -7));
    const shared = days.filter((d) => baseDays.includes(d)).sort();
    if (!shared.length) continue;
    for (const day of [shared[0], shared[shared.length - 1]]) {
      const a = dayTotals(join(ROOT, base), day);
      const c = dayTotals(join(ROOT, grid), day);
      if (!a || !c) continue;
      const vGap = Math.abs(a.volume - c.volume);
      const dGap = Math.abs(a.delta - c.delta);
      /* Today's file is still being written, and the two grids are flushed at different moments,
         so the newest day is allowed to differ - anything older must match to a rounding error. */
      const tol = Math.max(1, a.volume * 1e-9);
      if (day === baseDays[baseDays.length - 1]) continue;
      if (vGap > tol) { console.error(`  ${day}: ${base} volume ${a.volume} vs ${grid} ${c.volume}`); bad++; }
      if (dGap > tol) { console.error(`  ${day}: ${base} delta ${a.delta} vs ${grid} ${c.delta}`); bad++; }
    }
  }
}

console.log(`bars checked: ${checked}, violations: ${bad}`);
process.exitCode = bad ? 1 : 0;
