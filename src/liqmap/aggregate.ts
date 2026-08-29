/**
 * Pure liquidation-distribution aggregation. No I/O - fed whale positions, it produces the
 * per-coin price-bucketed liq map plus the largest individual liqs per side. Dependency-free so
 * the arithmetic can be tested on its own.
 *
 * Longs liquidate BELOW mark (price falls into their liqPx); shorts liquidate ABOVE (price rises
 * into it). So on the map, long clusters sit under the mark and short clusters over it.
 *
 * Ported from the HyperDiscipline liqmap service, which ran this against the same Hyperliquid
 * endpoints. The maths is unchanged; only the plumbing around it is new.
 */

export interface WhalePosition {
  address: string;
  szi: number;      // signed size; > 0 long, < 0 short
  liqPx: number;    // liquidation price (> 0)
  notional: number; // |position value| in USD
  leverage: number;
}

export interface LiqBucket {
  price: number;
  longNotional: number;
  shortNotional: number;
  /* Size in COINS, per side. The panel prints "16,406 BTC" beside the dollars the way the
     reference does, and dividing notional by the bucket's price would not give it: notional is
     the position's value at the MARK, and the bucket is keyed on the price it gets closed at. The
     two differ by exactly the distance the panel is reporting. */
  longSz: number;
  shortSz: number;
  count: number;
}

export interface TopLiq {
  address: string;
  liqPx: number;
  notional: number;
  /** the position itself, in coins - "1268 BTC @ $29,910" is one row of the reference's panel */
  sz: number;
  leverage: number;
  side: 'long' | 'short';
}

export interface LiqMap {
  coin: string;
  mark: number | null;
  updatedAt: number;
  whaleCount: number;
  bucketSize: number;
  buckets: LiqBucket[];
  /* How many positions are on each side, ALL of them - not how many made the top list.
     The panel used topLong.length for its count and the full bucket sum for its dollars, so on
     any coin with more than the top-N positions a side the two numbers were describing
     different populations. A bucket's own `count` cannot answer this: it counts positions
     landing in that price step whichever way round they are. */
  longCount: number;
  shortCount: number;
  /** the same two populations in coins, for the panel's headline figures */
  longSz: number;
  shortSz: number;
  topLong: TopLiq[];
  topShort: TopLiq[];
}

/** Round x to a "nice" step (1 / 2 / 2.5 / 5 x 10^k) so bucket prices read cleanly. */
export function niceStep(x: number): number {
  if (!Number.isFinite(x) || x <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / pow;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * pow;
}

/* A LEVEL IS A HUNDRED DOLLARS WIDE ON BTC, because that is what the reference's own tooltip says:
   "Price: $82,800 - $82,900". Ours was 0.4% of the mark - a $200 to $500 band - which is why the
   bars looked like slabs beside theirs: a bar is drawn at the height of the price it owns, so a
   band four times too wide is a bar four times too thick.

   0.125% of the mark, snapped to the NEAREST nice rung rather than rounded up. Rounding up is what
   made this brittle: $79,000 gives a target of 98.75 and lands on 100, while $82,800 gives 103.5
   and lands on 200 - the same market, the same band, twice the width, because the target crossed a
   power of ten. Nearest-in-log picks 100 for both, which is the number their tooltip prints. */
export function bucketSize(mark: number): number {
  return nearestStep(mark * 0.00125);
}

/** The 1 / 2 / 2.5 / 5 rung closest to x in log space, so a small drift cannot double the step. */
export function nearestStep(x: number): number {
  if (!Number.isFinite(x) || x <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(x)));
  let best = pow;
  let bestErr = Infinity;
  for (const f of [0.5, 1, 2, 2.5, 5, 10]) {
    const step = f * pow;
    const err = Math.abs(Math.log(step) - Math.log(x));
    if (err < bestErr) { bestErr = err; best = step; }
  }
  return best;
}

export function aggregateCoin(
  coin: string,
  mark: number | null,
  positions: WhalePosition[],
  now: number,
  topN = 200,
): LiqMap {
  /* A LIQUIDATION PRICE THIS FAR FROM THE MARK IS NOT ONE.
   *
   * Hyperliquid reports a `liquidationPx` per position and some of them are nonsense: BTC's map
   * carried a bucket at a hundred and sixty-three BILLION against a mark of seventy-seven
   * thousand. The notional attached to it is ordinary - it is the PRICE that is impossible - so
   * totals were never wrong, but anything that scales to the range was: the map's price axis was
   * set by that one row, and every real level drew into the bottom fortieth of the canvas.
   *
   * It was filtered where it was drawn first, which fixed the picture and left the bad datum in
   * the payload, the archive and every future consumer. Twenty times either way is far past any
   * real liquidation and nowhere near two-million-times, so it goes at the source. */
  const SANE_MULT = 20;
  const sane = (px: number) => !mark || mark <= 0 || (px > mark / SANE_MULT && px < mark * SANE_MULT);
  const valid = positions.filter(
    (p) =>
      Number.isFinite(p.liqPx) && p.liqPx > 0 && sane(p.liqPx) &&
      Number.isFinite(p.notional) && p.notional > 0 &&
      Number.isFinite(p.szi) && p.szi !== 0,
  );

  const size = mark && mark > 0 ? bucketSize(mark) : niceStep((valid[0]?.liqPx ?? 1) * 0.004);

  const byBucket = new Map<number, LiqBucket>();
  for (const p of valid) {
    const bucket = Math.round(p.liqPx / size) * size;
    let b = byBucket.get(bucket);
    if (!b) {
      b = { price: bucket, longNotional: 0, shortNotional: 0, longSz: 0, shortSz: 0, count: 0 };
      byBucket.set(bucket, b);
    }
    if (p.szi > 0) { b.longNotional += p.notional; b.longSz += p.szi; }
    else { b.shortNotional += p.notional; b.shortSz += Math.abs(p.szi); }
    b.count += 1;
  }
  const buckets = [...byBucket.values()].sort((a, b) => a.price - b.price);

  const top = (side: 'long' | 'short'): TopLiq[] =>
    valid
      .filter((p) => (side === 'long' ? p.szi > 0 : p.szi < 0))
      .sort((a, b) => b.notional - a.notional)
      .slice(0, topN)
      .map((p) => ({
        address: p.address,
        liqPx: p.liqPx,
        notional: p.notional,
        sz: Math.abs(p.szi),
        leverage: p.leverage,
        side,
      }));

  const whales = new Set(valid.map((p) => p.address));
  return {
    coin,
    mark: mark ?? null,
    updatedAt: now,
    whaleCount: whales.size,
    bucketSize: size,
    buckets,
    longCount: valid.filter((p) => p.szi > 0).length,
    shortCount: valid.filter((p) => p.szi < 0).length,
    longSz: valid.reduce((n, p) => (p.szi > 0 ? n + p.szi : n), 0),
    shortSz: valid.reduce((n, p) => (p.szi < 0 ? n + Math.abs(p.szi) : n), 0),
    topLong: top('long'),
    topShort: top('short'),
  };
}
