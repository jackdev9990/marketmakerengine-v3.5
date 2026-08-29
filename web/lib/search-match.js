/* MATCHING WHAT SOMEBODY TYPED against what a thing is called.
 *
 * Its own module because there are two search boxes over the same vocabulary - the settings window
 * and the indicator picker - and they had two different matchers. The picker's was
 * `name.includes(query)`, so typing "auto markers" found nothing at all: the indicator is called
 * "Auto-markers", and a hyphen is not a space. One box could find a thing the other could not, in
 * a product where they are two doors onto the same house.
 *
 * Substring matching is also why "av" could not find Anchored VWAP: that phrase does not contain
 * the letters a-v next to each other. Nor does "point of control" contain "poc", or "net longs"
 * contain "nl". Every abbreviation a trader actually types is precisely the thing a substring
 * search cannot see.
 *
 * Four ways to match, in descending confidence, plus a vocabulary:
 *
 *   1. The word itself, anywhere in the name, the path, or the address.
 *   2. The ACRONYM of the name - "av" for Anchored VWAP, "nl" for Net Longs.
 *   3. A SYNONYM, in both directions: typing "poc" finds "Point of control", and typing
 *      "point of control" finds a field whose only text is "poc".
 *   4. A SUBSEQUENCE, which is what absorbs a typo: "ancored" still finds "anchored", because
 *      every letter appears in order.
 *
 * Every token has to match by at least one of those, so extra words narrow rather than widen.
 */

/* The vocabulary. Left side is what gets typed, right side is what the tree calls it - and it is
 * read in BOTH directions, so neither half has to be the one you happen to know. */
export const SYNONYMS = {
  poc: 'point of control',
  npoc: 'naked point of control',
  va: 'value area',
  vah: 'value area high',
  val: 'value area low',
  cvd: 'cumulative volume delta',
  vwap: 'volume weighted average price',
  avwap: 'anchored volume weighted average price',
  oi: 'open interest',
  fpbs: 'footprint bar statistics',
  tpo: 'time price opportunity market profile',
  im: 'imbalance boxes',
  sib: 'stacked imbalances',
  rekt: 'liquidations forced closes',
  liq: 'order book heatmap liquidity depth resting limit orders bookmap',
  dom: 'depth of market order book',
  ma: 'moving average',
  bb: 'bollinger bands',
  rsi: 'relative strength index',
  macd: 'moving average convergence divergence',
  frvp: 'fixed range volume profile',
  cpl: 'composite profile left',
  cpr: 'composite profile right',
  vp: 'volume profile',
  nl: 'net longs',
  ns: 'net shorts',
  ofa: 'order flow analyzer',
  dbars: 'delta bars',
  bg: 'background',
  tf: 'timeframe period',
  font: 'typeface text',
};

export const norm = (v) => String(v).toLowerCase().replace(/colour/g, 'color');

/** Initials of every word, so "Anchored VWAP" answers to "av". */
export function acronym(label) {
  return norm(label).split(/[^a-z0-9]+/).filter(Boolean).map((w) => w[0]).join('');
}

/** Is `w` present in `hay` as a WHOLE word?
 *
 * Scanned, not built into a RegExp. This test was a template literal containing a single
 * backslash-b, which in a template literal is the BACKSPACE character and not a word boundary -
 * so every synonym comparison ran against U+0008 and matched nothing, ever. The entire vocabulary
 * was dead code and the search merely looked mediocre rather than broken. Nothing here needs a
 * regex, and a scan cannot be mis-escaped.
 */
export function hasWord(hay, w) {
  let i = hay.indexOf(w);
  while (i >= 0) {
    const before = i === 0 || !/[a-z0-9]/.test(hay[i - 1]);
    const j = i + w.length;
    const after = j >= hay.length || !/[a-z0-9]/.test(hay[j]);
    if (before && after) return true;
    i = hay.indexOf(w, i + 1);
  }
  return false;
}

/** Does `q` begin a word in `hay`? Scanned rather than built into a RegExp: the needle is typed
 *  by a person, so it can contain any character a regex cares about. */
export function wordStart(hay, q) {
  let i = hay.indexOf(q);
  while (i >= 0) {
    if (i === 0 || !/[a-z0-9]/.test(hay[i - 1])) return true;
    i = hay.indexOf(q, i + 1);
  }
  return false;
}

/** Is `t` a near-miss for any single WORD in `hay`? This is the typo tolerance.
 *
 * Checked word by word rather than against the whole haystack, because the letters of almost any
 * short query appear in order somewhere in a long string - "ancored" is a subsequence of most
 * paragraphs. Bounding the candidate by length keeps it to what a typo actually is.
 *
 * Two kinds of near-miss, because they need different tests. A dropped or added letter leaves the
 * rest in order, which a subsequence catches - and it has to run in whichever direction is
 * shorter, since "anchored" typed against the label "Anchor" is the query being the LONGER of the
 * two. A mistyped letter does not: "imbalanse" is not a subsequence of "imbalance", so equal
 * lengths are compared position by position and allowed one disagreement.
 *
 * It searches the whole haystack rather than only the label, because the word someone half
 * remembers is often the one in the path - vwap.anchor is labelled just "Anchor".
 */
export function fuzzyWord(hay, t) {
  for (const w of hay.split(/[^a-z0-9]+/)) {
    if (w.length < 3) continue;
    const d = w.length - t.length;
    if (d === 0) {
      let bad = 0;
      for (let i = 0; i < w.length; i++) if (w[i] !== t[i] && ++bad > 1) break;
      if (bad <= 1) return true;
    } else if (d > 0 && d <= 3) {
      if (subsequence(w, t)) return true;
    } else if (d < 0 && d >= -3) {
      if (subsequence(t, w)) return true;
    }
  }
  return false;
}

/** Do the letters of `q` appear in `hay` in order? */
function subsequence(hay, q) {
  let i = 0;
  for (const ch of hay) {
    if (ch === q[i]) i++;
    if (i === q.length) return true;
  }
  return false;
}

/**
 * WHAT A RESULT CAN BE FOUND BY, kept in separate piles rather than in one bag.
 *
 * Everything used to be joined into a single string - label, path, tab, page, acronym, synonyms -
 * and any hit anywhere scored the same. On a tree this shape that is not a detail: every one of
 * the five hundred fields under Auto-Markers contains the words "auto" and "markers" in its page
 * address, so searching for auto markers returned "dEQ" five times before it returned the switch
 * that turns the feature on. The word someone types is nearly always the NAME of the thing they
 * want; where it lives is a tiebreak, not a match.
 */
export function haystacks(it) {
  const label = norm(it.label);
  const path = norm(it.path || '');
  const words = [];
  for (const [abbr, phrase] of Object.entries(SYNONYMS)) {
    /* Both directions. A field labelled "Point of control" gains "poc"; one labelled only "poc"
       gains the phrase. Word-bounded on the abbreviation so "va" does not fire on "value". */
    if (hasWord(label, abbr) || hasWord(path, abbr)) words.push(phrase);
    if (label.includes(phrase)) words.push(abbr);
  }
  return {
    label,
    path,
    /* The page and the tab, which is where a result LIVES rather than what it is. */
    where: `${norm(it.tab || '')} ${norm(it.page || '')}`,
    acronym: acronym(it.label),
    synonyms: words.join(' '),
    /* A place carries the words a page is asked for by - see PLACE_WORDS. */
    keywords: norm(it.keywords || ''),
  };
}

/**
 * How well this row answers ONE typed word. 0 means it does not.
 *
 * The ladder is the confidence order: the name, then the name's own abbreviation, then the words
 * a trader uses for the same thing, then the path the chart calls it by - and only then where it
 * happens to live, at a fifth of the weight, so a page address can break a tie and can never win
 * one on its own.
 */
export function tokenScore(h, t) {
  if (h.label === t) return 1000;
  if (h.label.startsWith(t)) return 620;
  if (h.acronym.startsWith(t) && t.length > 1) return 520;
  if (wordStart(h.label, t)) return 430;
  /* A curated keyword, or a sentence describing the thing - weaker evidence than its own name,
     stronger than the address it lives at. Four hundred put a blurb that mentions "markers" level
     with the indicator actually CALLED Auto-markers. */
  if (hasWord(h.keywords, t)) return 300;
  if (h.label.includes(t)) return 260;
  if (wordStart(h.synonyms, t)) return 240;
  if (wordStart(h.path, t)) return 190;
  if (h.keywords.includes(t)) return 130;
  if (h.path.includes(t)) return 120;
  if (wordStart(h.where, t)) return 70;
  if (h.where.includes(t)) return 45;
  if (t.length >= 4 && (fuzzyWord(h.label, t) || fuzzyWord(h.path, t))) return 110;
  return 0;
}

/**
 * How well this row answers the whole query. Every token has to earn its place, so extra words
 * narrow rather than widen.
 */
export function score(it, h, tokens) {
  let total = 0;
  let onlyWhere = true;
  for (const t of tokens) {
    const best = tokenScore(h, t);
    if (!best) return 0;
    if (best > 70) onlyWhere = false;
    total += best;
  }
  /* A row that matched nothing but its own address is not an answer to anything - every field on
     the page would score identically, and forty of them would bury the one that is named after
     what was typed. This holds for a page as well: nine pages sharing one section name is nine
     ways of saying the section, and the section itself is already in the list under its own
     name. */
  if (onlyWhere) return 0;
  /* Places are ordered among themselves and printed above the controls - see searchResults - so
     a bonus here would only decide which PAGE comes first, which its own score already does.
     This used to be the thing that put a page above a field, and that job moved. */
  /* A shorter label containing the same words is the more direct answer: "POC color" should
     outrank "TPO POC border color full span" for the query "poc color". */
  return total - Math.min(90, h.label.length);
}

/** The query, split into the words every one of which a result has to answer. */
export function tokenise(q) {
  return norm(q).split(/\s+/).filter(Boolean);
}

/**
 * Does this thing answer the query at all, and how well?
 *
 * The shape a caller passes is the same one the settings index uses, so a list of indicators and a
 * tree of settings are ranked by one set of rules.
 *
 * @param {{label: string, path?: string, tab?: string, page?: string, keywords?: string}} it
 * @param {string[]} tokens  from tokenise()
 */
export function rankOne(it, tokens) {
  return score(it, haystacks(it), tokens);
}
