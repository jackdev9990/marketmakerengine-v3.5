/* The clock behind the feed: who gets polled, how often, and what happens when a source says no.
 *
 * SPEED IS THE FEATURE. The owner's words: "when the news gets out, it starts fast, and we need
 * ours fast too." A headline reaches a reader here in poll interval / 2 on average, so the fast
 * wires are polled every 45 seconds and nothing that matters is slower than three minutes. That is
 * as fast as free endpoints can honestly be read; anything quicker is a way to get blocked, which
 * is not fast at all.
 *
 * CONDITIONAL GETS make that affordable. Every source is re-asked with its own ETag and
 * Last-Modified, so a feed that has not changed answers 304 with no body, and the poll costs one
 * round trip instead of a hundred kilobytes of XML. Half these publishers implement it.
 *
 * X IS A SINGLE FILE QUEUE, and this is measured, not defensive: twenty-four handles requested in
 * parallel returned 429 for the whole IP, and it stayed refused for minutes. So every X read goes
 * through one queue with a floor of six seconds between requests, and a 429 pauses ALL of them
 * rather than just the handle that hit it - because the limit is on the address, not the account.
 *
 * FAILURE IS BACKED OFF AND SHOWN. A source that errors doubles its own interval up to fifteen
 * minutes and keeps its last error string, which the settings panel prints beside its name. The
 * alternative - a dead source that silently contributes nothing - is the thing that makes people
 * distrust a feed, because it looks identical to a quiet news day.
 */
import { createHash } from 'node:crypto';
import { parseFeed, parseX, parseTelegram, trimPublisher, type RawItem } from './parse.js';
import { SOURCES, BY_ID, isJunk, publicSources } from './sources.js';
import { tagFor, admits } from './tag.js';
import { add, canonicalUrl, loadRecent, ringSize, setSourceFilter } from './store.js';
import { learnAvatar, warmMarks, mark } from './marks.js';
import { warmLogos } from './logos.js';
import { fetchKalshi, fetchPolymarket } from './odds.js';
import { fetchBinanceListings, fetchUpbitListings } from './exchange.js';
import { fetchBsky } from './bsky.js';
import type { NewsItem, Source, SourceHealth } from './types.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/* THE X LANE IS DELIBERATELY SLOW. Six seconds between requests was the first guess and it was
   wrong by an order of magnitude: the quota on that endpoint is small enough that a poller cycling
   eight handles lived in a permanent 429. Three accounts remain on it, thirty seconds apart, and a
   refusal parks the whole lane for a quarter of an hour - which is the honest cost of a source
   with no key. Everything that could move to Telegram did. */
const X_SPACING_MS = 120_000;
const X_PAUSE_ON_429_MS = 1_200_000;
const MAX_BACKOFF_MS = 900_000;
const RSS_CONCURRENCY = 4;
/* How far back a source's own page may reach before this stops believing it is news. Wider than
   any feed's page, narrower than a dead channel's archive. */
const MAX_AGE_MS = 3 * 86_400_000;

interface State {
  src: Source;
  etag: string | null;
  modified: string | null;
  nextAt: number;
  fails: number;
  ok: number | null;
  err: string | null;
  errAt: number | null;
  newest: number | null;
  count: number;
  lags: number[];
  running: boolean;
}

const state = new Map<string, State>();
for (const src of SOURCES) {
  state.set(src.id, {
    src, etag: null, modified: null, nextAt: 0, fails: 0, ok: null, err: null, errAt: null,
    newest: null, count: 0, lags: [], running: false,
  });
}

type Listener = (batch: NewsItem[]) => void;
const listeners = new Set<Listener>();

/** Every connected browser gets the same batch; nothing is per-listener. */
export function subscribeNews(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const fan = (batch: NewsItem[]) => {
  if (!batch.length) return;
  for (const fn of [...listeners]) {
    try { fn(batch); } catch { /* one broken response must not stop the others */ }
  }
};

/* ------------------------------------------------------------------ fetching */

let xNextAllowed = 0;
let xChain: Promise<unknown> = Promise.resolve();

/** Serialised, spaced X reads. Returns the response body or throws with a readable reason. */
function queueX(handle: string): Promise<string> {
  const run = async (): Promise<string> => {
    const wait = xNextAllowed - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    xNextAllowed = Date.now() + X_SPACING_MS;
    const res = await fetch(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${handle}`, {
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429) {
      xNextAllowed = Date.now() + X_PAUSE_ON_429_MS;
      throw new Error('rate limited by X');
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  };
  const next = xChain.then(run, run);
  /* The chain must survive a rejection or one failed handle stops every later one. */
  xChain = next.catch(() => undefined);
  return next;
}

async function fetchFeed(st: State): Promise<RawItem[] | null> {
  const headers: Record<string, string> = { 'user-agent': UA, accept: 'application/rss+xml, application/xml, text/xml, */*' };
  if (st.etag) headers['if-none-match'] = st.etag;
  if (st.modified) headers['if-modified-since'] = st.modified;
  const res = await fetch(st.src.url, { headers, signal: AbortSignal.timeout(20_000), redirect: 'follow' });
  if (res.status === 304) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  st.etag = res.headers.get('etag');
  st.modified = res.headers.get('last-modified');
  const xml = await res.text();
  const items = parseFeed(xml);
  if (!items.length) throw new Error('answered with no items');
  return items;
}

/* --------------------------------------------------------------- one source */

const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 16);

function toItem(src: Source, raw: RawItem, now: number): NewsItem {
  const title = src.kind === 'gnews' ? trimPublisher(raw.title, src.name) : raw.title;
  const seed = raw.guid || canonicalUrl(raw.url) || title;
  /* GOOGLE NEWS PUBLISHES NO SUMMARY, it publishes a block of markup listing the other outlets
     that carried the story - "Google News" among them. Feeding that to the tagger is how a story
     about Buttigieg in South Carolina came out tagged GOOGL. There is no body on these rows. */
  const body = src.kind === 'gnews' ? undefined : raw.body;
  const { assets, cats } = tagFor(src, title);
  return {
    id: `${src.id}:${hash(seed)}`,
    /* The publication time, never the fetch time. A row that says "2m ago" because we polled two
       minutes ago, for a story published at breakfast, is a lie a trader can act on. */
    ts: raw.ts,
    seen: now,
    src: src.id,
    title,
    ...(body && body !== title ? { body } : {}),
    url: raw.url,
    cats,
    assets,
    ...(['x', 'tg', 'odds', 'bsky'].includes(src.kind) ? { author: src.name } : {}),
  };
}

/* Telegram's public channel page. No key, no quota, and a timestamp on every message - so these
   are polled on the same cadence as the fast wires. The channel's own avatar comes down with the
   page and becomes the source's mark the first time it is seen. */
async function fetchTelegram(st: State): Promise<RawItem[]> {
  const res = await fetch(`https://t.me/s/${st.src.url}`, {
    headers: { 'user-agent': UA, accept: 'text/html' },
    signal: AbortSignal.timeout(20_000),
    redirect: 'manual',
  });
  /* A 302 here means the channel is not public - Telegram redirects to its landing page rather
     than answering 404, so following the redirect would return a page that parses to nothing and
     read as "quiet channel" instead of "wrong name". */
  if (res.status >= 300 && res.status < 400) throw new Error('channel is not public');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { posts, avatar } = parseTelegram(await res.text(), st.src.url);
  if (!posts.length) throw new Error('no messages on the channel page');
  if (avatar) void learnAvatar(st.src.id, avatar);
  return posts;
}

async function poll(st: State): Promise<void> {
  if (st.running) return;
  st.running = true;
  const now = Date.now();
  try {
    let raws: RawItem[] | null;
    if (st.src.kind === 'bsky') {
      /* The public read API - no key, no account - see bsky.ts. Two of the accounts X would only
         sell us publish here as well. */
      const got = await fetchBsky(st.src.url);
      if (got.avatar) void learnAvatar(st.src.id, got.avatar);
      raws = got.posts;
    } else if (st.src.kind === 'exchange') {
      /* The exchanges' own announcement boards - see exchange.ts. This is the part of a licensed
         aggregator's coverage that is better first-hand: the listing arrives when the exchange
         publishes it, not when a vendor relays it. */
      raws = st.src.url === 'binance' ? await fetchBinanceListings() : await fetchUpbitListings();
    } else if (st.src.kind === 'odds') {
      /* A prediction market publishes prices, not headlines. The sentence is written here, from
         a move the market actually made - see odds.ts for the editorial rule. */
      raws = st.src.url === 'kalshi' ? await fetchKalshi() : await fetchPolymarket();
    } else if (st.src.kind === 'tg') {
      raws = await fetchTelegram(st);
    } else if (st.src.kind === 'x') {
      const html = await queueX(st.src.url);
      const posts = parseX(html);
      if (!posts.length) throw new Error('no posts in the embed payload');
      const withAvatar = posts.find((p) => p.avatar);
      if (withAvatar?.avatar) void learnAvatar(st.src.id, withAvatar.avatar);
      raws = posts;
    } else {
      raws = await fetchFeed(st);
    }
    st.ok = Date.now();
    st.err = null;
    st.fails = 0;
    if (raws) {
      /* THE FIRST POLL OF A PROCESS IS NOT NEWS. A feed's twentieth item can be four days old, and
         seeding the stream with it would push a page of history into every open panel as though it
         had just happened. Anything older than the window is stored - so the scrollback has it -
         but never fanned out. */
      const items = raws
        .filter((r) => !isJunk(r.title))
        .map((r) => toItem(st.src, r, now))
        /* NOTHING OLDER THAN THE WINDOW IS EVEN STORED.
         *
         * A source's page is not always a page of news: The Kobeissi Letter's Telegram channel
         * stopped in May 2024 and still serves its last twenty posts, which walked straight into
         * the archive and then into the scrollback, where a reader paging back through this
         * morning hit a wall of headlines from 2023. A feed's history is what it RECORDED, and
         * three days is wider than any wire's own page. */
        .filter((i) => Number.isFinite(i.ts) && now - i.ts < MAX_AGE_MS && i.ts < now + 3600_000)
        /* A wide wire is kept to the market half of what it files - see `marketsOnly` in types.ts
           and tagFor() for why this cannot be tested against the stored categories. */
        .filter((i) => admits(st.src, tagFor(st.src, i.title)));
      const fresh = add(items);
      st.count += fresh.length;
      const newest = items.reduce((a, i) => Math.max(a, i.ts), 0);
      if (newest) st.newest = Math.max(st.newest ?? 0, newest);
      for (const f of fresh) {
        const lag = f.seen - f.ts;
        if (lag >= 0 && lag < 6 * 3600_000) st.lags.push(lag);
      }
      if (st.lags.length > 20) st.lags.splice(0, st.lags.length - 20);
      const live = fresh.filter((f) => now - f.ts < 6 * 3600_000);
      fan(live);
    }
  } catch (e) {
    st.fails++;
    st.err = e instanceof Error ? e.message : String(e);
    st.errAt = Date.now();
  } finally {
    st.running = false;
    const base = st.src.every * 1000;
    const backoff = st.fails ? Math.min(MAX_BACKOFF_MS, base * 2 ** st.fails) : base;
    /* Jitter, so twenty sources that started together do not stay in lockstep and hit the network
       in one spike every forty-five seconds. */
    st.nextAt = Date.now() + backoff * (0.85 + Math.random() * 0.3);
  }
}

/* ---------------------------------------------------------------- the clock */

let timer: NodeJS.Timeout | null = null;
let enabled = new Set<string>(SOURCES.filter((s) => !s.off).map((s) => s.id));

/** Which sources this install polls. The client's own on/off is a filter over what arrives; this
 *  is the server deciding what to spend requests on, and it is set once by the operator. */
export function setEnabled(ids: string[]): void {
  enabled = new Set(ids.filter((id) => BY_ID.has(id)));
}

function tick(): void {
  const now = Date.now();
  let inFlight = 0;
  for (const st of state.values()) if (st.running && st.src.kind !== 'x') inFlight++;
  for (const st of state.values()) {
    if (!enabled.has(st.src.id) || st.running || st.nextAt > now) continue;
    if (st.src.kind !== 'x') {
      if (inFlight >= RSS_CONCURRENCY) continue;
      inFlight++;
    }
    void poll(st);
  }
}

export function startNews(): void {
  if (timer) return;
  /* Before the ring is filled, so a source turned off is absent from the seed as well as from the
     stream - see setSourceFilter in store.ts. */
  setSourceFilter((src) => enabled.has(src));
  loadRecent();
  void warmMarks();
  /* The asset art, from the venues that list them - see logos.ts. One pass at boot, then never
     again: the files stay on disk. */
  void warmLogos();
  /* The first pass is spread over the first minute rather than fired at once: twenty-two feeds in
     the same second is a spike that some hosts answer with a refusal, and it is also the moment a
     restart is busiest with everything else this server starts. */
  let n = 0;
  for (const st of state.values()) {
    if (!enabled.has(st.src.id)) continue;
    st.nextAt = Date.now() + (n++) * 1200;
  }
  timer = setInterval(tick, 1000);
  timer.unref?.();
}

export function stopNews(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

/* WHETHER A MARK EXISTS, said out loud.
 *
 * The client used to request /api/news/mark/<id> for every source and fall back to a monogram on
 * the 404. That worked and left a column of failed requests in the console for the accounts whose
 * avatar has not been learned yet - which is noise in a log that other checks read as a symptom,
 * and one wasted round trip per source. The list says which marks are on disk; the client draws
 * initials for the rest and asks for nothing. */
export function newsSourceList() {
  return publicSources().map((s) => ({ ...s, mark: !!mark(s.id) }));
}

/** What the settings panel prints beside each source. */
export function newsHealth(): SourceHealth[] {
  return SOURCES.map((s) => {
    const st = state.get(s.id)!;
    const lags = [...st.lags].sort((a, b) => a - b);
    const mid = lags.length ? lags[Math.floor(lags.length / 2)]! : null;
    return {
      id: s.id,
      ok: st.ok,
      err: st.err,
      errAt: st.errAt,
      fails: st.fails,
      newest: st.newest,
      count: st.count,
      lagMs: mid,
      next: st.nextAt,
    };
  });
}

export function newsStatus() {
  const health = newsHealth();
  return {
    held: ringSize(),
    listeners: listeners.size,
    sources: SOURCES.length,
    polling: [...enabled],
    ok: health.filter((h) => h.ok && !h.err).length,
    failing: health.filter((h) => h.err).map((h) => h.id),
  };
}
