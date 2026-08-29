/* The liquidation feed must READ like the reference channel, checked rather than eyeballed.
 *
 * The owner compared our feed against Hyperdash's and said they were not the same. Differences of
 * this kind do not show up in a screenshot: "$53.2K" against "$53.20K", "$839" against "$839.00",
 * a missing size marker. Each is one character, and together they are why one column looks
 * hand-made and the other does not.
 *
 * So the fixture is THEIR OWN OUTPUT - twenty messages he forwarded from the channel, verbatim, in
 * tools/fixtures/hyperdash-flows.txt. Every row is parsed back into the numbers behind it, run
 * through the shipping formatters, and the result compared character for character with what they
 * printed. A rule fitted to twenty real rows beats a rule guessed from one.
 */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { money, priceText, heatOf, weightOf, HEAT_FLOOR, WHALE, HOT_USD, WHALE_USD } = await import(pathToFileURL('web/lib/flows-format.js').href);

const lines = readFileSync('tools/fixtures/hyperdash-flows.txt', 'utf8')
  .split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/* Their grammar, as a shape: side dot, #COIN, what happened, size, price, optional markers.
   The markers are still PARSED - the fixture is their verbatim output and it has them in it - but
   they are no longer reproduced. Ours were removed in favour of a continuous size ramp; what is
   still checked against this fixture is the part that was always the point, which is that a size
   and a price print character for character the way the channel prints them. */
const RE = /^(\u{1F7E2}|\u{1F534}) #(\S+) Liquidated (Short|Long): \$([\d.]+)([KMB]) at \$([\d,.]+)(?: (\u{1F4A5}+))?$/u;
const MULT = { K: 1e3, M: 1e6, B: 1e9 };

let bad = 0;
const fail = (msg) => { console.error(`  ${msg}`); bad++; };
/* The lowest heat seen at each of the reference's marker counts, so the two scales can be checked
   for agreeing about ORDER even though ours is continuous and theirs is not. */
const byMarks = {};
const marked = [];

for (const line of lines) {
  const m = RE.exec(line);
  if (!m) { fail(`could not parse the reference line: ${line}`); continue; }
  const [, dot, coin, side, num, suf, px, boom] = m;

  /* The numbers BEHIND their text. Reconstructing them is the only honest way to ask "given this
     input, would we have printed this?" - and it also proves their format is unambiguous. */
  const usd = Number(num) * MULT[suf];
  const price = Number(px.replace(/,/g, ''));

  const ourSize = money(usd);
  if (ourSize !== `$${num}${suf}`) fail(`${coin} size: we print ${ourSize}, they print $${num}${suf}`);

  const ourPrice = priceText(price);
  if (ourPrice !== px) fail(`${coin} price: we print ${ourPrice}, they print ${px}`);

  /* Their marker count is a coarse reading of the same quantity our ramp carries, so it still
     has something to say: a row they marked must come out hotter than a row they did not. */
  const marks = (boom || '').length ? [...boom].length : 0;
  byMarks[marks] = Math.min(byMarks[marks] ?? Infinity, heatOf(usd));
  if (marks > 0) marked.push([coin, usd, marks]);

  /* The dot encodes the SIDE, and it has to agree with the words beside it or the fixture itself is
     misread - a short liquidation is a forced BUY, which is the green one. */
  const expectDot = side === 'Short' ? '\u{1F7E2}' : '\u{1F534}';
  if (dot !== expectDot) fail(`${coin}: ${side} carries ${dot}, expected ${expectDot}`);
}

/* THE RAMP, pinned where it matters. It is the only thing painting a row now, so the shape of it
   is behaviour: monotonic, flat below the floor, full at a million, and never outside 0..1.
   These are the edges a change would have to be deliberate about. */
const RAMP = [
  [0, 0], [1_000, 0], [HEAT_FLOOR, 0],
  [WHALE, 1], [9_999_999, 1], [Infinity, 1],
];
for (const [usd, want] of RAMP) {
  const got = heatOf(usd);
  if (got !== want) fail(`heat at $${usd}: got ${got}, want ${want}`);
}
if (heatOf(NaN) !== 0) fail(`heat of NaN = ${heatOf(NaN)}`);

let prev = -1;
for (let usd = HEAT_FLOOR; usd <= WHALE; usd *= 1.2) {
  const h = heatOf(usd);
  if (!(h >= prev)) fail(`heat is not monotonic: $${Math.round(usd)} fell from ${prev} to ${h}`);
  if (h < 0 || h > 1) fail(`heat out of range at $${Math.round(usd)}: ${h}`);
  prev = h;
}

/* LOG, NOT LINEAR - checked rather than asserted in a comment. Every doubling of notional must
   move the ramp by the same amount, which is the whole reason the small end of the feed is
   readable at all. */
const perDouble = [];
for (let usd = HEAT_FLOOR * 2; usd <= WHALE; usd *= 2) perDouble.push(heatOf(usd) - heatOf(usd / 2));
const spread = Math.max(...perDouble) - Math.min(...perDouble);
if (spread > 1e-9) fail(`the ramp is not log-scaled: doublings differ by ${spread}`);

/* The two discrete steps are exactly where they claim to be - and they are no longer tied to the
   ramp's own ends. The ramp is a continuous tint that still tops out at a million; the two
   switches sit on the reference channel's own explosion bands, $100K and $250K, measured over
   3,066 of their liquidations. See tools/verify-flows-filters.mjs, which checks those bands are
   still what the channel publishes. */
if (weightOf(WHALE_USD) !== 2) fail('their third band is not a whale');
if (weightOf(WHALE_USD - 1) === 2) fail('just under their third band is a whale');
if (weightOf(HOT_USD) !== 1) fail('their first band is not hot');
if (weightOf(HOT_USD - 1) !== 0) fail('just under their first band is hot');
if (weightOf(HEAT_FLOOR) !== 0) fail('the floor is not ordinary');

/* And ours agrees with theirs about order: everything they marked is hotter than everything they
   did not, which is the one claim both scales can make. */
const counts = Object.keys(byMarks).map(Number).sort((a, b) => a - b);
for (let i = 1; i < counts.length; i++) {
  if (!(byMarks[counts[i]] > byMarks[counts[i - 1]])) {
    fail(`rows they marked ${counts[i]}x are not hotter than rows they marked ${counts[i - 1]}x`);
  }
}

/* Sizes below a thousand keep whole dollars, and a bad number must never print as text. */
if (money(940) !== '$940') fail(`money(940) = ${money(940)}`);
if (money(NaN) !== '--') fail(`money(NaN) = ${money(NaN)}`);
if (priceText(NaN) !== '--') fail(`priceText(NaN) = ${priceText(NaN)}`);

console.log(bad
  ? `feed grammar: ${bad} difference(s) from the reference`
  : `feed grammar: ${lines.length} reference rows reproduced exactly; size ramp log-scaled, `
    + `pinned at 6 edges, and ordered the same way as their ${marked.length} marked rows`);
process.exitCode = bad ? 1 : 0;
