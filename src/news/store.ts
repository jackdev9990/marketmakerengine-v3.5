/* What has already been said, and what has not.
 *
 * A news feed's hardest problem is not fetching, it is REPEATS. Fifteen wires carry the same
 * Reuters copy; Google News republishes a headline when the publisher edits a comma; a squawk
 * account posts the same line twice in four minutes; and every poll re-reads items it has already
 * seen, because that is what polling is. The reference tool has this bug visibly - the owner's own
 * screenshot has one CNBC headline printed twice, seven minutes apart, in a column eight rows
 * long - so getting it right is a difference a reader can see on the first screen.
 *
 * THREE KEYS, in order of how much they can be trusted:
 *
 *   id        source id + the source's own guid. Exact, and enough on its own for a re-poll.
 *   url       the article, canonicalised: tracking parameters off, trailing slash off. This is
 *             what catches the same story from a feed that changed its guid scheme.
 *   title     titleKey() from tag.ts, within a window. This is what catches the same wire copy
 *             arriving through two publishers, and the squawk that posts twice.
 *
 * The title key is windowed rather than permanent because headlines legitimately recur: "Bitcoin
 * tops $100,000" is one story in January and a different story in November. Six hours is longer
 * than any news cycle this feed is for and short enough that a genuine recurrence is not eaten.
 *
 * THE RING IS WHAT THE STREAM SEEDS FROM, and the day files are what the scrollback reads. Both
 * exist because they answer different questions: a tab that opens wants the last hour instantly,
 * and a reader scrolling back wants yesterday at a request per page.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tagFor, admits, titleKey } from './tag.js';
import { stripLeadingFlags, stripTrailingLink } from './parse.js';
import { BY_ID, isJunk, rankOf, areTwinWires } from './sources.js';
import { sameStory } from './similar.js';
import type { NewsCategory, NewsItem } from './types.js';

const ROOT = join('data', 'news');
/* Deep enough that a panel opening after an idle night has a full screen before its first poll
   returns, bounded so a process up for a month does not hold a month of headlines in memory. */
const RING = 4000;
const DUP_WINDOW_MS = 6 * 3600_000;

const ring: NewsItem[] = [];
const byId = new Set<string>();
const byUrl = new Map<string, number>();
const byTitle = new Map<string, number>();

/** Strip what makes two links to the same article look different. */
export function canonicalUrl(raw: string): string {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|ref|ref_src|ref_url|cmpid|smid|partner|guccounter|__source|taid|yptr)/i.test(k)) {
        u.searchParams.delete(k);
      }
    }
    u.hash = '';
    let s = u.toString();
    if (s.endsWith('/')) s = s.slice(0, -1);
    return s;
  } catch { return raw.trim(); }
}

function prune(map: Map<string, number>, now: number) {
  if (map.size < 20_000) return;
  for (const [k, at] of map) if (now - at > DUP_WINDOW_MS) map.delete(k);
}

/** True when this story is one the feed has already carried. */
export function isDuplicate(item: NewsItem): boolean {
  if (byId.has(item.id)) return true;
  const url = canonicalUrl(item.url);
  if (url && byUrl.has(url)) return true;
  const key = titleKey(item.title);
  const at = key.length > 12 ? byTitle.get(key) : undefined;
  return at != null && Math.abs(item.ts - at) < DUP_WINDOW_MS;
}

function remember(item: NewsItem) {
  byId.add(item.id);
  const url = canonicalUrl(item.url);
  if (url) byUrl.set(url, item.ts);
  const key = titleKey(item.title);
  if (key.length > 12) byTitle.set(key, item.ts);
  prune(byUrl, item.ts);
  prune(byTitle, item.ts);
}

/* One file per UTC day, appended as it happens. NDJSON rather than a database for the same reason
   the liquidation recorder uses it: the file is readable with `tail`, a truncated write loses one
   line rather than an index, and nothing has to be running to read it. */
function persist(item: NewsItem) {
  try {
    if (!existsSync(ROOT)) mkdirSync(ROOT, { recursive: true });
    appendFileSync(join(ROOT, `${new Date(item.ts).toISOString().slice(0, 10)}.ndjson`), `${JSON.stringify(item)}\n`);
  } catch { /* a feed that cannot write its archive still serves its stream */ }
}

/**
 * Add what a poll returned. Returns only what was new, newest first, which is exactly what the
 * stream fans out - so a poll that found nothing costs every connected browser nothing.
 */
/* HOW LONG TWO ACCOUNTS HAVE TO SAY THE SAME THING for it to be the same thing. The squawk lane
   files within seconds of itself; a quarter of an hour is wide enough for a slow account and far
   too narrow for a story that genuinely recurs later in the day. */
/* HOW LATE A SECOND SOURCE MAY STILL BE SAYING THE SAME THING.
 *
 * Fifteen minutes was the window for two wires carrying one event at almost the same moment. The
 * owner then saw "Trump threatens new 50% tariffs on Canadian cars" arrive from a second source
 * HOURS after he had read it, and asked whether that is worth having - a fair question, since it
 * is a different publisher and might be a genuine re-report rather than a straggler. It is not: he
 * had already read it, and a row he has already read is the definition of what this feed is meant
 * to keep out.
 *
 * Six hours, and the width is safe because of what the test underneath it refuses to merge.
 * `sameStory` vetoes any pair whose FIGURES differ, whose sense is negated, or whose named actors
 * run in opposite directions before it ever looks at word overlap - so a genuine follow-up, which
 * almost always carries a new number or a new actor, stays its own row. What collapses is the same
 * sentence arriving late.
 *
 * Cheap at this volume: the feed files roughly sixteen stories an hour, so a six-hour window is
 * about a hundred comparisons per insert, and the walk stops at the edge of the window rather than
 * reading the ring. */
const NEAR_WINDOW_MS = 6 * 60 * 60_000;

/**
 * The same event, already here, from another source.
 *
 * The ring is newest first, so this walks from the front and stops at the edge of the window rather
 * than reading four thousand rows to answer a question about the last fifteen minutes.
 */
function nearDuplicate(it: NewsItem): NewsItem | null {
  const syms = it.assets.map((a) => a.sym);
  for (const other of ring) {
    if (it.ts - other.ts > NEAR_WINDOW_MS) break;
    if (other.ts - it.ts > NEAR_WINDOW_MS) continue;
    /* The exact key catches verbatim repeats, but a source reposting its own line with one word
       different ("UPDATE", a tightened sentence) evaded it - the repeats the owner kept seeing.
       sameStory's vetoes (figures, negation, actors, instruments) keep a genuine follow-up that
       carries new information its own row. */
    if (sameStory(it.title, other.title, syms, other.assets.map((a) => a.sym), areTwinWires(it.src, other.src))) return other;
  }
  return null;
}

export function add(items: NewsItem[]): NewsItem[] {
  const fresh: NewsItem[] = [];
  for (const it of items) {
    if (isDuplicate(it)) continue;

    /* THE SAME EVENT IN SOMEBODY ELSE'S WORDS. Two rows two minutes apart saying Iran is collapsing
       is the noise he pointed at, and no normalisation of the strings turns one into the other -
       see similar.ts. Once they are recognised as one story, the better source keeps the row:
       whoever arrived first is the wrong answer, because that hands it to whoever is polled most
       often rather than to whoever writes it best. */
    const twin = nearDuplicate(it);
    if (twin) {
      if (rankOf(it.src) >= rankOf(twin.src)) {
        /* The row already on screen is the one to keep. This is still REMEMBERED and PERSISTED, so
           the archive records that the second source said it too and a re-poll does not reconsider
           it - it simply never becomes a row. */
        remember(it);
        persist(it);
        continue;
      }
      /* The better source arrived second. The row on screen goes, and this one carries its id so
         every open browser can drop it rather than showing both. */
      const at = ring.indexOf(twin);
      if (at >= 0) ring.splice(at, 1);
      it.replaces = twin.id;
    }

    remember(it);
    fresh.push(it);
    persist(it);
  }
  if (!fresh.length) return fresh;
  ring.push(...fresh);
  ring.sort((a, b) => b.ts - a.ts);
  if (ring.length > RING) ring.length = RING;
  return fresh.sort((a, b) => b.ts - a.ts);
}

export interface Query {
  /** Only these sources. Empty means every source. */
  srcs?: Set<string>;
  cats?: Set<NewsCategory>;
  /** Only stories that tagged at least one instrument. */
  tradeable?: boolean;
  /** Only stories tagging one of these symbols. */
  syms?: Set<string>;
  /** Free text, matched against the headline and the body. */
  q?: string;
  before?: number;
  limit?: number;
}

/* WHICH SOURCES THIS INSTALL IS ACTUALLY READING.
 *
 * Turning a source off stops the poller; it does not erase what that source already filed, and the
 * scrollback went on serving it - so after trimming the default set to a clean twenty, the feed
 * still opened on rows from the five that had just been turned off. A source that is off is off in
 * the archive too. Installed by the poller rather than read from it, because the poller imports
 * this module and a cycle between them is how a module graph stops loading. */
let polled: (src: string) => boolean = () => true;
export const setSourceFilter = (fn: (src: string) => boolean): void => { polled = fn; };

function matches(it: NewsItem, q: Query): boolean {
  if (!polled(it.src)) return false;
  /* THE JUNK RULES APPLY TO THE PAST TOO. They are matched on read, not only on ingest, for the
     same reason the tagger is: a rule added tomorrow because a wire started filing eleven "price
     prediction" rows an hour should clean what is already on disk, not only what arrives next.
     The archive keeps them; the feed stops serving them. */
  if (isJunk(it.title)) return false;
  /* AND THE SAME FOR THE WIDE WIRES, for the same reason: the marketsOnly flag went on after AP
     had already filed a weekend of box office and wildfires, and a rule that only governs what
     arrives next leaves the reader looking at the old half. */
  const src = BY_ID.get(it.src);
  if (src && !admits(src, tagFor(src, it.title))) return false;
  if (q.srcs && q.srcs.size && !q.srcs.has(it.src)) return false;
  if (q.cats && q.cats.size && !it.cats.some((c) => q.cats!.has(c))) return false;
  if (q.tradeable && !it.assets.length) return false;
  if (q.syms && q.syms.size && !it.assets.some((a) => q.syms!.has(a.sym))) return false;
  if (q.q) {
    const hay = `${it.title} ${it.body ?? ''}`.toLowerCase();
    /* Every word, not the phrase: "fed rate" should find "the Fed left rates", which a substring
       match does not. Anything a reader types with a leading minus is a veto, which is the same
       grammar the keyword triggers use so there is one search language in the view. */
    for (const wRaw of q.q.toLowerCase().split(/\s+/).filter(Boolean)) {
      const veto = wRaw.startsWith('-');
      const w = veto ? wRaw.slice(1) : wRaw;
      if (!w) continue;
      if (hay.includes(w) === veto) return false;
    }
  }
  return true;
}

/** The newest rows a browser should open on. */
export function recent(q: Query = {}): NewsItem[] {
  const limit = Math.max(1, Math.min(500, q.limit ?? 120));
  const before = q.before ?? Infinity;
  const out: NewsItem[] = [];
  for (const it of ring) {
    if (it.ts >= before) continue;
    if (!matches(it, q)) continue;
    out.push(it);
    if (out.length >= limit) break;
  }
  return out;
}

/** How far back memory goes, so the view knows when to start reading files instead. */
export function oldestInRing(): number | null {
  const last = ring[ring.length - 1];
  return last ? last.ts : null;
}

/**
 * WHICH DAYS THE ARCHIVE ACTUALLY HOLDS, as YYYY-MM-DD.
 *
 * For the feed's calendar, so it can show what is there rather than offering every day back to
 * 1970 and answering most of them with an empty list. These are UTC days, because that is how the
 * files are named; the calendar treats them as a hint with a day of tolerance either side rather
 * than a hard rule, since a reader's own day straddles two of them everywhere but Greenwich.
 */
export const archiveDays = (): string[] => dayNames()
  .map((f) => f.slice(0, -'.ndjson'.length))
  .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  .sort();

const dayNames = (): string[] => {
  try { return readdirSync(ROOT).filter((f) => f.endsWith('.ndjson')).sort().reverse(); }
  catch { return []; }
};

/**
 * The scrollback. Reads the ring first, then walks day files backwards until the page is full or
 * the archive runs out. Paged on `before`, so scrolling back costs one request per screen rather
 * than shipping a week to a reader who wanted an hour.
 */
export function history(q: Query = {}): { items: NewsItem[]; exhausted: boolean } {
  const limit = Math.max(1, Math.min(300, q.limit ?? 100));
  const out = recent({ ...q, limit });
  if (out.length >= limit) return { items: out, exhausted: false };

  const before = out.length ? out[out.length - 1]!.ts : (q.before ?? Infinity);
  const seen = new Set(out.map((i) => i.id));
  let exhausted = true;
  for (const file of dayNames()) {
    /* A day file whose whole day is newer than the cursor cannot contribute; one whose day is
       older still can, so only the obvious skip is taken. */
    const day = file.slice(0, 10);
    if (Number.isFinite(before) && Date.parse(`${day}T00:00:00Z`) > before) continue;
    let lines: string[];
    try { lines = readFileSync(join(ROOT, file), 'utf8').split('\n'); } catch { continue; }
    const day_: NewsItem[] = [];
    for (const line of lines) {
      if (!line) continue;
      let it: NewsItem;
      try { it = retag(JSON.parse(line) as NewsItem); } catch { continue; }
      if (it.ts >= before || seen.has(it.id)) continue;
      if (!matches(it, q)) continue;
      /* AND THE SCROLLBACK COLLAPSES THE SAME WAY THE STREAM DOES. The archive keeps every copy -
         it is a record of what was published - so without this a reader scrolling back meets both
         halves of a pair the live feed showed them once. Bounded to the page being built, which is
         where a pair minutes apart will both be. */
      const twin = day_.find((o) => o.src !== it.src && Math.abs(o.ts - it.ts) < 15 * 60_000
        && sameStory(o.title, it.title, o.assets.map((a) => a.sym), it.assets.map((a) => a.sym), areTwinWires(o.src, it.src)));
      if (twin) {
        if (rankOf(it.src) >= rankOf(twin.src)) continue;
        day_.splice(day_.indexOf(twin), 1);
      }
      /* CLAIMED HERE, not after the sort, because THE SAME LINE CAN BE IN ONE FILE TWICE.
       *
       * The archive is append-only and its writer is whichever process is running: a second server
       * on another port - a dev instance, a leftover nobody killed - polls the same wires and
       * appends the same stories, id and all. Measured on this machine 2026-08-23: 157 of 575 rows
       * in a day file were written twice, the pair a median of forty seconds apart.
       *
       * A LOCK IS THE FIX FOR THE FILE (and startNews now waits for the port, so a process that
       * loses the race never writes). This is the fix for the READER, and it is needed either way:
       * the duplicated lines already on disk cannot be un-written, and a scrollback that prints the
       * same CNBC headline twice is the exact thing that makes a reader stop trusting a feed - the
       * bug the reference tool has visibly. Claiming the id as it is accepted rather than as it is
       * emitted costs nothing and makes a repeat inside one file impossible. */
      seen.add(it.id);
      day_.push(it);
    }
    day_.sort((a, b) => b.ts - a.ts);
    for (const it of day_) {
      out.push(it);
      if (out.length >= limit) return { items: out, exhausted: false };
    }
    exhausted = false;
  }
  return { items: out, exhausted };
}

/* RE-TAGGED ON THE WAY BACK IN.
 *
 * The dictionary grows: a name is added, a topic is corrected, a veto stops "Amazon rainforest"
 * being a story about AMZN. Everything already written to disk carries the tags it had when it
 * arrived, so without this the feed's oldest rows are permanently worse than its newest ones - and
 * the day someone adds Citigroup, the Citigroup story from an hour ago still shows one pill.
 *
 * Cheap enough to do on every read: a headline is a short string and the matcher is two regexes.
 * The stored copy is left alone, because the archive is a record of what was published, not of
 * what this build believed about it. */
function retag(it: NewsItem): NewsItem {
  const src = BY_ID.get(it.src);
  if (!src) return it;
  /* AND THE TITLE IS CLEANED ON THE WAY BACK IN, for the reason the junk rules are matched on read
     rather than only on ingest: a rule added today because Windows draws no flag glyph should fix
     the rows already written, not only the ones still to come. The stored copy is left alone,
     because the archive is a record of what was published. */
  const title = stripTrailingLink(stripLeadingFlags(it.title));
  const { assets, cats } = tagFor(src, title);
  return { ...it, title, assets, cats };
}

/** Rebuild the dedupe keys and the ring from today's and yesterday's files after a restart. */
export function loadRecent(): void {
  const files = dayNames().slice(0, 2).reverse();
  const items: NewsItem[] = [];
  for (const f of files) {
    let lines: string[];
    try { lines = readFileSync(join(ROOT, f), 'utf8').split('\n'); } catch { continue; }
    for (const line of lines) {
      if (!line) continue;
      try { items.push(retag(JSON.parse(line) as NewsItem)); } catch { /* a half-written last line */ }
    }
  }
  items.sort((a, b) => a.ts - b.ts);
  for (const it of items.slice(-RING)) {
    if (isDuplicate(it)) continue;
    remember(it);
    /* The ring is what a browser opening a panel is seeded from, so it collapses like the stream
       and the scrollback do - otherwise a restart brings back every pair the feed had already
       resolved. Oldest first here, so the twin is the one already in the ring. */
    const twin = ring.find((o) => o.src !== it.src && Math.abs(o.ts - it.ts) < 15 * 60_000
      && sameStory(o.title, it.title, o.assets.map((a) => a.sym), it.assets.map((a) => a.sym), areTwinWires(o.src, it.src)));
    if (twin) {
      if (rankOf(it.src) >= rankOf(twin.src)) continue;
      ring.splice(ring.indexOf(twin), 1);
    }
    ring.push(it);
  }
  ring.sort((a, b) => b.ts - a.ts);
}

/** Everything held in memory, for the counters in the status line. */
export const ringSize = () => ring.length;
