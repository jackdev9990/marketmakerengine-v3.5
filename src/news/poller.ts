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
 * through one queue, and a refusal pauses ALL of them rather than just the handle that hit it,
 * because the limit belongs to the address when the read is anonymous and to the account when it is
 * signed in - one shared quota either way. What CHANGES with a session is the spacing: seconds
 * rather than minutes, because a logged-in client is allowed hundreds of timeline reads per window.
 * See src/news/x.ts, which owns that number and the session behind it.
 *
 * FAILURE IS BACKED OFF AND SHOWN. A source that errors doubles its own interval up to fifteen
 * minutes and keeps its last error string, which the settings panel prints beside its name. The
 * alternative - a dead source that silently contributes nothing - is the thing that makes people
 * distrust a feed, because it looks identical to a quiet news day.
 */
import { createHash } from 'node:crypto';
import { parseFeed, parseX, parseTelegram, trimPublisher, stripLeadingFlags, stripTrailingLink, type RawItem } from './parse.js';
import { SOURCES, BY_ID, X_DEFAULT_ON, isJunk, isMarketRelease, isConsumerNoise, isLowValue, publicSources, SEC_UA } from './sources.js';
import { BY_SYM } from './assets.js';
import { translateRaws } from './translate.js';
import { tagFor, admits } from './tag.js';
import { add, canonicalUrl, loadRecent, ringSize, setSourceFilter } from './store.js';
import { learnAvatar, warmMarks, mark } from './marks.js';
import { warmLogos } from './logos.js';
import { fetchKalshi, fetchPolymarket } from './odds.js';
import { fetchEconCalendar } from './calendar.js';
import { fetchBinanceListings, fetchUpbitListings } from './exchange.js';
import { fetchBsky } from './bsky.js';
import { parseTruth } from './truth.js';
import { EMPTY_TIMELINE, fetchXUser, xConfigured, xPausedFor, xSpacingMs, xStatus } from './x.js';
import type { NewsItem, Source, SourceHealth } from './types.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/* THE ANONYMOUS X LANE IS DELIBERATELY SLOW. Six seconds between requests was the first guess and
   it was wrong by an order of magnitude: the quota on the embed endpoint is small enough that a
   poller cycling eight handles lived in a permanent 429, so without a session the spacing is two
   minutes and a refusal parks the lane for twenty. That is the honest cost of a source with no
   credential, and the reason everything that could move to Telegram did. WITH a session the
   spacing comes from x.ts instead, off X's own published limit. */
const X_PAUSE_ON_429_MS = 1_200_000;
const MAX_BACKOFF_MS = 900_000;
const RSS_CONCURRENCY = 8;
/* 21z.35, the owner: "i need instant no delay". A source that just produced a row drops to
   BURST_MS for BURST_WINDOW_MS - news arrives in clusters, and the follow-ups (the second wire,
   the denial, the confirmation) should land in seconds, not on the next registry tick. */
const BURST_MS = 8_000;
const BURST_WINDOW_MS = 4 * 60_000;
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
  lastNew: number | null;
}

const state = new Map<string, State>();
for (const src of SOURCES) {
  state.set(src.id, {
    src, etag: null, modified: null, nextAt: 0, fails: 0, ok: null, err: null, errAt: null,
    newest: null, count: 0, lags: [], running: false, lastNew: null,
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

/**
 * ONE X READ AT A TIME, whichever route it takes.
 *
 * Both routes share this lane because both are one quota: the anonymous one is metered on the box's
 * address and the signed-in one on the account, and in each case handles requested in parallel are
 * a burst against a single limit. x.ts sets the spacing from what X last said about that limit -
 * seconds with a session, two minutes without one.
 */
function xLane<T>(run: () => Promise<T>): Promise<T> {
  const spaced = async (): Promise<T> => {
    const wait = Math.max(xNextAllowed - Date.now(), xPausedFor());
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    xNextAllowed = Date.now() + xSpacingMs();
    return run();
  };
  const next = xChain.then(spaced, spaced);
  /* The chain must survive a rejection or one failed handle stops every later one. */
  xChain = next.catch(() => undefined);
  return next;
}

/** The anonymous route: the embed payload, read when this install has no X session. */
async function embedX(handle: string): Promise<string> {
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

/* SEC PUBLISHES ITS OWN ROSTER: CIK -> ticker, refreshed daily, one JSON file. EDGAR's feed names
   companies by CIK, not ticker, and SEC's own mapping is the honest way to join them - not a guess
   from the company name. A company that trades under no ticker in this registry simply never
   becomes a row. Fetched once at first use and again at most daily; it is ~1MB. */
let secCiks: Map<number, string> | null = null;
let secCiksAt = 0;
async function secCikMap(): Promise<Map<number, string>> {
  if (secCiks && Date.now() - secCiksAt < 86_400_000) return secCiks;
  const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
    headers: { 'user-agent': SEC_UA },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`SEC roster: HTTP ${res.status}`);
  const j = await res.json() as Record<string, { cik_str: number; ticker: string }>;
  const map = new Map<number, string>();
  for (const e of Object.values(j)) if (e.ticker) map.set(e.cik_str, e.ticker.toUpperCase());
  if (!map.size) throw new Error('SEC roster answered empty');
  secCiks = map;
  secCiksAt = Date.now();
  console.log(`[news] sec roster: ${map.size} CIKs`);
  return map;
}

/** EDGAR'S "latest filings" atom feed, polled with the User-Agent SEC requires and 304 support. */
async function fetchEdgar(st: State): Promise<RawItem[] | null> {
  const headers: Record<string, string> = { 'user-agent': st.src.ua ?? SEC_UA, accept: 'application/atom+xml, application/xml, text/xml, */*' };
  if (st.etag) headers['if-none-match'] = st.etag;
  if (st.modified) headers['if-modified-since'] = st.modified;
  const res = await fetch(st.src.url, { headers, signal: AbortSignal.timeout(20_000) });
  if (res.status === 304) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  st.etag = res.headers.get('etag');
  st.modified = res.headers.get('last-modified');
  const entries = parseFeed(await res.text());
  /* The join: "<FORM> - Company (000CIK) (Filer)" -> the ticker, prefixed as a cashtag so the
     tagger does the rest. Only chartable companies become rows - the feed also carries the
     micro-caps and the shells, and a tape of those is not a wire. */
  const ciks = await secCikMap();
  const keep: RawItem[] = [];
  for (const r of entries) {
    const cik = Number(r.title.match(/\((\d{10})\)/)?.[1] ?? 0);
    const ticker = cik ? ciks.get(cik) : undefined;
    if (!ticker || !BY_SYM.has(ticker)) continue;
    keep.push({ ...r, title: `$${ticker} ${r.title}` });
  }
  /* A quiet page is a fine answer - not every page of filings holds one of our names. */
  return keep;
}

/* --------------------------------------------------------------- one source */

const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 16);

function toItem(src: Source, raw: RawItem, now: number): NewsItem {
  /* Cleaned once, here, for the same reason the tagger runs here: four panels can be showing this
     feed and a title tidied per panel would be tidied four times and could disagree with itself.
   *
   * BOTH RULES, AT INGEST, FOR EVERY SOURCE - and the second one had a hole. The trailing-link rule
   * was written inside the X reader, where the problem was found, and store.ts then applied it on
   * READ so the rows already on disk were cleaned too. Between those two sat the live stream: a
   * Telegram row mirroring an X post arrives with its t.co intact, goes straight into the ring, and
   * is served from memory until the next restart re-reads the day file. Exactly one row was doing
   * that when the deploy was checked against production. */
  const title = stripTrailingLink(stripLeadingFlags(src.kind === 'gnews' ? trimPublisher(raw.title, src.name) : raw.title));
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
    ...(['x', 'tg', 'odds', 'bsky', 'truth'].includes(src.kind) ? { author: src.name } : {}),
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
    } else if (st.src.kind === 'calendar') {
      /* The week's schedule speaks twice: once before a high-impact print, once as it lands.
         See calendar.ts for the filter and the once-only rule. */
      raws = await fetchEconCalendar();
    } else if (st.src.kind === 'truth') {
      /* Truth Social through trumpstruth.org, which needs a reader of its own - see truth.ts. Thirty
         posts in a hundred have no title and twenty-two are nothing but a repost of a link, and the
         generic RSS reader files all of them as rows that say nothing. */
      const res = await fetch(st.src.url, {
        headers: { 'user-agent': UA, accept: 'application/rss+xml, application/xml, text/xml, */*' },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      raws = parseTruth(await res.text());
      if (!raws.length) throw new Error('answered with no readable posts');
    } else if (st.src.kind === 'tg') {
      raws = await fetchTelegram(st);
    } else if (st.src.kind === 'x') {
      /* TWO ROUTES TO THE SAME ACCOUNT, and which one is live is a property of the INSTALL rather
         than of the source: with a session in the environment or on disk, X's own web API answers
         with the current timeline (see x.ts); without one, the anonymous embed payload answers with
         whatever it feels like, which for some handles is a snapshot weeks old. The registry
         therefore carries the accounts and this decides how they are read. */
      /* THE X LANE IS THE ONE PART OF THIS POLLER THAT CANNOT BE DIAGNOSED FROM THE OUTSIDE.
       *
       * Four of five X sources reported "never polled" on production for an hour while the archive
       * kept gaining their rows and X's own quota counter kept falling - so reads were happening
       * and the health line disagreed. An hour of probing from outside could not separate "the
       * queue never reached it" from "it ran and the state did not record it", because a single
       * file queue with no log leaves no trace of what it did.
       *
       * One line each way. Anything that spends a rate limit should be able to say that it did. */
      const t0 = Date.now();
      console.log(`[news] x ${st.src.id}: reading`);
      raws = await xLane(async () => {
        /* CONFIGURED, not ready. A session X has stopped accepting fails this source with the
           reason on it; it does not fall back to the anonymous route, because that would answer
           with a frozen timeline and read as a quiet account instead of an expired cookie. */
        if (xConfigured()) {
          const got = await fetchXUser(st.src.url);
          if (got.avatar) void learnAvatar(st.src.id, got.avatar);
          return got.posts;
        }
        const posts = parseX(await embedX(st.src.url));
        if (!posts.length) throw new Error('no posts in the embed payload');
        const withAvatar = posts.find((p) => p.avatar);
        if (withAvatar?.avatar) void learnAvatar(st.src.id, withAvatar.avatar);
        return posts;
      });
      console.log(`[news] x ${st.src.id}: ${raws?.length ?? 0} posts in ${Date.now() - t0}ms`);
    } else if (st.src.kind === 'edgar') {
      raws = await fetchEdgar(st);
    } else if (st.src.kind === 'polygon') {
      /* THE BACKBONE. Off until POLYGON_API_KEY exists in the service environment - honestly off,
         not quietly broken: the row says so in the settings panel, and this error says so in the
         health line if it is ever enabled without the key. */
      const key = process.env.POLYGON_API_KEY?.trim();
      if (!key) throw new Error('POLYGON_API_KEY is not set on this install');
      const res = await fetch(`${st.src.url}&apiKey=${key}`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json() as { results?: Array<{ id: string; title: string; description?: string; published_utc: string; article_url: string; tickers?: string[] }> };
      /* Tickers arrive already uppercase and NASDAQ-shaped; they ride the title as cashtags, where
         the tagger turns the chartable ones into assets. Six covers every story worth reading. */
      raws = (j.results ?? []).map((r) => {
        const tags = (r.tickers ?? []).slice(0, 6).map((t) => `$${t}`).join(' ');
        return {
          title: tags ? `${tags} ${r.title}` : r.title,
          url: r.article_url,
          ts: Date.parse(r.published_utc),
          ...(r.description ? { body: r.description.slice(0, 400) } : {}),
          guid: `polygon:${r.id}`,
        };
      });
      if (!raws.length) throw new Error('answered with no articles');
    } else {
      raws = await fetchFeed(st);
    }
    /* THE GROUND LANE READS ENGLISH. Arabic and Persian titles are translated at ingest, before
       the junk chain, the tagger and the impact scorer - so a translated row gets pills, scores,
       and a voice like any wire row. Failures keep the original (see translate.ts). */
    if (raws && raws.length) raws = await translateRaws(raws);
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
        /* Tagged once and asked twice: is this a kind of story this feed carries at all, and if
           it carries nothing, is it one of the thin shapes? Both questions need the same tag, and
           tagging is the expensive part. */
        .filter((i) => {
          /* The noVoice wires are TICKER rows, and each answers its own gate at the door: the PR
             wire passes the market-release whitelist (gate: 'market'); the hardware feed drops
             the consumer noise - reviews, deals, builds - that is half its output (gate: 'news').
             The junk gates below still apply on top of whichever whitelist ran. */
          const nsrc = BY_ID.get(st.src.id);
          if (nsrc?.noVoice) {
            if (nsrc.gate === 'market' ? !isMarketRelease(i.title) : isConsumerNoise(i.title)) return false;
          }
          const tagged = tagFor(st.src, i.title);
          return admits(st.src, tagged) && !isLowValue(i.title, tagged);
        });
      const fresh = add(items);
      st.count += fresh.length;
      if (fresh.length) st.lastNew = Date.now();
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
    const why = e instanceof Error ? e.message : String(e);
    /* A BLIP IS NOT A FAILURE. X answers 200 with an empty timeline occasionally, and an account
       that filed twenty posts on its last poll has not broken since. Counting it doubles the
       backoff and prints a red line beside the source in the settings panel - so a source that has
       ALREADY SUCCEEDED in this process is allowed one shape of nothing without being marked down.
       A source that has never succeeded is a different matter, and still is one. */
    if (why === EMPTY_TIMELINE && st.ok) {
      /* Left alone entirely: no failure counted, no error to print, and the `finally` below still
         schedules the next poll at the source's ordinary interval - which is the whole point. */
      console.log(`[news] x ${st.src.id}: empty timeline, ignored (last good ${Math.round((Date.now() - st.ok) / 1000)}s ago)`);
    } else {
      st.fails++;
      st.err = why;
      st.errAt = Date.now();
      /* Only the X lane, and only because it is the one that could not be seen. Every other
         source's failure is already legible in the settings panel beside its name. */
      if (st.src.kind === 'x') console.log(`[news] x ${st.src.id}: FAILED - ${st.err}`);
    }
  } finally {
    st.running = false;
    const base = st.src.every * 1000;
    /* THE BURST. The registry interval is the quiet-day cadence; a source that just produced a
       row is, by that fact, in a story - so it re-polls at BURST_MS for BURST_WINDOW_MS and
       relaxes back on its own. The first headline still waits for the registry tick; everything
       after it lands in seconds. X is excluded: its reads are budgeted by the account's own
       quota through the chain, not by this clock. */
    const burst = st.src.kind !== 'x' && st.lastNew != null && Date.now() - st.lastNew < BURST_WINDOW_MS;
    const floor = burst ? Math.min(base, BURST_MS) : base;
    const backoff = st.fails ? Math.min(MAX_BACKOFF_MS, base * 2 ** st.fails) : floor;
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
  /* THE X ACCOUNTS TURN THEMSELVES ON when this install has a session for them.
   *
   * They are `off` in the registry because without one they cannot be read honestly - see the note
   * on each. That is a statement about the ROUTE, not about the account, so the moment a session
   * exists the same rows become the fastest sources in the feed and there is nothing for an
   * operator to remember to switch on. Take the session away and they go quiet again.
   *
   * THREE OF THE FIVE, not all of them: X's budget is fifty timeline reads a quarter of an hour and
   * this spends three fifths of it, which is what three accounts cost at a poll every two and a
   * half minutes. The other two mirror to Telegram within seconds for nothing. See X_DEFAULT_ON. */
  if (xConfigured()) {
    for (const id of X_DEFAULT_ON) if (BY_ID.has(id)) enabled.add(id);
    /* SAID OUT LOUD AT BOOT, because a session is per ACCOUNT and this process is not the only one
       that can find it.
     *
       Measured the day this shipped: the session file was left in a working tree that nine sessions
       restart servers in, the developer box picked it up alongside production, and one account was
       being polled by two machines - 36 reads a window instead of 18. Nothing failed and nothing
       said anything, which is the problem. A line at boot naming the account and where the session
       came from turns that into something you notice in the log you are already reading. */
    const who = xStatus();
    console.log(`[news] X: reading ${X_DEFAULT_ON.length} accounts as @${who.account ?? 'unknown'} `
      + `(session from ${who.from}), one read every ${Math.round(xSpacingMs() / 1000)}s`);
  }
  /* THE BACKBONE TURNS ITSELF ON with the key, same principle as the X accounts: `off` is a
     statement about the ROUTE (no key, no real-time wire), not about the source. */
  if (process.env.POLYGON_API_KEY?.trim() && BY_ID.has('polygon')) {
    enabled.add('polygon');
    console.log('[news] Polygon: key present, wire enabled');
  }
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
  /* `polled` comes from what this process is ACTUALLY polling, not from the registry's default.
     The two differ for the X accounts, which the registry has off and a session turns on, and a
     settings panel that printed "not polled" beside a source filing rows into the feed would be
     wrong in the one place a reader goes to find out why a source is quiet. */
  return publicSources().map((s) => ({ ...s, polled: enabled.has(s.id), mark: !!mark(s.id) }));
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
    /* The X lane says what it is: which account is signed in, how much quota is left, and whether
       the session is still good. A source that stopped because a cookie expired must not look like
       a quiet news day. */
    x: xStatus(),
  };
}
