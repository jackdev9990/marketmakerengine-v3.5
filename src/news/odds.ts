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
import type { RawItem } from './parse.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/* Four points is the smallest move that reads as a change rather than as noise: below it, a
   headline says "62%" one hour and "63%" the next, which is a ticker with a sentence around it. */
const MOVE = 0.04;
/* One venue is denominated in contracts and the other in dollars, so the floors are per venue. */
const KALSHI_MIN_VOL = 200;
const POLY_MIN_VOL_USD = 20_000;
/* A volatile hour must not empty the feed of everything else. */
const MAX_PER_POLL = 5;
/* THE INFORMATIVE BAND. A market at 100% is not a forecast, it is a settled bet still being
   quoted, and "Will Bitcoin be above $74,000 today: 100%, up 4 points" is the shape that makes a
   feed look automated. Polymarket's daily up-or-down markets spend most of the session pinned at
   an extreme, so they are the main thing this excludes. */
const MIN_P = 0.05;
const MAX_P = 0.95;

/** What this feed last SAID about a market, which is what a move is measured against - not the
 *  last price we saw, or a market drifting a point at a time would never trip the threshold. */
const said = new Map<string, number>();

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

interface Candidate {
  key: string;
  question: string;
  prob: number;
  /** The venue's own previous price, used for the "up N points today" clause. */
  dayPrev: number | null;
  url: string;
  volume: number;
}

/** Turn what moved into rows, newest-first, capped. Shared by both venues. */
function toItems(cands: Candidate[]): RawItem[] {
  const out: RawItem[] = [];
  const moved = cands
    .filter((c) => {
      const before = said.get(c.key);
      if (before == null) {
        /* First sight is not a move. It becomes one only if the venue itself says the market has
           travelled today - otherwise this would publish its whole watchlist on every restart. */
        said.set(c.key, c.prob);
        return c.dayPrev != null && Math.abs(c.prob - c.dayPrev) >= MOVE;
      }
      return Math.abs(c.prob - before) >= MOVE;
    })
    /* The biggest movers first, so the cap keeps what matters rather than what sorted first. */
    .sort((a, b) => {
      const da = Math.abs(a.prob - (said.get(a.key) ?? a.dayPrev ?? a.prob));
      const db = Math.abs(b.prob - (said.get(b.key) ?? b.dayPrev ?? b.prob));
      return db - da || b.volume - a.volume;
    })
    .slice(0, MAX_PER_POLL);

  const now = Date.now();
  for (const c of moved) {
    const prev = said.get(c.key) ?? c.dayPrev;
    said.set(c.key, c.prob);
    out.push({
      title: oddsTitle(c.question, c.prob, c.dayPrev ?? prev ?? null),
      url: c.url,
      /* NOW, and honestly so: this is an observation of a price, not an article with a publication
         time. The row's age is how long ago the market moved, which is what it means. */
      ts: now,
      guid: `${c.key}@${Math.round(c.prob * 100)}`,
    });
  }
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

export async function fetchKalshi(): Promise<RawItem[]> {
  const res = await fetch(
    'https://api.elections.kalshi.com/trade-api/v2/events?limit=200&status=open&with_nested_markets=true',
    { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json() as { events?: KalshiEvent[] };
  const events = j.events ?? [];
  if (!events.length) throw new Error('no open events');
  const cands: Candidate[] = [];
  for (const e of events) {
    /* Sport and entertainment are most of this exchange by count. The tagger would drop them
       anyway; skipping by category first saves running it a thousand times. */
    if (e.category === 'Sports' || e.category === 'Entertainment') continue;
    if (!e.title || !relevant(e.title)) continue;
    for (const m of e.markets ?? []) {
      const p = num(m.last_price_dollars);
      const vol = num(m.volume_24h_fp);
      if (!Number.isFinite(p) || p < MIN_P || p > MAX_P) continue;
      if (!Number.isFinite(vol) || vol < KALSHI_MIN_VOL) continue;
      const prev = num(m.previous_price_dollars);
      /* A market's own leg names the outcome ("3.0% or above"); the event names the question. */
      const question = m.yes_sub_title ? `${e.title} - ${m.yes_sub_title}` : e.title;
      cands.push({
        key: `kalshi:${m.ticker ?? question}`,
        question,
        prob: p,
        dayPrev: Number.isFinite(prev) ? prev : null,
        url: e.series_ticker ? `https://kalshi.com/markets/${e.series_ticker}` : 'https://kalshi.com',
        volume: vol,
      });
    }
  }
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
