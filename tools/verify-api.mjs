/* Hit the running server the way the client does and assert the data invariants the renderer
 * relies on. A violated invariant here IS a visible glitch there - a misordered ladder draws
 * upside down, a NaN draws nothing, a POC outside the range draws a floating box.
 *
 *   node tools/verify-api.mjs        (needs `npm run serve` running)
 */
const BASE = 'http://localhost:8080';

const iso = (d) => d.toISOString().slice(0, 10);
const today = new Date();
const to = iso(today);
const from20 = iso(new Date(today.getTime() - 20 * 86_400_000));
const from400 = iso(new Date(today.getTime() - 400 * 86_400_000));

let failures = 0;
const fail = (label, msg) => {
  failures++;
  console.log(`  FAIL ${label}: ${msg}`);
};

function checkBars(label, r) {
  if (r.error) return fail(label, r.error);
  const bars = r.bars;
  if (!Array.isArray(bars) || !bars.length) return fail(label, 'no bars');
  const tfMs = r.tfMinutes * 60_000;
  let prev = -Infinity;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    for (const k of ['timeStart', 'open', 'high', 'low', 'close', 'volume', 'delta', 'poc', 'cvdClose']) {
      if (!Number.isFinite(b[k])) return fail(label, `bar[${i}].${k} is ${b[k]}`);
    }
    if (b.timeStart <= prev) return fail(label, `bar[${i}] out of order`);
    prev = b.timeStart;
    if (b.timeStart % tfMs !== 0) return fail(label, `bar[${i}] not aligned to ${r.tfMinutes}m`);
    if (b.high < b.low) return fail(label, `bar[${i}] high < low`);
    if (b.open > b.high + 1e-9 || b.open < b.low - 1e-9) return fail(label, `bar[${i}] open outside range`);
    if (b.close > b.high + 1e-9 || b.close < b.low - 1e-9) return fail(label, `bar[${i}] close outside range`);
    /* A CANDLE-FILLED MINUTE HAS VOLUME AND NO SIDES, and that is the point of it. Where the
       recorder was not listening the venue's own kline supplies the bar's extremes and its
       volume, and a candle does not say where in its range the volume sat or which side took it -
       so it carries no cells and claims no split, rather than an even one that would read as
       measured. See live/gapFill.ts. Asking such a bar to balance is asking it to invent the
       number it exists to withhold. */
    if (b.src !== 'candle'
        && Math.abs(b.volume - (b.totalBid + b.totalAsk)) > 1e-6 * Math.max(1, b.volume)) {
      return fail(label, `bar[${i}] volume != bid+ask`);
    }
    if (Math.abs(b.delta - (b.totalAsk - b.totalBid)) > 1e-6 * Math.max(1, b.volume)) {
      return fail(label, `bar[${i}] delta != ask-bid`);
    }
    // cells: sorted high -> low, on-grid, POC is the max-volume cell's price
    let best = -1;
    let bestPrice = NaN;
    let cellSum = 0;
    for (let c = 0; c < b.cells.length; c++) {
      const cell = b.cells[c];
      if (!Number.isFinite(cell.price) || !Number.isFinite(cell.bidVol) || !Number.isFinite(cell.askVol)) {
        return fail(label, `bar[${i}].cells[${c}] non-finite`);
      }
      if (c > 0 && cell.price >= b.cells[c - 1].price) return fail(label, `bar[${i}] ladder not descending`);
      const rem = Math.abs(cell.price / r.tick - Math.round(cell.price / r.tick));
      if (rem > 1e-6) return fail(label, `bar[${i}].cells[${c}] off-grid price ${cell.price} for tick ${r.tick}`);
      const v = cell.bidVol + cell.askVol;
      cellSum += v;
      if (v > best) { best = v; bestPrice = cell.price; }
    }
    /* Same exemption as the side split above, for the same reason: a candle-filled bar carries
       the venue's volume and no ladder at all. */
    if (b.src !== 'candle' && Math.abs(cellSum - b.volume) > 1e-6 * Math.max(1, b.volume)) {
      return fail(label, `bar[${i}] cell volumes do not sum to bar volume`);
    }
    if (b.cells.length && bestPrice !== b.poc) {
      return fail(label, `bar[${i}] poc ${b.poc} is not the max-volume cell ${bestPrice}`);
    }
  }
  /* CVD is a running sum of delta, but it no longer starts at zero for the window: it is seeded
     from the archive so the same bar reads the same number whatever is loaded. So the invariant is
     the STEP, not the origin - each bar's close is the previous one plus this bar's delta - which
     is a stricter test than the old one anyway, because it catches a break anywhere in the series
     rather than only a wrong total. */
  let run = bars.length ? bars[0].cvdClose : 0;
  for (let i = 1; i < bars.length; i++) {
    run += bars[i].delta;
    if (Math.abs(run - bars[i].cvdClose) > 1e-6 * Math.max(1, Math.abs(run))) {
      return fail(label, `bar[${i}] cvdClose is not the previous close plus this bar's delta`);
    }
  }
  console.log(`  ok   ${label}: ${bars.length} bars, source $${r.source.tick}/${r.source.tfMinutes}m`);
}

async function get(path) {
  return fetch(BASE + path).then((x) => x.json()).catch((e) => ({ error: String(e) }));
}

const CASES = [
  ['BTC 15m/$10 20d', `/api/bars?symbol=BTCUSD&venue=bybit&tf=15&tick=10&from=${from20}&to=${to}`],
  ['BTC 5m/$5 20d', `/api/bars?symbol=BTCUSD&venue=bybit&tf=5&tick=5&from=${from20}&to=${to}`],
  ['BTC 1h/$25 20d', `/api/bars?symbol=BTCUSD&venue=bybit&tf=60&tick=25&from=${from20}&to=${to}`],
  ['BTC 1d/$100 400d', `/api/bars?symbol=BTCUSD&venue=bybit&tf=1440&tick=100&from=${from400}&to=${to}`],
  ['ETH spot 15m/$0.5 20d', `/api/bars?symbol=ETHUSDT&venue=binance-spot&tf=15&tick=0.5&from=${from20}&to=${to}`],
];

console.log('verify-api against ' + BASE);
for (const [label, path] of CASES) {
  checkBars(label, await get(path));
}

// open interest: finite, ordered, aligned
const oi = await get(`/api/oi?market=cm&symbol=BTCUSD_PERP&tf=15&from=${from20}&to=${to}`);
if (oi.error || !oi.bars?.length) fail('OI cm 15m', oi.error || 'no bars');
else {
  let prev = -Infinity;
  let bad = false;
  for (const o of oi.bars) {
    if (!Number.isFinite(o.close) || o.ts <= prev || o.high < o.low) { bad = true; break; }
    prev = o.ts;
  }
  if (bad) fail('OI cm 15m', 'invariant violated');
  else console.log(`  ok   OI cm 15m: ${oi.bars.length} points`);
}

console.log(failures ? `\n${failures} FAILURES` : '\nall API invariants hold');
process.exitCode = failures ? 1 : 0;
