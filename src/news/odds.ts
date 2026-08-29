/* PREDICTION MARKETS, read first-hand instead of read about.
 *
 * The owner asked for Kalshi's account by name, for one reason he said out loud: "they post like
 * that - our traders forecast Bitcoin hits X". That post is not journalism, it is a NUMBER off
 * their own exchange, wrapped in a sentence and published minutes later. X charges for its API and
 * refuses the free route often enough to be useless, so this reads the exchange instead: the
 * forecast, at the source, before anyone tweets it.
 *
 * Two venues, both with public read APIs and no key:
 *
 *   Kalshi      api.elections.kalshi.com - CFTC-regulated event contracts. Every market carries a
 *               last price in dollars (which IS the probability), the previous price, 24h volume
 *               and its event's category.
 *   Polymarket  gamma-api.polymarket.com - the venue the reference tool's own screenshot quotes
 *               through Unusual Whales: "a 43% chance that Bitcoin hits $90,000". Carries the
 *               outcome prices and a one-day change.
 *
 * WHAT BECOMES A HEADLINE, because a feed of every price tick is not news. A market speaks when it
 * MOVES: at least four points since the last thing this feed said about it, on a market with
 * enough volume behind it to mean something. Nothing else is published. That is the same editorial
 * rule a squawk account applies by hand, and it is why this reads as news rather than as a ticker.
 *
 * RELEVANCE IS DECIDED BY THE TAGGER, not by a category whitelist. Both venues list far more
 * sport and entertainment than finance, and a question that tags no instrument and no macro
 * subject is not a question this feed is for. So "Will the Fed cut in December" arrives and
 * "Counter-Strike: FUT vs Spirit" does not, without maintaining a list of what a sport is.
 */
import { tag } from './tag.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { RawItem } from './parse.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/* Four points is the smallest move that reads as a change rather than as noise: below it, a
   headline says "62%" one hour and "63%" the next, which is a ticker with a sentence around it. */
const MOVE = 0.04;
/* BOTH FLOORS ARE IN DOLLARS, and on Kalshi that is a fix rather than a unit conversion.
 *
 * Kalshi publishes volume as a contract COUNT, and a contract is worth whatever it last traded at.
 * Measured on 2026-08-24, the exchange's highest 24h counts were 2028 nominee markets quoted at a
 * tenth of a cent: half a million contracts on "Andrew Yang, 2028 Democratic nominee" is about two
 * thousand dollars of conviction. Ranking or gating on the count promotes penny markets over the
 * Fed. Count times price is money at risk, which is the one figure comparable across a lottery
 * ticket and a policy question, so that is what both venues are held to. */
const KALSHI_MIN_USD = 250;
const POLY_MIN_VOL_USD = 20_000;
/* Four lanes. Twenty small reads finish in about four seconds, and the exchange is a public,
   keyless API - there is no reason to open twenty sockets at once to a service doing us a
   favour. */
const LANES = 4;
/* A volatile hour must not empty the feed of everything else.
 *
 * Three rather than five, measured off the real thing: on a cold baseline the first poll published
 * five prediction-market rows at once and they arrived as a block of five near-identical sentences
 * at the top of a feed of Bloomberg and Reuters headlines - the automated look this feed is built
 * to avoid, even though every row was true and distinct. Nothing is lost by holding them back;
 * anything over the cap keeps no baseline and publishes on the next poll. */
const MAX_PER_POLL = 3;
/* THE INFORMATIVE BAND. A market at 100% is not a forecast, it is a settled bet still being
   quoted, and "Will Bitcoin be above $74,000 today: 100%, up 4 points" is the shape that makes a
   feed look automated. Polymarket's daily up-or-down markets spend most of the session pinned at
   an extreme, so they are the main thing this excludes. */
const MIN_P = 0.05;
const MAX_P = 0.95;

/* A MARKET THIS FEED HAS NEVER MENTIONED IS WORTH MENTIONING ONCE.
 *
 * The move rule on its own published nothing at all: measured on production, Kalshi polled cleanly
 * every five minutes for hours and filed ZERO rows, because a prediction market moving four points
 * in a day is rare. The owner asked why he could not see "seventy percent chance the cryptocurrency
 * act passes within the next year" - a market sitting still at 70% is exactly what the rule was
 * built to suppress, and it is also information a trader wants.
 *
 * So a market is introduced once, on the first sight this INSTALL has ever had of it, if it clears
 * a much higher volume bar than the one for reporting a move. Introductions are capped harder than
 * moves, so they trickle in among the news rather than arriving as a page of odds.
 */
const KALSHI_INTRO_USD = 1_000;
const POLY_INTRO_VOL_USD = 500_000;
const INTRO_PER_POLL = 2;

/** What this feed last SAID about a market, which is what a move is measured against - not the
 *  last price we saw, or a market drifting a point at a time would never trip the threshold.
 *
 * PERSISTED, and that is a fix rather than a nicety. Held only in memory, a restart emptied it -
 * so the next poll treated every market as first sight, suppressed it, and the feed missed any move
 * that happened across the restart. This box restarts several times a day. It also means a market
 * is introduced once EVER rather than once per process, which is the difference between a trickle
 * and a page of odds after every deploy. */
const SAID_FILE = join('data', 'news', 'odds-said.json');
const said = new Map<string, number>(loadSaid());

function loadSaid(): Array<[string, number]> {
  try {
    const j = JSON.parse(readFileSync(SAID_FILE, 'utf8')) as Record<string, number>;
    return Object.entries(j).filter(([, v]) => typeof v === 'number');
  } catch { return []; }
}

/* Written on a debounce: a poll can move a handful of markets and there is no reason to write the
   file once per row. */
let saveTimer: NodeJS.Timeout | null = null;
function saveSaid(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      if (!existsSync(dirname(SAID_FILE))) mkdirSync(dirname(SAID_FILE), { recursive: true });
      writeFileSync(SAID_FILE, `${JSON.stringify(Object.fromEntries(said))}\n`);
    } catch { /* a baseline that cannot be written still works for this process */ }
  }, 5_000);
  saveTimer.unref?.();
}

/**
 * The sentence a moved market becomes.
 *
 * Exported because it is the only part of this file a gate can hold still: everything else here
 * is a network read. The shape is the one the owner pointed at - a question, the number, and how
 * far it travelled - with the venue's name left to the row's own source line rather than repeated
 * inside the sentence.
 */
export function oddsTitle(question: string, prob: number, dayPrev: number | null): string {
  const pct = `${Math.round(prob * 100)}%`;
  const d = dayPrev != null && Number.isFinite(dayPrev) ? Math.round((prob - dayPrev) * 100) : 0;
  const move = d ? `, ${d > 0 ? 'up' : 'down'} ${Math.abs(d)} point${Math.abs(d) === 1 ? '' : 's'}` : '';
  return `${question}: ${pct}${move}`;
}

/** A question is for this feed if the tagger can say what it is about. */
const relevant = (question: string): boolean => {
  const t = tag(question, {});
  return t.assets.length > 0 || t.cats.some((c) => c === 'macro' || c === 'crypto');
};

export interface Candidate {
  key: string;
  /** The QUESTION this leg belongs to, which is the unit a reader thinks in. An exchange quotes
   *  "oil above $85.49", "above $85.99", "above $86.49" as separate markets; a reader wants to be
   *  told once that oil fell. Optional because Polymarket asks one question per market. */
  group?: string;
  question: string;
  prob: number;
  /** The volume this market must clear to be worth introducing on first sight. Per venue, because
   *  one exchange counts contracts and the other counts dollars. */
  introVol?: number;
  /** The venue's own previous price, used for the "up N points today" clause. */
  dayPrev: number | null;
  url: string;
  volume: number;
}

/** Turn what moved into rows, newest-first, capped. Shared by both venues.
 *
 * Exported, like `oddsTitle`, because it is the editorial rule of this file and everything around
 * it is a network read. The gate drives it from a scratch working directory, so the baseline it
 * writes lands there instead of in the running install's data. */
export function toItems(cands: Candidate[]): RawItem[] {
  /* THE BASELINE IS WRITTEN AFTER THE DECISION, NEVER DURING IT.
   *
   * An earlier cut recorded `said` inside the filter, and that one side effect broke three
   * things at once. The sort that follows measured each row against a baseline the filter had
   * already moved to the current price, so every first-sight row scored a delta of zero and
   * "biggest movers first" quietly stopped sorting. Rows then cut by the per-poll cap were left
   * marked as seen at a price nobody was ever told, so they could only publish again after
   * moving a second time. And the sentence quoted the venue's daily change rather than the move
   * that actually published the row, which is how a headline reading "up 1 point" came out of a
   * rule that only fires at four.
   *
   * So: decide, sort, cut, and only then record what was actually said. */
  const now = Date.now();
  /* `from` is the number this row is a change FROM, and it is what the sentence must quote:
     what this feed last said, or the venue's open on first sight, or nothing at all for a
     market being introduced rather than reported as a move. */
  const scored: Array<{ c: Candidate; from: number | null }> = [];
  /* Seen, and not worth a row. Recorded anyway, so the next poll treats it as a known market
     sitting still instead of re-deciding it from scratch forever. */
  const settled: Candidate[] = [];
  let intros = 0;

  for (const c of cands) {
    const before = said.get(c.key);
    if (before != null) {
      if (Math.abs(c.prob - before) >= MOVE) scored.push({ c, from: before });
      continue;
    }
    /* FIRST SIGHT, EVER. Either the venue says it has already travelled today, or it is a big
       enough market to be worth introducing at whatever price it is sitting at. */
    if (c.dayPrev != null && Math.abs(c.prob - c.dayPrev) >= MOVE) {
      scored.push({ c, from: c.dayPrev });
      continue;
    }
    if (c.introVol != null && c.volume >= c.introVol) {
      /* Introductions are rationed per poll so a new market never crowds out a real move. Over
         the ration it is left unrecorded rather than dropped: recorded here it would never be
         introduced at all, because from the next poll on it is a known market sitting still,
         and sitting still is exactly what the move rule exists to suppress. */
      if (intros < INTRO_PER_POLL) { intros++; scored.push({ c, from: null }); }
      continue;
    }
    settled.push(c);
  }

  /* The biggest movers first, so the cap keeps what matters rather than what sorted first. An
     introduction has no move to rank on and sits below anything that actually travelled. */
  scored.sort((a, b) => {
    const da = a.from == null ? 0 : Math.abs(a.c.prob - a.from);
    const db = b.from == null ? 0 : Math.abs(b.c.prob - b.from);
    return db - da || b.c.volume - a.c.volume;
  });

  /* ONE ROW PER QUESTION, AND THE REST OF THE LADDER GOES QUIET.
   *
   * A single WTI event is fifty legs of the same forecast at different strikes. Sorted by size of
   * move they arrive as five rows that all say oil fell, which is the exact noise this feed exists
   * to keep out. So the biggest mover speaks for its question, and every other leg of that question
   * has its baseline written to the price it is at now - not skipped, SILENCED, because a leg left
   * unrecorded would simply publish the same story on the next poll and spread one move across
   * half an hour. From here each of them has to travel on its own to be worth a sentence. */
  const byGroup = new Map<string, Candidate[]>();
  for (const c of cands) {
    const g = c.group;
    if (g == null) continue;
    const list = byGroup.get(g);
    if (list) list.push(c); else byGroup.set(g, [c]);
  }
  const spoken = new Set<string>();

  const out: RawItem[] = [];
  for (const { c, from } of scored) {
    if (out.length >= MAX_PER_POLL) break;
    if (c.group != null) {
      if (spoken.has(c.group)) continue;
      spoken.add(c.group);
      for (const sib of byGroup.get(c.group) ?? []) said.set(sib.key, sib.prob);
    }
    said.set(c.key, c.prob);
    out.push({
      title: oddsTitle(c.question, c.prob, from),
      url: c.url,
      /* NOW, and honestly so: this is an observation of a price, not an article with a
         publication time. The row's age is how long ago the market moved, which is what it
         means. */
      ts: now,
      guid: `${c.key}@${Math.round(c.prob * 100)}`,
    });
  }
  /* Anything past the cap keeps no baseline, so the next poll can still publish it. */
  for (const c of settled) said.set(c.key, c.prob);
  if (out.length || settled.length) saveSaid();
  return out;
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : NaN;
};

interface KalshiMarket {
  ticker?: string;
  yes_sub_title?: string;
  last_price_dollars?: string;
  previous_price_dollars?: string;
  volume_24h_fp?: string;
}
interface KalshiEvent {
  event_ticker?: string;
  series_ticker?: string;
  title?: string;
  category?: string;
  markets?: KalshiMarket[];
}

/* THE MARKETS THIS FEED WATCHES.
 *
 * Kalshi lists more than thirteen thousand series and six thousand open events, and its events
 * endpoint ignores every filter it is offered - category, close date, ordering - so a request
 * for "the interesting ones" is not available. What one page of two hundred returns is the
 * dormant long tail: measured on 2026-08-24, of 253 candidates that passed every editorial rule,
 * the best-traded was twenty-six contracts of "US real GDP growth in 2036". That is why this
 * source filed nothing at all for its first days - not the thresholds, the slice they were
 * applied to.
 *
 * `series_ticker` DOES filter, so the exchange is addressed by name instead. Every ticker below
 * was chosen by measuring 24h dollars traded across all 1,342 macro- and crypto-named series,
 * and carries what it was doing that day. A curated list is the point rather than a shortcut:
 * the owner asked for a feed that only carries the things that matter, and a prediction market
 * with no money in it is noise wearing a percentage.
 *
 * Deliberately absent: KXBTC15M and KXGOLD15M (fifteen-minute up/down binaries - they live
 * pinned at an extreme, which is the shape the price band exists to reject), KXETHD, KXBTC and
 * KXINXU (intraday ladders of 300-420 legs apiece, which would crowd out every other source),
 * and the state-level Senate races, which are horse-race coverage rather than anything a desk
 * trades.
 *
 * When Kalshi retires a series this list decays silently, so `npm run verify:odds -- --live`
 * probes every entry and fails on the ones that no longer resolve.
 */
export const KALSHI_SERIES: readonly string[] = [
  /* Rates and the calendar. The Fed meeting is the largest market on the exchange. */
  'KXFEDDECISION',     // $274,022 - Fed meeting
  'KXFEDHIKE',         //   $9,417 - next rate hike
  'KXCPI',             //   $6,517 - CPI
  'KXRATECUTCOUNT',    //   $2,969 - number of rate cuts this year
  'KXPCECORE',         //   $1,481 - core PCE
  'KXU3',              //   $1,364 - unemployment
  'KXJOBLESSCLAIMS',   //   $1,002 - weekly initial claims
  'KXGDP',             //     $607 - US GDP growth
  /* Crypto. */
  'KXBTCMAXMON',       // $170,911 - bitcoin monthly one-touch
  'KXBTCY',            //   $8,514 - BTC end-of-year range
  'KXETHMAXMON',       //   $6,607 - ETH monthly one-touch
  'KXBTC50VS100',      //   $5,248 - $50k before $100k
  'KXBTCMAX100',       //   $4,130 - when BTC hits $100k
  /* Regulation. The owner asked why he could not see the crypto market-structure bill; this is
     it, and its legs move in double digits while the headline price sits still enough to be
     missed by a rule that only reports movement. */
  'KXCRYPTOSTRUCTURE', //   $9,040 - will the Clarity Act become law
  /* Commodities and equities. */
  'KXWTI',             //  $16,122 - WTI on the day
  'KXINXMAXY',         //   $7,234 - S&P 500 yearly high
  'KXGOLDMON',         //   $3,907 - gold monthly
  'KXBRENTMON',        //   $3,199 - Brent monthly
  'KXNASDAQ100MAXY',   //     $746 - Nasdaq yearly high
];

async function kalshiSeries(ticker: string): Promise<Candidate[]> {
  const url = `https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=${encodeURIComponent(ticker)}&status=open&with_nested_markets=true&limit=20`;
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json() as { events?: KalshiEvent[] };
  const out: Candidate[] = [];
  for (const e of j.events ?? []) {
    if (!e.title) continue;
    for (const m of e.markets ?? []) {
      const p = num(m.last_price_dollars);
      if (!Number.isFinite(p) || p < MIN_P || p > MAX_P) continue;
      const usd = num(m.volume_24h_fp) * p;
      if (!Number.isFinite(usd) || usd < KALSHI_MIN_USD) continue;
      const prev = num(m.previous_price_dollars);
      /* A market's own leg names the outcome ("3.0% or above"); the event names the question. */
      const question = m.yes_sub_title ? `${e.title} - ${m.yes_sub_title}` : e.title;
      out.push({
        key: `kalshi:${m.ticker ?? question}`,
        group: e.event_ticker ?? e.title,
        question,
        prob: p,
        /* Zero is "nothing traded yesterday", not "it was at zero" - taking it literally reports
           a fourteen-point jump every time a quiet market prints its first fill of the day. */
        dayPrev: Number.isFinite(prev) && prev > 0 ? prev : null,
        url: `https://kalshi.com/markets/${e.series_ticker ?? ticker}`,
        volume: usd,
        introVol: KALSHI_INTRO_USD,
      });
    }
  }
  return out;
}

export async function fetchKalshi(): Promise<RawItem[]> {
  const queue = [...KALSHI_SERIES];
  const cands: Candidate[] = [];
  let failed = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const t = queue.shift();
      if (t == null) return;
      try {
        for (const c of await kalshiSeries(t)) cands.push(c);
      } catch {
        /* One retired or briefly unreachable series is not this source failing. */
        failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: LANES }, () => worker()));
  /* Every one of them failing IS, and the poller should say so rather than let the feed go
     quiet and have it read as a calm afternoon on the exchange. */
  if (failed === KALSHI_SERIES.length) throw new Error(`all ${failed} Kalshi series failed`);
  return toItems(cands);
}

interface PolyMarket {
  question?: string;
  slug?: string;
  outcomePrices?: string;
  lastTradePrice?: number;
  oneDayPriceChange?: number;
  volume24hr?: number;
}

export async function fetchPolymarket(): Promise<RawItem[]> {
  const res = await fetch(
    'https://gamma-api.polymarket.com/markets?limit=100&closed=false&active=true&order=volume24hr&ascending=false',
    { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = await res.json() as PolyMarket[];
  if (!Array.isArray(list) || !list.length) throw new Error('no markets');
  const cands: Candidate[] = [];
  for (const m of list) {
    if (!m.question || !m.slug) continue;
    const vol = num(m.volume24hr);
    if (!Number.isFinite(vol) || vol < POLY_MIN_VOL_USD) continue;
    if (!relevant(m.question)) continue;
    /* outcomePrices is a JSON array INSIDE a string, and the first entry is the Yes side. */
    let p = num(m.lastTradePrice);
    try {
      const arr = JSON.parse(m.outcomePrices ?? '[]') as string[];
      const yes = num(arr[0]);
      if (Number.isFinite(yes)) p = yes;
    } catch { /* the last trade stands */ }
    if (!Number.isFinite(p) || p < MIN_P || p > MAX_P) continue;
    const chg = num(m.oneDayPriceChange);
    cands.push({
      key: `poly:${m.slug}`,
      question: m.question.replace(/\?$/, ''),
      prob: p,
      dayPrev: Number.isFinite(chg) ? p - chg : null,
      url: `https://polymarket.com/event/${m.slug}`,
      volume: vol,
    });
  }
  return toItems(cands);
}

/** For the gate: how many markets this build is holding a last-said price for. */
export const oddsTracked = () => said.size;
