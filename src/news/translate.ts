/* Translating the ground lane at ingest.
 *
 * The OSINT desks the owner reads file in Arabic and Persian. Everything downstream - the tagger,
 * the junk rules, the impact scorer, the voice - reads English, so an untranslated row is a row
 * the feed carries but cannot think about. This translates the TITLE once, at admission, through
 * Google's public translate endpoint (no key, stable for modest volumes), and keeps the result
 * cached: steady state is a handful of new lines a minute across the whole lane.
 *
 * FAILURES KEEP THE ORIGINAL. A translation that does not come back must not take the row with
 * it - the tape still shows the source's own words, and the voice stands down on them anyway.
 */
import { createHash } from 'node:crypto';

const CACHE = new Map<string, string>();
const INFLIGHT = new Map<string, Promise<string>>();
const MAX_CACHE = 4000;

/* Four in flight at once: the lane's steady-state demand is one or two lines per poll, and the
   first full page of a fresh channel translates in parallel rather than in series. */
let active = 0;
const waiters: Array<() => void> = [];
const takeSlot = async (): Promise<void> => {
  if (active < 4) { active++; return; }
  await new Promise<void>((r) => waiters.push(r));
  active++;
};
const freeSlot = (): void => {
  active--;
  const next = waiters.shift();
  if (next) next();
};

const LETTER = /\p{L}/gu;
const LATIN = /\p{Script=Latin}/gu;

/** True when the title is mostly a non-Latin script. English passes through untouched, at zero
 *  cost - this gate is why the English wires never spend a request here. */
export const needsTranslation = (title: string): boolean => {
  const letters = title.match(LETTER) ?? [];
  if (letters.length < 8) return false;
  const latin = title.match(LATIN) ?? [];
  return latin.length / letters.length < 0.7;
};

/** The English title, or the original on any failure. Cached by content, so a channel page that
 *  re-serves the same lines poll after poll translates each exactly once. */
export async function toEnglish(title: string): Promise<string> {
  if (!needsTranslation(title)) return title;
  const key = createHash('sha1').update(title).digest('hex').slice(0, 20);
  const hit = CACHE.get(key);
  if (hit) return hit;
  const running = INFLIGHT.get(key);
  if (running) return running;
  const run = (async (): Promise<string> => {
    await takeSlot();
    try {
      const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q='
        + encodeURIComponent(title.slice(0, 900));
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json() as Array<Array<string | null> | null> | null;
      const out = (j?.[0] ?? []).map((part) => part?.[0] ?? '').join('').replace(/\s+/g, ' ').trim();
      if (!out || out === title) throw new Error('empty translation');
      if (CACHE.size >= MAX_CACHE) CACHE.clear();
      CACHE.set(key, out);
      return out;
    } finally {
      freeSlot();
      INFLIGHT.delete(key);
    }
  })();
  INFLIGHT.set(key, run);
  return run;
}

/** Batch shape the poller calls: every raw item comes back with an English title when it needed
 *  one and untouched when it did not or the endpoint said no. Runs before the junk chain, the
 *  tagger and the scorer, so a translated row is a first-class row. */
export async function translateRaws<T extends { title: string }>(raws: T[]): Promise<T[]> {
  return Promise.all(raws.map(async (r) => {
    if (!needsTranslation(r.title)) return r;
    try {
      return { ...r, title: await toEnglish(r.title) };
    } catch {
      return r;
    }
  }));
}
