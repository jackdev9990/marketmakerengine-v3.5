/**
 * Pure resting-stop aggregation. No I/O - fed the trigger orders of the tracked accounts, it
 * produces the per-coin price-bucketed stop map plus the largest individual stops per side.
 *
 * A stop is the OTHER half of the liquidation picture. The liquidation map says where the venue
 * will be forced to close somebody out; this says where traders have told it to close them first.
 * Both are resting orders nobody has to decide to send, which is why a level carrying either one
 * tends not to be crossed quietly.
 *
 * WHICH SIDE SITS WHERE, because it is the thing that makes this map readable and the thing most
 * likely to be got backwards. A stop that BUYS triggers ABOVE the mark: it belongs to a short, and
 * firing it is forced buying into a rising market. A stop that SELLS triggers BELOW: it belongs to
 * a long, and firing it is forced selling into a falling one. So buy stops stack overhead and sell
 * stops stack underneath - the same geometry as the liq map, for the same reason.
 *
 * TAKE-PROFITS ARE EXCLUDED, and not merely because they are a different intent. They sit on the
 * OPPOSITE side: a take-profit buy triggers BELOW the mark and a take-profit sell ABOVE, exactly
 * mirroring the stops. Folding them in would put passive profit-taking and forced stop-outs in the
 * same bucket while cancelling each other's geometry, and the panel would describe nothing. Measured
 * against live data the exclusion is close to free: of $3.2M of trigger notional sampled across the
 * board, take-profits carried under one per cent of it.
 */

export interface StopOrder {
  address: string;
  coin: string;
  /** 'buy' triggers above the mark (a short's stop), 'sell' below (a long's stop). */
  side: 'buy' | 'sell';
  /** The price that arms it - NOT the limit price, which on a stop-limit is the worse fill. */
  triggerPx: number;
  /** Contract size, in coin. */
  sz: number;
  /** |sz * triggerPx| in USD. */
  notional: number;
  /** The venue's own words: 'Stop Market' or 'Stop Limit'. */
  kind: string;
  /** Reduce-only orders cannot exceed the position they protect - see capToPosition. */
  reduceOnly: boolean;
}

/**
 * Trim a wallet's REDUCE-ONLY stops to the position they can actually close.
 *
 * This is not a tidy-up; without it the headline number is simply wrong. A live example, which is
 * why the function exists: one account was long 370.3 BTC and had ELEVEN reduce-only sell stops
 * laddered from 54,940 up to 75,543 totalling 2,189 BTC - 5.9 times the position. Summed naively
 * that one wallet contributed $141M of "resting sell stops" against a position of $28.7M, and it
 * was most of the BTC panel. The orders are all real and all live; they simply cannot all fill.
 * Reduce-only means the venue cancels whatever is left the moment the position reaches zero, so the
 * most that can ever hit the book is the position itself.
 *
 * The position is allocated to the stop price MARKET REACHES FIRST, because that is the one that
 * fills: for a long's sell stops the highest price is nearest below, for a short's buy stops the
 * lowest is nearest above. Whatever the position cannot cover is dropped, and a stop that is
 * partially covered is kept at the size that can actually fill.
 *
 * Orders that are NOT reduce-only are left alone - a stop-entry adds to a position rather than
 * closing one, so nothing caps it.
 *
 * @param szi signed position size in this coin; positive long, negative short, 0 if flat.
 */
export function capToPosition(orders: StopOrder[], szi: number): StopOrder[] {
  const pos = Number.isFinite(szi) ? Math.abs(szi) : 0;
  /* A long is closed by SELLING, a short by BUYING. A reduce-only order on the other side cannot
     execute at all - it would grow the position - so it never reaches the book. */
  const closingSide: 'buy' | 'sell' | null = szi > 0 ? 'sell' : szi < 0 ? 'buy' : null;

  const out: StopOrder[] = [];
  const closing: StopOrder[] = [];
  for (const o of orders) {
    if (!o.reduceOnly) { out.push(o); continue; }
    if (!closingSide || o.side !== closingSide) continue;   // flat, or the wrong way round
    closing.push(o);
  }

  /* Nearest to the market first. Sorting by price rather than by distance from a mark keeps this
     pure and correct even when no mark is known - "nearest" is unambiguous once the side is. */
  closing.sort((a, b) => (closingSide === 'sell' ? b.triggerPx - a.triggerPx : a.triggerPx - b.triggerPx));

  let left = pos;
  for (const o of closing) {
    if (left <= 0) break;
    const sz = Math.min(o.sz, left);
    left -= sz;
    out.push(sz === o.sz ? o : { ...o, sz, notional: sz * o.triggerPx });
  }
  return out;
}

export interface StopBucket {
  price: number;
  buyNotional: number;
  sellNotional: number;
  buySz: number;
  sellSz: number;
  count: number;
}

export interface TopStop {
  address: string;
  triggerPx: number;
  sz: number;
  notional: number;
  side: 'buy' | 'sell';
  kind: string;
}

export interface StopSideTotal {
  orders: number;
  sz: number;
  notional: number;
}

export interface StopMap {
  coin: string;
  mark: number | null;
  updatedAt: number;
  walletCount: number;
  /** the floor an order had to clear to be here at all - the panel says so rather than implying
      the map is everything that rests on this book */
  minOrderUsd: number;
  bucketSize: number;
  buckets: StopBucket[];
  topBuy: TopStop[];
  topSell: TopStop[];
  buy: StopSideTotal;
  sell: StopSideTotal;
}

/** Round x to a "nice" step (1 / 2 / 2.5 / 5 x 10^k) so bucket prices read cleanly. */
export function niceStep(x: number): number {
  if (!Number.isFinite(x) || x <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / pow;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * pow;
}

/** Bucket width ~0.4% of mark - the liq map's own step, so the two maps line up rung for rung. */
export function bucketSize(mark: number): number {
  return niceStep(mark * 0.004);
}

const EMPTY: StopSideTotal = { orders: 0, sz: 0, notional: 0 };

/* A FLOOR ON THE ORDER, not only on the account.
 *
 * The sweep already skips accounts whose whole book is under twenty-five thousand dollars, which
 * is a rate-limit decision. This is a different one and it is about the picture: a large account
 * can rest a dozen two-thousand-dollar stops, and every one of them drew its own level on a chart
 * whose top rows run to tens of millions. "So there's a minimum, so we're not tracking" - his
 * words. Ten thousand is low enough to keep every level anybody trades against and high enough
 * that the ladder is levels rather than dust. */
const ORDER_MIN_USD = Number(process.env.LIQMAP_STOP_ORDER_MIN_USD ?? 10_000);

export function aggregateStops(
  coin: string,
  mark: number | null,
  orders: StopOrder[],
  now: number,
  topN = 200,
  minOrderUsd = ORDER_MIN_USD,
): StopMap {
  /* A TRIGGER THIS FAR FROM THE MARK IS NOT A STOP.
   *
   * The same guard the liq map needs, for a different cause. There the bad numbers come from the
   * venue's own liquidationPx; here they come from the trader - a stop left on a coin that has since
   * moved an order of magnitude, or a fat-fingered price that will never arm. Either way one such
   * row sets the top of the axis and draws every real level into a sliver at the bottom. Twenty
   * times either way is far outside any stop somebody is actually watching. */
  const SANE_MULT = 20;
  const sane = (px: number) => !mark || mark <= 0 || (px > mark / SANE_MULT && px < mark * SANE_MULT);
  const valid = orders.filter(
    (o) =>
      Number.isFinite(o.triggerPx) && o.triggerPx > 0 && sane(o.triggerPx) &&
      Number.isFinite(o.notional) && o.notional >= minOrderUsd &&
      Number.isFinite(o.sz) && o.sz > 0,
  );

  const size = mark && mark > 0 ? bucketSize(mark) : niceStep((valid[0]?.triggerPx ?? 1) * 0.004);

  const byBucket = new Map<number, StopBucket>();
  for (const o of valid) {
    const bucket = Math.round(o.triggerPx / size) * size;
    let b = byBucket.get(bucket);
    if (!b) {
      b = { price: bucket, buyNotional: 0, sellNotional: 0, buySz: 0, sellSz: 0, count: 0 };
      byBucket.set(bucket, b);
    }
    if (o.side === 'buy') { b.buyNotional += o.notional; b.buySz += o.sz; }
    else { b.sellNotional += o.notional; b.sellSz += o.sz; }
    b.count += 1;
  }
  const buckets = [...byBucket.values()].sort((a, b) => a.price - b.price);

  const top = (side: 'buy' | 'sell'): TopStop[] =>
    valid
      .filter((o) => o.side === side)
      .sort((a, b) => b.notional - a.notional)
      .slice(0, topN)
      .map((o) => ({ address: o.address, triggerPx: o.triggerPx, sz: o.sz, notional: o.notional, side, kind: o.kind }));

  const total = (side: 'buy' | 'sell'): StopSideTotal => {
    const rows = valid.filter((o) => o.side === side);
    if (!rows.length) return { ...EMPTY };
    let sz = 0;
    let notional = 0;
    for (const o of rows) { sz += o.sz; notional += o.notional; }
    return { orders: rows.length, sz, notional };
  };

  const wallets = new Set(valid.map((o) => o.address));
  return {
    coin,
    mark: mark ?? null,
    updatedAt: now,
    minOrderUsd,
    walletCount: wallets.size,
    bucketSize: size,
    buckets,
    topBuy: top('buy'),
    topSell: top('sell'),
    buy: total('buy'),
    sell: total('sell'),
  };
}
