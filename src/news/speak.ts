/* What the squawk SAYS, as opposed to what the wire printed.
 *
 * A headline is written for the eye: abbreviations, percent signs, $TICKER tags, all-caps wire
 * style. A voice has to breathe those. espeak-ng (Piper's phonemizer) reads "CPI" as a word that
 * rhymes with "pipe", reads "$1.2B" as "dollar sign one point two b", and reads a headline typed
 * in squawk ALL-CAPS as a shout. So the text is rewritten once, here, before it ever reaches the
 * synthesizer - and the rewrite is where the cadence the owner asked for actually lives.
 *
 * EVERYTHING HERE IS PURE. No fetch, no clock, no state: headline string in, speakable string
 * out. That is what makes it gate-able - tools/verify-speak.mjs can hold the table to the exact
 * sentences the owner expects to hear, the way verify-tapeparse holds the tape parser.
 */

/** Abbreviations espeak would read wrong, with the spoken form that matches a squawk desk. */
const ABBREV: Array<[RegExp, string]> = [
  [/\bCPI\b/g, 'C P I'],
  [/\bPPI\b/g, 'P P I'],
  [/\bGDP\b/g, 'G D P'],
  [/\bFOMC\b/g, 'F O M C'],
  [/\bECB\b/g, 'E C B'],
  [/\bBOJ\b/g, 'B O J'],
  [/\bBOE\b/gi, 'Bank of England'],
  [/\bNFP\b/gi, 'non-farm payrolls'],
  [/\bISM\b/g, 'I S M'],
  [/\bPMI\b/g, 'P M I'],
  [/\bETFs\b/g, 'E T Fs'],
  [/\bETF\b/g, 'E T F'],
  [/\bIPO\b/g, 'I P O'],
  [/\bSEC\b/g, 'S E C'],
  [/\bCFTC\b/g, 'C F T C'],
  [/\bCEO\b/g, 'C E O'],
  [/\bCFO\b/g, 'C F O'],
  [/\bAPI\b/g, 'A P I'],
  [/\bUS\b/g, 'U S'],
  [/\bUK\b/g, 'U K'],
  [/\bYoY\b/g, 'year over year'],
  [/\bQoQ\b/g, 'quarter over quarter'],
  [/\bMoM\b/g, 'month over month'],
  [/\by\/y\b/gi, 'year over year'],
  [/\bq\/q\b/gi, 'quarter over quarter'],
  [/\bm\/m\b/gi, 'month over month'],
  [/\bw\/w\b/gi, 'week over week'],
  [/\bbps\b/gi, 'basis points'],
  [/\bbp\b/gi, 'basis points'],
  [/\bvs\.?\b/gi, 'versus'],
  [/\bexp\.?\b/gi, 'expected'],
  [/\bprev\.?\b/gi, 'previous'],
  [/\best\.?\b/gi, 'estimate'],
];

/* NAMES AND SHORTHAND THE PHONEMIZER GETS WRONG. espeak reads "Xi" as "Zai" and "EDT" as a
 * syllable, and no voice model fixes that - the fix belongs HERE, before the audio exists.
 * Kept short and evidence-based: a name goes in when a headline mispronounces it on the real
 * wire, not speculatively. */
const NAMES: Array<[RegExp, string]> = [
  [/\bXi Jinping\b/gi, 'Shee Jin Ping'],
  [/\bXi\b/g, 'Shee'],
  [/\bJinping\b/gi, 'Jin Ping'],
  [/\bCrew-(\d+)\b/gi, 'Crew $1'],
  [/\bEDT\b/g, 'E D T'],
  [/\bEST\b/g, 'E S T'],
  [/\bCST\b/g, 'C S T'],
  [/\bPDT\b/g, 'P D T'],
  [/\bPST\b/g, 'P S T'],
  [/\bUTC\b/g, 'U T C'],
  [/\bBBL\b/gi, 'barrels'],
  [/\b(\d+(?:[.,]\d+)?)\s?BP\b/gi, '$1 basis points'],
];

/* Short all-caps tokens the engine mangles when read as words - these get spelled out letter
 * by letter (espeak reads spaced single letters perfectly). News-agency and network names
 * dominate this list; everything else short-and-caps falls through to deShout and is read as
 * the word it is ("ACT" -> "act", not "A C T"). */
const SPELL_OUT = new Set(['AFP', 'AP', 'CT', 'PT', 'WSJ', 'BBC', 'CNN', 'CNBC', 'FDA', 'MRI', 'FT',
  'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD', 'CNH', 'CNY', 'XAU', 'XAG']);

/** 1e3/1e6/1e9/1e12 suffixes, spoken. */
const MULT: Record<string, string> = {
  k: 'thousand', K: 'thousand',
  m: 'million', M: 'million',
  b: 'billion', B: 'billion',
  t: 'trillion', T: 'trillion',
};

/** "$1.2B" -> "1.2 billion dollars"; "$4,600" -> "4,600 dollars". Runs BEFORE the $TICKER strip,
 *  because a ticker tag is a dollar sign followed by letters and money is a dollar sign followed
 *  by a digit - the two never collide. */
function money(text: string): string {
  return text.replace(/\$([0-9][\d,]*(?:\.\d+)?)\s?([kKmMbBtT])?\b/g, (_m, num: string, suffix?: string) => {
    const mult = suffix ? ` ${MULT[suffix] ?? ''}` : '';
    return `${num}${mult} dollars`;
  });
}

/** Squawk wires SHOUT. espeak reads a five-letter all-caps word as a shouted word at best and as
 *  spaced letters at worst, so any long run of capitals that survived the table above is
 *  title-cased - "IRAN" reads as "Iran", which is what a desk anchor says. Deliberately written
 *  so the S P E L L E D abbreviations (single letters, already spaced) are untouched. */
function deShout(text: string): string {
  return text.replace(/\b[A-Z]{4,}\b/g, (w) => w[0] + w.slice(1).toLowerCase());
}

/** A headline written for the eye, rewritten for the ear. */
export function speakable(title: string): string {
  let t = title;
  t = t.replace(/https?:\/\/\S+/g, ' ');
  /* Asset tags: "$BTC jumps" -> "jumps". Letters only, so money above already ran. */
  t = t.replace(/\$[A-Z]{2,12}\b/g, ' ');
  t = money(t);
  for (const [re, spoken] of ABBREV) t = t.replace(re, spoken);
  for (const [re, spoken] of NAMES) t = t.replace(re, spoken);
  t = t.replace(/(\d(?:[\d,\.]*)?)\s?%/g, '$1 percent');
  t = t.replace(/&/g, ' and ');
  t = t.replace(/\s\+\s/g, ' plus ');
  t = t.replace(/[—–]/g, ', ');
  t = t.replace(/!{2,}/g, '.');
  /* before de-shouting: acronyms that must be LETTERED get spaced here, so the de-shout pass
     (which only touches multi-letter words) leaves them alone. */
  t = t.replace(/\b([A-Z]{2,4})\b/g, (w) => (SPELL_OUT.has(w) ? w.split('').join(' ') : w));
  t = deShout(t);
  /* Strip anything that is not text the voice should attempt: emoji, control marks, stray symbols
     that survive the tables above. Same guard as the row builder - this string came off the
     public internet and one day it will contain something no phonemizer should meet. */
  t = t.replace(/[^\p{L}\p{N}\s\.,%\$'’\-:;\(\)]/gu, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  /* Clamp at a word boundary: a voice cut off mid-word reads as a fault, a clipped sentence
     reads as a desk moving on. */
  if (t.length > 280) {
    t = t.slice(0, 280);
    const cut = t.lastIndexOf(' ');
    if (cut > 140) t = t.slice(0, cut);
  }
  if (!t) return '';
  return t.endsWith('.') || t.endsWith('?') ? t : `${t}.`;
}
