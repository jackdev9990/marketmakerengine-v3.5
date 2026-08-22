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

const { money, priceText, boomFor } = await import(pathToFileURL('web/lib/flows-format.js').href);

const lines = readFileSync('tools/fixtures/hyperdash-flows.txt', 'utf8')
  .split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/* Their grammar, as a shape: side dot, #COIN, what happened, size, price, optional markers. */
const RE = /^(\u{1F7E2}|\u{1F534}) #(\S+) Liquidated (Short|Long): \$([\d.]+)([KMB]) at \$([\d,.]+)(?: (\u{1F4A5}+))?$/u;
const MULT = { K: 1e3, M: 1e6, B: 1e9 };

let bad = 0;
const fail = (msg) => { console.error(`  ${msg}`); bad++; };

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

  const ourBoom = boomFor(usd);
  if (ourBoom !== (boom || '')) {
    fail(`${coin} at ${ourSize}: we mark "${ourBoom}", they mark "${boom || ''}"`);
  }

  /* The dot encodes the SIDE, and it has to agree with the words beside it or the fixture itself is
     misread - a short liquidation is a forced BUY, which is the green one. */
  const expectDot = side === 'Short' ? '\u{1F7E2}' : '\u{1F534}';
  if (dot !== expectDot) fail(`${coin}: ${side} carries ${dot}, expected ${expectDot}`);
}

/* The marker rule, stated as a boundary rather than only as the samples that happened to occur.
   These are the edges the fixture pins down; a change that moves them is a change of behaviour. */
const EDGES = [
  [99_999, ''], [100_000, '\u{1F4A5}'], [129_980, '\u{1F4A5}'],
  [249_690, '\u{1F4A5}\u{1F4A5}'], [268_140, '\u{1F4A5}\u{1F4A5}\u{1F4A5}'],
  [9_999_999, '\u{1F4A5}\u{1F4A5}\u{1F4A5}'],
];
for (const [usd, want] of EDGES) {
  const got = boomFor(usd);
  if (got !== want) fail(`marker at $${usd}: got "${got}", want "${want}"`);
}

/* Sizes below a thousand keep whole dollars, and a bad number must never print as text. */
if (money(940) !== '$940') fail(`money(940) = ${money(940)}`);
if (money(NaN) !== '--') fail(`money(NaN) = ${money(NaN)}`);
if (priceText(NaN) !== '--') fail(`priceText(NaN) = ${priceText(NaN)}`);

console.log(bad
  ? `feed grammar: ${bad} difference(s) from the reference`
  : `feed grammar: ${lines.length} reference rows reproduced exactly, markers pinned at 6 edges`);
process.exitCode = bad ? 1 : 0;
