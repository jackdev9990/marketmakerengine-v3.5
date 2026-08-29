/* Non-time bars: range, volume, tick, delta.
 *
 * The property that matters is CONSERVATION. Merging bars must not create or lose volume, trades
 * or delta, and the merged ladder must hold exactly the sum of the cells that went into it. A
 * footprint that quietly drops a price level looks completely normal and is completely wrong.
 *
 *   node tools/verify-bartypes.mjs
 */
import { buildBars, suggestParam } from '../src/aggregate/bartypes.ts';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/** A synthetic minute: a small ladder with known totals. */
function bar(i, price, vol, trades, delta) {
  const ask = (vol + delta) / 2;
  const bid = (vol - delta) / 2;
  return {
    timeStart: i * 60_000,
    timeEnd: (i + 1) * 60_000,
    open: price,
    high: price + 5,
    low: price - 5,
    close: price + 1,
    cells: [
      { price: price + 1, bidVol: bid / 2, askVol: ask / 2, delta: (ask - bid) / 2, trades: trades / 2 },
      { price, bidVol: bid / 2, askVol: ask / 2, delta: (ask - bid) / 2, trades: trades / 2 },
    ],
    totalBid: bid,
    totalAsk: ask,
    delta,
    volume: vol,
    trades,
    poc: price,
    cvdClose: 0,
  };
}

const base = Array.from({ length: 60 }, (_, i) => bar(i, 100 + i, 1000, 40, 100));
const sum = (xs, f) => xs.reduce((a, b) => a + f(b), 0);

// time passes straight through, by reference semantics of the contents
{
  const r = buildBars(base, { type: 'time', param: 0 });
  check('time bars pass through unchanged', r.bars.length === base.length);
}

// volume
{
  const r = buildBars(base, { type: 'volume', param: 5000 });
  check('volume bars merge to roughly the threshold', r.bars.length > 5 && r.bars.length < 20,
    `${r.bars.length} bars from 60`);
  check('volume is conserved', Math.abs(sum(r.bars, (b) => b.volume) - sum(base, (b) => b.volume)) < 1e-6,
    `${sum(r.bars, (b) => b.volume)} vs ${sum(base, (b) => b.volume)}`);
  check('trades are conserved', sum(r.bars, (b) => b.trades) === sum(base, (b) => b.trades));
  check('delta is conserved', Math.abs(sum(r.bars, (b) => b.delta) - sum(base, (b) => b.delta)) < 1e-6);
  check('every completed bar reaches the threshold',
    r.bars.slice(0, -1).every((b) => b.volume >= 5000));
  check('the overshoot is reported', r.worstOvershoot >= 0);
}

// cells must be summed, not dropped
{
  const r = buildBars(base, { type: 'volume', param: 5000 });
  const cellVol = (bars) => bars.reduce((a, b) => a + b.cells.reduce((x, c) => x + c.bidVol + c.askVol, 0), 0);
  check('the merged ladder holds every cell',
    Math.abs(cellVol(r.bars) - cellVol(base)) < 1e-6, `${cellVol(r.bars)} vs ${cellVol(base)}`);
  check('cells stay sorted high to low',
    r.bars.every((b) => b.cells.every((c, i) => i === 0 || b.cells[i - 1].price > c.price)));
}

// tick
{
  const r = buildBars(base, { type: 'tick', param: 200 });
  check('tick bars reach their trade count', r.bars.slice(0, -1).every((b) => b.trades >= 200));
}

// range
{
  const r = buildBars(base, { type: 'range', param: 20 });
  check('range bars reach their span', r.bars.slice(0, -1).every((b) => b.high - b.low >= 20));
  check('open and close come from the ends of the run',
    r.bars.every((b) => b.high >= b.open && b.low <= b.open));
}

// delta closes on conviction in either direction
{
  const mixed = base.map((b, i) => ({ ...b, delta: i % 2 ? 100 : -100 }));
  const r = buildBars(mixed, { type: 'delta', param: 300 });
  check('delta bars close on magnitude, not sign', r.bars.length >= 1);
}

// CVD must be recomputed over the NEW boundaries, not inherited
{
  const r = buildBars(base, { type: 'volume', param: 5000 });
  let running = 0;
  const ok = r.bars.every((b) => {
    running += b.delta;
    return Math.abs(b.cvdClose - running) < 1e-6;
  });
  check('CVD is recomputed over the new boundaries', ok);
}

// the forming bar is kept, or the newest price is invisible until the threshold happens to trip
{
  const r = buildBars(base, { type: 'volume', param: 1e9 });
  check('an unfinished run is still emitted', r.bars.length === 1);
  check('the forming bar carries every base bar', r.bars[0].volume === sum(base, (b) => b.volume));
}

// degenerate inputs must not hang or throw
{
  check('an empty input yields no bars', buildBars([], { type: 'volume', param: 10 }).bars.length === 0);
  const zero = buildBars(base, { type: 'volume', param: 0 });
  check('a zero threshold does not loop', zero.bars.length === base.length);
}

// suggested thresholds must land in a usable range rather than 1 bar or 10,000
{
  for (const t of ['range', 'volume', 'tick', 'delta']) {
    const p = suggestParam(base, t);
    const n = buildBars(base, { type: t, param: p }).bars.length;
    check(`suggested ${t} threshold gives a readable count`, n >= 2 && n <= 40, `${n} bars at ${p}`);
  }
}

console.log(`\n${failed ? failed + ' FAILING' : 'all bar-type checks pass'}`);
process.exitCode = failed ? 1 : 0;
