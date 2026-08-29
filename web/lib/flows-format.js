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
 * HOW BIG THIS IS, on one continuous scale.
 *
 * This used to be three tiers and up to three emoji per row, fitted to Hyperdash's own published
 * output. The owner replaced it after looking at Coinglass's real-time feed beside ours, and he
 * was right: emoji are the loudest AI tell a trading tool can wear, they render as tofu boxes on
 * a machine without colour-emoji coverage, and three tiers is a staircase where the underlying
 * quantity is smooth. A cascade of $180K prints and a cascade of $900K prints both came out
 * "very large" and looked identical.
 *
 * So size is now ONE number the row is painted with, and nothing else. Small prints are barely
 * tinted, large ones are saturated, and there is no step in between for the eye to mistake for a
 * category boundary.
 *
 * LOG, NOT LINEAR, and this is the whole reason it reads: notional in this feed spans four orders
 * of magnitude. Linear against a million puts every print under $100K in the bottom tenth of the
 * ramp - which is most of the feed, rendered as one indistinguishable wash. A log ramp gives each
 * DOUBLING the same amount of ink, so $50K, $100K and $200K are three visibly different rows,
 * which is how a trader actually reads size.
 */

/* The bottom of the ramp. Below this a print is drawn flat - the feed's own minimum filter can go
   lower than this and should still show those rows, just without claiming they are notable. */
export const HEAT_FLOOR = 10_000;

/* THE TOP, and it is a round number on purpose. A million dollars is the figure people say out
   loud, it is the filter step Coinglass tops out at, and it is where this feed's own whale
   treatment begins - so the ramp reaching full strength and the row becoming a whale are the same
   event rather than two nearby ones. */
export const WHALE = 1_000_000;

const SPAN = Math.log(WHALE / HEAT_FLOOR);

/**
 * 0 to 1: how hard to paint this row.
 * @param {number} usd notional
 */
export const heatOf = (usd) => {
  /* NOT `!Number.isFinite`, which was the first spelling and is wrong in the one direction that
     matters. Infinity is not finite, so an unbounded notional fell through to 0 and the largest
     value the type can hold was painted as the smallest thing in the feed. A number this function
     cannot read is unknown and gets nothing; a number too big to represent is still too big, and
     the clamp below is the right answer to it. */
  if (typeof usd !== 'number' || Number.isNaN(usd)) return 0;
  if (usd >= WHALE) return 1;
  if (usd <= HEAT_FLOOR) return 0;
  return Math.log(usd / HEAT_FLOOR) / SPAN;
};

/**
 * The two DISCRETE steps, for the things a continuous ramp cannot carry.
 *
 * Type weight and ink colour cannot be interpolated - a font is 600 or it is 700, and text either
 * has enough contrast against its ground or it does not - so there are exactly two switches:
 *
 *   1  HOT    the tint is strong enough that dimmed ink stops being readable on it
 *   2  WHALE  full saturation, and the row earns the backdrop
 *
 * THE BREAKS ARE THE REFERENCE CHANNEL'S OWN. It marks a liquidation with one, two or three
 * explosions, and over 3,066 of them in twenty days those bands are exactly $100K, $150K and
 * $250K - no print under $100K carried one and none over $250K carried fewer than three. Two
 * switches rather than three because three near-identical row treatments is noise, so this takes
 * their outer pair. Measured by tools/hyperdash-flows-thresholds.mjs.
 */
export const HOT_USD = 100_000;
export const WHALE_USD = 250_000;
export const weightOf = (usd) => (usd >= WHALE_USD ? 2 : usd >= HOT_USD ? 1 : 0);

/** What the row's tooltip says about its size, in words. */
export const sizeWord = (usd) => ['ordinary', 'large', 'whale'][weightOf(usd)];
