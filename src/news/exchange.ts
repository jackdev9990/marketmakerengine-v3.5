/* LISTINGS, from the exchanges themselves.
 *
 * The reference tool's feed is a licensed aggregator - the shape of its rows gives it away: tweet
 * copy from a curated account list, wire headlines, and a coin tagger that maps to exchange
 * symbols. That is a product someone sells, and the owner's call is to own the pipeline instead:
 * "I'm trying to build our own. We want to be self reliant."
 *
 * This is the part of their coverage that is not only reachable without a vendor but BETTER
 * without one: a listing announcement is published by the exchange, on its own endpoint, with no
 * key. Binance's announcement CMS and Upbit's notice board are the two that move price hardest -
 * a Korean listing is a famous move - and reading them first-hand means this feed carries them at
 * the moment the exchange publishes rather than when an aggregator gets around to it.
 *
 * WHAT IS DELIBERATELY NOT HERE: everything else on those boards. Binance files maintenance
 * windows and campaign rules down the same pipe as listings, and Upbit's board is mostly events
 * and fee promotions in Korean. Only the announcements that name a market get through, because a
 * feed of exchange housekeeping is a feed people learn to scroll past.
 */
import type { RawItem } from './parse.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface BinanceArticle { id?: number; code?: string; title?: string; releaseDate?: number }

/** Binance's own announcement CMS. Catalog 48 is listings and delistings. */
export async function fetchBinanceListings(): Promise<RawItem[]> {
  const url = 'https://www.binance.com/bapi/composite/v1/public/cms/article/list/query'
    + '?type=1&catalogId=48&pageNo=1&pageSize=20';
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json() as { data?: { catalogs?: Array<{ articles?: BinanceArticle[] }> } };
  const arts = j?.data?.catalogs?.[0]?.articles ?? [];
  if (!arts.length) throw new Error('no articles in the announcement catalog');
  const out: RawItem[] = [];
  for (const a of arts) {
    if (!a.title || !a.releaseDate) continue;
    /* The date suffix Binance appends to every title is the row's own age twice over and pushes
       the market name off a narrow row. Three spellings of it in one sample: "(2026-08-19)",
       "- 2026-08-12", and an unclosed "(2026-08-17" where the title was truncated upstream. */
    const title = a.title
      .replace(/\s*\(\d{4}-\d{2}-\d{2}\)?\s*$/, '')
      .replace(/\s*[-–]\s*\d{4}-\d{2}-\d{2}\s*$/, '')
      .trim();
    out.push({
      title,
      url: a.code ? `https://www.binance.com/en/support/announcement/${a.code}` : 'https://www.binance.com/en/support/announcement',
      ts: a.releaseDate,
      ...(a.code ? { guid: a.code } : {}),
    });
  }
  return out;
}

interface UpbitNotice { id?: number; title?: string; listed_at?: string; first_listed_at?: string }

/* Upbit publishes in Korean. Two shapes carry a market and nothing else does:
 *
 *   신규 거래지원 안내   "new trading support" - a listing
 *   거래지원 종료 안내   "end of trading support" - a delisting
 *
 * Both name the asset the same way: "인터폴드(FOLD) 신규 거래지원 안내 (KRW, BTC, USDT 마켓)". So the
 * ticker in brackets and the market list in the tail are extracted and the row is written in
 * English, because a Korean sentence in an English feed is a row nobody reads - and the fact that
 * matters ("Upbit lists FOLD, KRW BTC USDT") is four words of it. */
const LIST_KO = /신규\s*거래지원/;
const DELIST_KO = /거래지원\s*종료/;

export async function fetchUpbitListings(): Promise<RawItem[]> {
  const url = 'https://api-manager.upbit.com/api/v1/announcements?os=web&page=1&per_page=30&category=all';
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json() as { data?: { notices?: UpbitNotice[] } };
  const notices = j?.data?.notices ?? [];
  if (!notices.length) throw new Error('no notices on the board');
  const out: RawItem[] = [];
  for (const n of notices) {
    const raw = (n.title ?? '').trim();
    if (!raw || !n.id) continue;
    const listing = LIST_KO.test(raw);
    const delisting = DELIST_KO.test(raw);
    if (!listing && !delisting) continue;
    const ticker = raw.match(/\(([A-Z0-9]{2,10})\)/)?.[1];
    if (!ticker) continue;
    const markets = raw.match(/\(([A-Z, ]+)\s*마켓\)/)?.[1]?.replace(/\s+/g, ' ').trim();
    const ts = Date.parse(n.first_listed_at ?? n.listed_at ?? '');
    out.push({
      title: `Upbit ${listing ? 'lists' : 'delists'} ${ticker}${markets ? ` - ${markets}` : ''}`,
      url: `https://upbit.com/service_center/notice?id=${n.id}`,
      ts: Number.isFinite(ts) ? ts : Date.now(),
      guid: String(n.id),
      /* The Korean original, carried so the row can be searched by it and so nothing is lost in
         the translation this file just performed. */
      body: raw,
    });
  }
  return out;
}
