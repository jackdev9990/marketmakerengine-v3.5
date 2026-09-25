/* Headline in, instruments and categories out.
 *
 * Runs ONCE per story, on ingest, in the server. Not in the client, because four panels can each
 * be showing this feed and a tagger that ran per panel would run four times over the same three
 * hundred rows and could disagree with itself between them.
 *
 * THE MATCHING ORDER IS THE WHOLE DESIGN, and it is strongest-evidence-first:
 *
 *   1  $CASHTAG          the writer said the ticker on purpose.
 *   2  a bare TICKER     only from SAFE_TICKERS, and only where it stands alone in caps.
 *   3  a NAME            longest phrase first, so "Bank of America" is never found as "America"
 *                        and "Ethereum" is never found as "Ether".
 *   4  a TOPIC           "OPEC", "the Fed", "Red Sea": not a name, a subject, scored lower.
 *
 * Steps 1-3 score 1.0 and step 4 scores 0.6, and the client sorts pills by score, so what the
 * story actually named leads and what it merely implies follows.
 *
 * ONE COMBINED REGEX per pass rather than four hundred small ones. Alternation ordered by phrase
 * length gives longest-match-wins for free, which is the property the whole thing rests on: a
 * naive per-phrase loop finds "brent" inside "brent crude" and emits both.
 */
import { ASSETS, BY_SYM, SAFE_TICKERS, TOPICS, TOPIC_SCORE } from './assets.js';
import type { NewsAsset, NewsCategory } from './types.js';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ONE SPELLING, BOTH SIDES. Wires hyphenate what other wires do not - "bond-market intervention",
 * "rate-hike path", "first-half profit" - and curly quotes arrive from half of them. Normalising
 * the text and the dictionary the same way is what makes "bond market" find "bond-market", and it
 * is applied to the phrases too so the two can never drift. */
const norm = (s: string) => s
  .toLowerCase()
  .replace(/[‘’ʼ]/g, "'")
  .replace(/[“”]/g, '"')
  .replace(/[-‐-―/]/g, ' ')
  .replace(/\s+/g, ' ');

/* A phrase index built once at module load. Sorted longest first so the alternation prefers the
   longer name at the same start position. */
function index(entries: Array<{ phrase: string; syms: string[]; cats?: NewsCategory[] }>) {
  const byPhrase = new Map<string, { syms: string[]; cats?: NewsCategory[] }>();
  for (const e of entries) {
    const key = norm(e.phrase);
    const prev = byPhrase.get(key);
    if (prev) prev.syms = [...new Set([...prev.syms, ...e.syms])];
    else byPhrase.set(key, { syms: [...e.syms], ...(e.cats ? { cats: e.cats } : {}) });
  }
  const phrases = [...byPhrase.keys()].sort((a, b) => b.length - a.length);
  /* Word boundaries by hand rather than \b: the phrases carry dots, ampersands and apostrophes
     ("jd.com", "s&p 500", "mcdonald's") and \b does not mean what it looks like it means next to
     those. A boundary here is "not a letter, digit or dollar sign", which also stops $BABA from
     being counted twice by the cashtag pass and this one. */
  /* A trailing plural is the same word. "tariff" has to find "tariffs" and "refiner" has to find
     "refiners", or half the topic list matches nothing a wire actually writes - and it is a
     capture group rather than a second phrase so the lookup below still finds the entry. */
  const re = phrases.length
    ? new RegExp(`(?<![A-Za-z0-9$])(${phrases.map(esc).join('|')})(?:s|es)?(?![A-Za-z0-9])`, 'g')
    : /(?!)/g;
  return { re, byPhrase };
}

const NAMES = index(
  ASSETS.flatMap((a) => (a.names ?? []).map((n) => ({ phrase: n, syms: [a.sym], cats: a.cats }))),
);
const TOPIC = index(TOPICS);

/* Stories that are about the world rather than about an instrument. This is the category that
   exists because the owner asked for it in as many words: "crypto and S&P and stocks news ...
   and then overall, global geopolitics also". Nothing here tags an asset - it decides which
   filter chip a story answers to. */
const WORLD = /\b(war|ceasefire|missile|strike[sd]?|sanction|invasion|troops|nato|election|coup|protest|earthquake|hurricane|border|hostage|drone|nuclear|parliament|president|prime minister|kremlin|pentagon|un security council)\b/i;
const MACRO_WORDS = /\b(inflation|gdp|unemployment|recession|central bank|monetary policy|fiscal|deficit|treasury|bond yield|rate decision|tariff)\b/i;

export interface Tagged {
  assets: NewsAsset[];
  cats: NewsCategory[];
}

/**
 * THE HEADLINE, AND ONLY THE HEADLINE.
 *
 * The body used to be scanned too, at a lower weight, for cases like "Earnings Week Ahead" whose
 * summary lists the tickers. It was removed after it shipped: content farms publish a boilerplate
 * body - "The post X by Y appeared first on Z" - and one wire's boilerplate put a COIN pill under
 * ten consecutive stories about unrelated coins. A pill is a claim, a wrong pill is a claim the
 * product made, and the handful of extra true tags the body bought were not worth a systematic
 * false one. The body is still carried and still searched; it just no longer names instruments.
 *
 * @param title the headline as published
 * @param src   what the source contributes: `always` for a source with a beat (CoinDesk is
 *              crypto whatever else the story is about), `fallback` for a broad wire, which is
 *              used ONLY when the story itself said nothing. Bloomberg files Korean equities and
 *              Ukrainian politics down one pipe, and stamping both "stocks" is how a category
 *              filter stops meaning anything.
 */
export function tag(
  title: string,
  src: { always?: NewsCategory[]; fallback?: NewsCategory[] },
): Tagged {
  const hits = new Map<string, number>();
  const cats = new Set<NewsCategory>(src.always ?? []);

  const bump = (sym: string, score: number) => {
    if (!BY_SYM.has(sym)) return;
    const prev = hits.get(sym) ?? 0;
    if (score > prev) hits.set(sym, score);
    for (const c of BY_SYM.get(sym)!.cats) cats.add(c);
  };

  const t = title;
  const lower = norm(title);

  // 1. cashtags
  for (const m of t.matchAll(/\$([A-Za-z][A-Za-z0-9.-]{0,5})\b/g)) {
    const sym = (m[1] ?? '').toUpperCase();
    if (BY_SYM.has(sym)) bump(sym, 1);
  }

  // 2. bare tickers, safe ones only
  for (const m of t.matchAll(/(?<![A-Za-z0-9$])[A-Z][A-Z0-9-]{1,5}(?![A-Za-z0-9])/g)) {
    const sym = m[0];
    if (SAFE_TICKERS.has(sym)) bump(sym, 1);
  }

  // 3. names
  for (const m of lower.matchAll(NAMES.re)) {
    /* THE WIRE-LABEL EXCEPTION. Squawk wires label their flashes "<WORD>: rest" - and "INTEL:"
       is First Squawk & co's label for intelligence flashes, none of which are about Intel
       Corporation. Measured on 2026-09-24: a whole day of "INTEL: ECB launches...", "INTEL:
       Iran places armed forces on alert..." every one wearing a wrong INTC pill. A match
       followed immediately by a colon IS the label form, so the ambiguous name stands down;
       real Intel news still tags through "Intel" bare, "Intel Corp" and $INTC/INTC. */
    if ((m[1] ?? '') === 'intel' && lower[m.index! + m[0].length] === ':') continue;
    const e = NAMES.byPhrase.get(m[1] ?? '');
    if (!e) continue;
    for (const s of e.syms) bump(s, 1);
  }

  // 4. topics
  for (const m of lower.matchAll(TOPIC.re)) {
    const e = TOPIC.byPhrase.get(m[1] ?? '');
    if (!e) continue;
    for (const s of e.syms) bump(s, TOPIC_SCORE);
    for (const c of e.cats ?? []) cats.add(c);
  }

  /* THE WORD IS THE COMPANY EXCEPT WHEN IT IS THE FRUIT. A dozen of these names are ordinary
     English with a second life - Amazon is a rainforest, Apple grows in orchards, gold comes in
     medals - and a pill on one of those stories is the kind of wrong that makes a reader stop
     trusting every other pill. Each veto is a PHRASE, not a word, so it only fires on the sense
     that is not the instrument. */
  for (const sym of [...hits.keys()]) {
    const vetoes = BY_SYM.get(sym)?.veto ?? [];
    if (vetoes.some((v) => lower.includes(norm(v)))) hits.delete(sym);
  }

  if (WORLD.test(title)) cats.add('world');
  if (MACRO_WORDS.test(title)) cats.add('macro');

  const assets: NewsAsset[] = [...hits.entries()]
    .map(([sym, score]) => {
      const def = BY_SYM.get(sym)!;
      return { sym, kind: def.kind, venue: def.venue, market: def.market, score };
    })
    /* Score first, then the kind, then the symbol, so a row's pills are stable between renders
       and between panels. Sorting by insertion order would reorder the same story's pills
       depending on which clause of the headline the tagger reached first. */
    .sort((a, b) => b.score - a.score || a.kind.localeCompare(b.kind) || a.sym.localeCompare(b.sym))
    /* Six is the point past which pills wrap to a third line on a half-width panel. A story that
       tags more than six instruments is a market wrap, and the six strongest are the answer. */
    .slice(0, 6);

  /* A story always belongs somewhere. Nothing in the headline said what this one is about, so the
     source's own beat answers: a Bloomberg story that named no instrument is still business news,
     and a story with no source fallback at all is world news rather than a story no filter can
     reach. */
  if (!cats.size) for (const c of src.fallback ?? ['world']) cats.add(c);

  return { assets, cats: [...cats] };
}

/* The comparison key for "is this the same story". Punctuation, case, the source's own suffix
 * (" - Reuters"), and the leading "BREAKING:" that squawk accounts prepend all differ between
 * feeds carrying the same wire copy. Two of the reference tool's own rows in the owner's
 * screenshot are the same CNBC headline seven minutes apart, which is what this prevents. */
export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/^(breaking|update|just in|alert|exclusive|watch)\s*[:\-]\s*/i, '')
    .replace(/\s+[-|]\s+[a-z0-9 .'&]{2,24}$/i, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}


/* ONE PLACE THAT DECIDES WHAT A SOURCE'S STORY IS ABOUT.
 *
 * The poller and the archive both need this and they were doing it separately, which produced a
 * hole big enough to see on screen: a wide wire is admitted only when the story reached a market,
 * but "reached a market" was being tested against the categories AFTER the source's fallback had
 * been applied - and the fallback is what a story gets when the tagger found nothing. So every
 * Fortune story counted as "stocks" and the filter admitted the lot, including a hundred thousand
 * years of forest recovery.
 *
 * `derived` is the honest answer: what the HEADLINE gave, before any fallback. `cats` is what the
 * row is filed under, fallback included, because a story still has to be reachable by a chip.
 */
export function tagFor(
  src: { beat?: boolean; cats: NewsCategory[]; marketsOnly?: boolean },
  title: string,
): Tagged & { derived: boolean } {
  const raw = tag(title, src.beat ? { always: src.cats } : { fallback: [] });
  /* WORLD COUNTS, and leaving it out was why a trader's feed had almost no geopolitics in it.
   *
   * `marketsOnly` keeps a wide wire to the half of its output this feed is for, and it decided
   * that by asking whether the headline named an instrument or landed in crypto, stocks or macro.
   * A war does none of those. Measured across the world desks on 2026-08-25: of 151 stories the
   * filter dropped, 141 were what it exists to stop - the WNBA draft, a wildfire, an obituary,
   * Haaland's haircut, an IndyCar result - and 10 were the geopolitics a desk actually wants:
   * France and the UK pledging military support to Ukraine, an autonomous Russian drone killing
   * three, Uganda and Burundi discussing Gaza deployments, the Canada trade war. Those ten were
   * indistinguishable from the sport, to this rule, because `world` was not on the list.
   *
   * It is a MATCHED world topic, never a fallback one - `tag` is called above with no fallback for
   * exactly these sources, so `world` here means the tagger recognised something in the headline
   * rather than the source's own category being stamped on everything it files. The gate holds
   * that invariant: no source may be both `beat` and `marketsOnly`, because a beat source injects
   * its categories and would turn this test into "yes". */
  const derived = raw.assets.length > 0
    || raw.cats.some((c) => c === 'crypto' || c === 'stocks' || c === 'macro' || c === 'world');
  const cats = raw.cats.length ? raw.cats : (src.cats.length ? [...src.cats] : ['world' as NewsCategory]);
  return { assets: raw.assets, cats, derived };
}

/** Whether this source's story is one the feed carries at all. See `marketsOnly` in types.ts. */
export const admits = (
  src: { marketsOnly?: boolean },
  tagged: { derived: boolean },
): boolean => !src.marketsOnly || tagged.derived;
