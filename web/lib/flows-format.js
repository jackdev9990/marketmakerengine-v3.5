/* How a liquidation READS - the feed's text, with no DOM in it.
 *
 * Pulled out of the view so it can be checked against the reference channel's real output rather
 * than by eye. tools/verify-flows.mjs runs every rule here over a fixture of Hyperdash's own
 * messages, which is the only way to know the wording actually matches instead of nearly matching:
 * "$53.2K" against their "$53.20K" is invisible in a screenshot and wrong in a column.
 */

/* $100.39K, $1.24M - the flow channels' own grammar, and the reason is legibility rather than
   taste: a column of full notionals is a column nobody can compare down.
   ALWAYS two decimals, including trailing zeros: the reference prints "$53.20K", and dropping the
   zero to "$53.2K" makes a column of sizes ragged where every other row has four characters. */
export const money = (v) => {
  if (!Number.isFinite(v)) return '--';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  return `$${v.toFixed(0)}`;
};

/* The price is printed at the instrument's OWN resolution: $674.2352 and $0.00402608 are both
   right, and rounding either to two decimals would throw away the thing being reported.
   Three significant figures turned PUMP's 0.00439971 into 0.0044 - a sub-cent coin has all of its
   information in those digits, and the reference channel prints every one of them.
   TWO DECIMALS MINIMUM. Their "$839.00" was our "$839": Number(x.toFixed(4)) drops trailing zeros,
   so a price that lands on a round cent lost the cents while the row beside it carried four
   decimals. A price column reads down; the fractional part cannot come and go. */
export const priceText = (p) => {
  if (!Number.isFinite(p)) return '--';
  const fmt = (max) => p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: max });
  if (p >= 1000) return fmt(4);
  if (p >= 1) return fmt(4);
  return fmt(8);
};

/**
 * The reference's size markers.
 *
 * Hyperdash appends 💥 to a liquidation that is large in absolute dollars, up to three. Fitted to
 * its own published output rather than guessed: across a sample of twenty, every row under $100K
 * carried none, $129.98K carried one, $249.69K carried two, and $268.14K carried three. That is a
 * $100K floor and then the nearest hundred thousand, capped at three - the one rule that reproduces
 * all twenty, and notably NOT a simple floor(), which puts $268.14K at two.
 *
 * It is deliberately about absolute size rather than about the coin: the marker exists to make a
 * cascade visible while scrolling, and half a million dollars is worth noticing whichever ticker it
 * happened on.
 */
export const TIER_1 = 100_000;
export const TIER_2 = 150_000;
export const TIER_3 = 250_000;

/**
 * How big this is, 0-3.
 *
 * The row's TINT and its MARKERS are the same scale rather than two scales that happen to agree - a
 * row shaded as large while marked as ordinary would be the tool arguing with itself. The
 * thresholds fitted to the reference channel's own output land exactly on the tiers these rows were
 * already tinted by, which is the reason one function can serve both.
 */
export const tierOf = (usd) => (usd >= TIER_3 ? 3 : usd >= TIER_2 ? 2 : usd >= TIER_1 ? 1 : 0);
export const boomFor = (usd) => (Number.isFinite(usd) ? '💥'.repeat(tierOf(usd)) : '');
