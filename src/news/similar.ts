/* Two headlines, one event.
 *
 * The exact key in tag.ts catches the same wire copy arriving through two publishers, which is most
 * repetition. It cannot catch the squawk lane, where four accounts watch the same screen and type
 * what they see in their own words:
 *
 *   FinancialJuice   Trump: Iran is completely collapsing
 *   First Squawk     IRAN IS COMPLETELY COLLAPSING!!! PRESIDENT DJT
 *
 * Same minute, same event, two rows. There is no normalisation that turns one of those strings into
 * the other, so this compares what they are ABOUT instead: the significant words they share.
 *
 * THE DANGER IS EATING A REAL STORY, and it is worse than the noise it removes - a headline that
 * never appears cannot be noticed, while a repeat merely annoys. So the test is deliberately hard
 * to pass and has two vetoes that fire before it is even considered:
 *
 *   NUMBERS MUST MATCH. "Fed cuts rates by 25bp" and "Fed cuts rates by 50bp" share every word that
 *   matters and are different events. Any figure in one that is not in the other ends it.
 *
 *   DIRECTION MUST NOT CONFLICT. "OPEC agrees to raise output" and "OPEC agrees to cut output" are
 *   opposites written almost identically. So are beats and misses, inflow and outflow, up and down.
 *
 * Only then: at least three shared significant words, and they must be most of the shorter headline
 * - seven tenths of it. Two stories that merely share a subject do not pass. "Oil prices rise on
 * supply concerns" and "Oil prices rise after OPEC meeting" share three words out of five, which is
 * six tenths, and they stay as two rows.
 */

import { tag } from './tag.js';

/* Words that carry no subject. Kept short on purpose: a long stopword list starts deleting the
   difference between two headlines rather than the noise in them. */
const STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'as', 'that', 'this', 'it', 'its',
  'has', 'have', 'had', 'will', 'would', 'says', 'say', 'said', 'after', 'over', 'into', 'about',
  'more', 'than', 'per', 'amid', 'now', 'new', 'just', 'breaking', 'update', 'alert', 'exclusive',
]);

/* Pairs that mean the opposite of each other. A headline containing one and a headline containing
   the other are not the same story however much else they share. */
const OPPOSITES: Array<[string, string]> = [
  ['raise', 'cut'], ['raises', 'cuts'], ['hike', 'cut'], ['hikes', 'cuts'],
  ['up', 'down'], ['rise', 'fall'], ['rises', 'falls'], ['rose', 'fell'],
  ['gain', 'loss'], ['gains', 'losses'], ['surge', 'plunge'], ['surges', 'plunges'],
  ['jumps', 'slides'], ['climbs', 'drops'], ['climb', 'drop'], ['jump', 'slide'],
  ['beats', 'misses'], ['beat', 'miss'], ['strengthens', 'weakens'], ['widens', 'narrows'],
  ['inflow', 'outflow'], ['inflows', 'outflows'], ['buy', 'sell'], ['buys', 'sells'],
  ['long', 'short'], ['approves', 'rejects'], ['approve', 'reject'], ['opens', 'closes'],
  ['above', 'below'], ['higher', 'lower'], ['bullish', 'bearish'], ['grows', 'shrinks'],
  ['adds', 'removes'], ['expands', 'contracts'], ['wins', 'loses'], ['accepts', 'refuses'],
  /* The Fed's own two-word fork, met on the squawk wires: "rates on hold" against "rates may
     rise" are opposite events written with almost no verbs to clash. */
  ['hold', 'hike'], ['hold', 'raise'], ['hold', 'cut'], ['holds', 'hikes'], ['holds', 'raises'],
  ['holds', 'cuts'], ['unchanged', 'hike'], ['unchanged', 'raise'], ['unchanged', 'cut'],
  ['hold', 'rise'], ['hold', 'rises'], ['holds', 'rise'], ['holds', 'rises'],
];

const clean = (title: string): string => title
  .toLowerCase()
  .replace(/^(breaking|update|just in|alert|exclusive|watch)\s*[:\-]\s*/i, '')
  .replace(/https?:\/\/\S+/g, ' ');

/** Every figure in a headline, normalised so 4,600 and 4600 are the same number. */
function figures(title: string): Set<string> {
  const out = new Set<string>();
  for (const m of clean(title).matchAll(/\d[\d,.]*\s*(?:%|bps?|bn|billion|mln|million|trillion|k)?/g)) {
    const raw = m[0].replace(/[,\s]/g, '').replace(/\.$/, '');
    if (raw) out.add(raw);
  }
  return out;
}

/** The words a headline is about. */
export function significant(title: string): Set<string> {
  const out = new Set<string>();
  for (const w of clean(title).replace(/[^a-z0-9% ]+/g, ' ').split(/\s+/)) {
    if (!w || STOP.has(w)) continue;
    /* A bare number is compared by figures() rather than counted as a subject word, or every
       headline with a year in it looks like every other. */
    if (/^\d/.test(w)) continue;
    if (w.length < 3) continue;
    out.add(w);
  }
  return out;
}

/* A HEADLINE THAT DENIES SOMETHING IS NOT THE HEADLINE THAT ASSERTS IT, and the two are written
   almost identically: "Fed officials signal one more cut this year" against "signal NO more cuts",
   or "Thailand has no plan to tax gold" against "Thailand to tax gold". One word, opposite meaning,
   and it is a word short enough that the subject test throws it away. So it is tested for on its
   own, before anything else. */
const NEGATIONS = new Set([
  'no', 'not', 'never', 'nothing', 'none', 'denies', 'denied', 'deny', 'rejects', 'rejected',
  'refuses', 'refused', 'without', 'halts', 'halted', 'cancels', 'cancelled', 'scrapped',
  'unlikely', 'ruled', 'rules', 'nor', 'neither', 'cannot', 'wont', 'isnt', 'arent', 'doesnt',
]);

function negated(title: string): boolean {
  const words = clean(title).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/);
  return words.some((w) => NEGATIONS.has(w));
}

/* WHO IS DOING IT. "China halts gas imports from Russia" and "India halts gas imports from Russia"
   share four words of five and are two different events; the only thing separating them is the
   actor, and an actor is usually a country or an institution.
 *
 * A bounded list rather than a cleverness: capitalisation cannot help here because a squawk line is
 * already in capitals, and a general proper-noun detector would be a guess dressed up as a rule.
 * What matters is the SHAPE of the test below - an actor in one that is absent from the other, in
 * BOTH directions - which is what tells "China does X" from "India does X" while leaving "Trump
 * says X" and "X, says President DJT" as one story, because neither names an actor the other
 * contradicts. */
const ACTORS = new Set([
  'us', 'usa', 'america', 'american', 'china', 'chinese', 'japan', 'japanese', 'india', 'indian',
  'russia', 'russian', 'ukraine', 'ukrainian', 'israel', 'israeli', 'iran', 'iranian', 'germany',
  'german', 'france', 'french', 'britain', 'british', 'uk', 'eu', 'europe', 'european', 'korea',
  'korean', 'taiwan', 'canada', 'canadian', 'mexico', 'brazil', 'turkey', 'saudi', 'opec', 'syria',
  'syrian', 'thailand', 'thai', 'venezuela', 'nigeria', 'egypt', 'pakistan', 'indonesia',
  'fed', 'ecb', 'boj', 'boe', 'pboc', 'imf', 'sec', 'cftc', 'treasury', 'kremlin', 'nato',
  'trump', 'powell', 'lagarde', 'bessent', 'putin', 'xi', 'zelenskiy', 'zelensky',
]);

const actorsIn = (words: Set<string>): Set<string> => {
  const out = new Set<string>();
  for (const w of words) if (ACTORS.has(w)) out.add(w);
  return out;
};

/* AND THE TAGGER ALREADY KNOWS WHO IS WHO. "Apple cuts its revenue guidance" and "Amazon cuts its
   revenue guidance" share three words of four and name different companies - which no word list
   here should have to learn, because the instrument dictionary learned it already. Two headlines
   that each name an instrument, and name none in common, are two stories.
 *
 * The symbols are passed in where the caller already has them: the poller tags every story on the
 * way in, so the archive never pays to tag one twice. */
export function sameStory(
  a: string,
  b: string,
  symsA?: string[],
  symsB?: string[],
  relaxed = false,
): boolean {
  /* A figure in one that is not in the other: different event, whatever else matches. */
  const fa = figures(a);
  const fb = figures(b);
  if (fa.size || fb.size) {
    for (const f of fa) if (!fb.has(f)) return false;
    for (const f of fb) if (!fa.has(f)) return false;
  }

  /* One denies, one asserts. */
  if (negated(a) !== negated(b)) return false;

  const wa = significant(a);
  const wb = significant(b);
  if (wa.size < 3 || wb.size < 3) return false;

  for (const [x, y] of OPPOSITES) {
    if ((wa.has(x) && wb.has(y)) || (wa.has(y) && wb.has(x))) return false;
  }

  /* Each names an actor the other does not: two events, not one. Both directions are required, or
     "Trump: Iran collapsing" and "Iran collapsing, says President DJT" would come apart on the
     attribution alone. */
  const aa = actorsIn(wa);
  const ab = actorsIn(wb);
  const onlyA = [...aa].some((x) => !ab.has(x));
  const onlyB = [...ab].some((x) => !aa.has(x));
  if (onlyA && onlyB) return false;

  /* Different instruments, different stories. */
  const sa = symsA ?? tag(a, { fallback: [] }).assets.map((x) => x.sym);
  const sb = symsB ?? tag(b, { fallback: [] }).assets.map((x) => x.sym);
  if (sa.length && sb.length && !sa.some((x) => sb.includes(x))) return false;

  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  /* RELAXED is for transcription twins - two services transcribing the same audio squawk wear
     each other's words, and three-shared-words-of-seven-tenths is too hard a pass for lines
     that short ("RATES ON HOLD" vs "NO CHANGE TO RATES" share two words of four). The vetoes
     above still apply in full: figures, direction, actors, instruments. */
  if (shared < (relaxed ? 2 : 3)) return false;
  return shared / Math.min(wa.size, wb.size) >= (relaxed ? 0.5 : 0.7);
}
