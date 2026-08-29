/* Footprint patterns: absorption, icebergs and exhaustion.
 *
 * These are the readings people actually take off a footprint, and each is a claim about a PRICE
 * LEVEL rather than about a bar - so each is computed per cell and reported with the level it
 * happened at, which is what makes it actionable.
 *
 * A word on what these can and cannot see. This works from aggregated footprint cells, not the
 * raw tape, so it can measure how much traded at a level and which side was aggressive, but not
 * the order-by-order sequence. That is enough for absorption and exhaustion, which are volume and
 * outcome relationships. It is NOT enough for a true iceberg, which is defined by a resting order
 * refilling faster than it is consumed - that needs the book. What is detected here is the
 * FOOTPRINT SIGNATURE of one: repeated heavy trade at a level that does not move, which is the
 * same evidence a trader reads off the chart, and is named honestly as such.
 *
 * Every threshold is a setting rather than a constant, because "heavy" is instrument-relative and
 * a hardcoded number would be right for BTC and wrong for everything else.
 */

/** Median, used because volume per level is heavy-tailed and a mean would chase the outliers. */
function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * ABSORPTION: heavy aggression into a level that fails to move price through it.
 *
 * The signature is one-sided volume well above normal at a level, where the bar's close ends up on
 * the WRONG side of that level for the aggressor. Buyers lifting hard into a level and the bar
 * closing below it means someone sold them everything they wanted.
 *
 * @returns {Array<{index, price, side, volume, ratio}>} side is the ABSORBED aggressor
 */
export function absorption(bars, opts) {
  const mult = opts.volumeMultiple;
  const minRatio = opts.sideRatio;
  const out = [];

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!b.cells || b.cells.length < 3) continue;

    const levelVols = b.cells.map((c) => c.bidVol + c.askVol);
    const typical = median(levelVols);
    if (typical <= 0) continue;

    for (const c of b.cells) {
      const vol = c.bidVol + c.askVol;
      if (vol < typical * mult) continue;

      const buyHeavy = c.askVol >= (c.bidVol || 1) * minRatio;
      const sellHeavy = c.bidVol >= (c.askVol || 1) * minRatio;
      if (!buyHeavy && !sellHeavy) continue;

      /* The test that makes it absorption rather than merely a busy level: price had to FAIL to
       * continue. Aggressive buying at a level that closes below it was absorbed. */
      if (buyHeavy && b.close <= c.price) {
        out.push({ index: i, price: c.price, side: 'buy', volume: vol, ratio: vol / typical });
      } else if (sellHeavy && b.close >= c.price) {
        out.push({ index: i, price: c.price, side: 'sell', volume: vol, ratio: vol / typical });
      }
    }
  }
  return out;
}

/**
 * ICEBERG SIGNATURE: a level that keeps absorbing across CONSECUTIVE bars without giving way.
 *
 * Named a signature rather than an iceberg because a genuine iceberg is a book phenomenon - a
 * resting order refilling as it is hit - and the book is not in evidence here. What is in evidence
 * is repeated heavy trade at the same level over several bars while price stays on one side of it,
 * which is what a trader reads as one.
 *
 * @returns {Array<{price, from, to, bars, volume}>}
 */
export function icebergs(bars, opts) {
  const minBars = opts.minBars;
  const mult = opts.volumeMultiple;
  const hits = absorption(bars, { volumeMultiple: mult, sideRatio: opts.sideRatio });

  // group by price level, then look for runs of consecutive bar indices at that level
  const byPrice = new Map();
  for (const h of hits) {
    if (!byPrice.has(h.price)) byPrice.set(h.price, []);
    byPrice.get(h.price).push(h);
  }

  const out = [];
  for (const [price, list] of byPrice) {
    list.sort((a, b) => a.index - b.index);
    let run = [list[0]];
    const flush = () => {
      if (run.length >= minBars) {
        out.push({
          price,
          from: run[0].index,
          to: run[run.length - 1].index,
          bars: run.length,
          volume: run.reduce((a, x) => a + x.volume, 0),
        });
      }
    };
    for (let i = 1; i < list.length; i++) {
      // consecutive means adjacent bars; a gap ends the run, since a level revisited an hour
      // later is a different event
      if (list[i].index === run[run.length - 1].index + 1) run.push(list[i]);
      else {
        flush();
        run = [list[i]];
      }
    }
    flush();
  }
  return out.sort((a, b) => a.from - b.from);
}

/**
 * EXHAUSTION: the opposite reading - aggression drying up at an extreme.
 *
 * A bar whose high (or low) prints on very THIN volume after a run in that direction is a failure
 * to follow through. Measured against the same bar's typical level so it stays instrument-relative.
 *
 * @returns {Array<{index, price, side, volume}>}
 */
export function exhaustion(bars, opts) {
  const thinFraction = opts.thinFraction;
  const lookback = opts.trendBars;
  const out = [];

  for (let i = lookback; i < bars.length; i++) {
    const b = bars[i];
    if (!b.cells || b.cells.length < 3) continue;

    const levelVols = b.cells.map((c) => c.bidVol + c.askVol);
    const typical = median(levelVols);
    if (typical <= 0) continue;

    // was there a run into this bar at all? without one there is nothing to exhaust
    const prior = bars.slice(i - lookback, i);
    const rising = prior.every((p, k) => k === 0 || p.close >= prior[k - 1].close);
    const falling = prior.every((p, k) => k === 0 || p.close <= prior[k - 1].close);
    if (!rising && !falling) continue;

    const extreme = rising ? b.cells[0] : b.cells[b.cells.length - 1];
    if (!extreme) continue;
    const vol = extreme.bidVol + extreme.askVol;
    if (vol > typical * thinFraction) continue;

    out.push({ index: i, price: extreme.price, side: rising ? 'buy' : 'sell', volume: vol });
  }
  return out;
}

/** Everything, in one pass, so the caller does not recompute the shared work three times. */
export function detect(bars, opts) {
  if (!bars || !bars.length) return { absorption: [], icebergs: [], exhaustion: [] };
  const abs = opts.showAbsorption
    ? absorption(bars, { volumeMultiple: opts.volumeMultiple, sideRatio: opts.sideRatio })
    : [];
  return {
    absorption: abs,
    icebergs: opts.showIcebergs
      ? icebergs(bars, {
        volumeMultiple: opts.volumeMultiple,
        sideRatio: opts.sideRatio,
        minBars: opts.icebergMinBars,
      })
      : [],
    exhaustion: opts.showExhaustion
      ? exhaustion(bars, { thinFraction: opts.thinFraction, trendBars: opts.trendBars })
      : [],
  };
}
