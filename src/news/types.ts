/* What a headline IS by the time this server hands it to a browser.
 *
 * Every field here is either published by the source or derived once, on the way in. Nothing is
 * derived in the client: four panels can each be showing this feed, and a tagger that ran per
 * panel would run four times over the same three hundred rows and could disagree with itself
 * between them.
 */

/** Which question a story belongs to. A story can sit in more than one. */
export type NewsCategory = 'crypto' | 'stocks' | 'macro' | 'world';

/** What kind of thing a tagged asset is, which decides where its price comes from. */
export type AssetKind = 'crypto' | 'equity' | 'etf' | 'commodity' | 'fx' | 'index' | 'rate';

export interface NewsAsset {
  /** What the pill says: BTC, NVDA, CL, BRENTOIL, JPY. */
  sym: string;
  kind: AssetKind;
  /** Where it trades - which decides where its price and its logo come from. */
  venue: 'hl' | 'xyz' | 'cex';
  /** The venue's own market string: `BTC`, `xyz:AAPL`, `BTCUSDT`. Every pill resolves to one,
   *  because a pill that names no market is decoration. */
  market: string;
  /** How sure the tagger is. A name match is 1, a topic match ("oil" -> CL) is lower. */
  score: number;
}

export interface NewsItem {
  /** Stable across restarts: the source id and a hash of the canonical link or the text. */
  id: string;
  /** Publication time in ms. Never the time we FETCHED it - see poller.ts on lag. */
  ts: number;
  /** When this process first saw it, so "how late were we" is answerable after the fact. */
  seen: number;
  /** The source's registry id. */
  src: string;
  /** The headline, plain text, entities decoded, whitespace collapsed. */
  title: string;
  /** The first paragraph or the tweet's remainder, where the source publishes one. */
  body?: string;
  /** Where to read it. Empty for sources that publish text with no article behind it. */
  url: string;
  cats: NewsCategory[];
  assets: NewsAsset[];
  /** Set when the source is one account's posts rather than a publisher's wire. */
  author?: string;
  /** The id of a row this one supersedes: the same event, from a source the feed prefers. The
   *  client removes that row when this one arrives, so a reader sees one headline rather than two.
   *  See similar.ts for how "the same event" is decided and sources.ts for who wins. */
  replaces?: string;
}

/* Four ways a source is read, and they are genuinely different problems: a publisher's feed, a
 * Google News query standing in for a publisher who retired theirs, a public Telegram channel, and
 * X's embed payload. See parse.ts for what each one costs. */
export type SourceKind = 'rss' | 'x' | 'gnews' | 'tg' | 'odds' | 'exchange' | 'bsky' | 'truth' | 'calendar' | 'edgar' | 'polygon';

export interface Source {
  id: string;
  /** What the SETTINGS list calls it - one line per feed, so three Bloomberg desks are three
   *  rows a reader can switch on and off separately. */
  name: string;
  /** What a ROW says, where that differs. Bloomberg files markets, economics and technology on
   *  three feeds and the reference tool prints all of them as "Bloomberg", which is right: the
   *  desk is an editorial detail, and a feed that names three Bloombergs reads like plumbing. */
  display?: string;
  kind: SourceKind;
  url: string;
  /** Where the mark comes from, and where "open the source" goes. */
  home: string;
  /** What this source is ABOUT.
   *
   * Read two ways, and the difference matters more than it looks. For a source with a beat -
   * CoinDesk is crypto, BBC World is world - every story it files belongs there whatever the
   * tagger finds, so `beat` is set and these are always applied. For a broad wire, they are a
   * FALLBACK used only when nothing in the story itself said what it was about: Bloomberg files
   * Korean equities and Ukrainian politics down the same pipe, and stamping both "stocks" is how
   * a category filter stops meaning anything. */
  cats: NewsCategory[];
  /** True when this source's categories are definitional rather than a fallback. */
  beat?: boolean;
  /** Seconds between polls when healthy. The fast wires are polled hardest. */
  every: number;
  /** Off unless the operator turns it on: paid wires, and anything measured stale. */
  off?: boolean;
  /** A WIDE wire, kept to the market half of what it files.
   *
   * AP, the WSJ world desk and Axios cover everything a newsroom covers: box office, obituaries,
   * sport. On a trading feed those rows are the texture people call cheap. With this set, a story
   * from that source has to reach a market - it tags an instrument, or the tagger placed it in
   * crypto, stocks or macro - or it never enters the feed. Wires that are already business-only
   * (Bloomberg, CNBC, Reuters markets) do not carry it, because there the filter would only ever
   * throw away good rows. */
  marketsOnly?: boolean;
  /** Per-source User-Agent override. SEC requires a declared identity on every request and
   *  blocks generic agents - this is that declaration, not a disguise. */
  ua?: string;
  /** The desk never READS this source out loud. Press-release wires file a headline every half
   *  minute, most of it a product launch or an award - exactly the "not breaking stuff" the
   *  owner filtered out of the voice - but the rows are gold on the TICKER the moment they land
   *  (a buyback, a contract win, an executive exit). Show them; keep them out of the audio lane. */
  noVoice?: boolean;
  /** What a noVoice source must pass to land a row at all. 'market' = the press-release
   *  whitelist (isMarketRelease); 'news' (the default) = not consumer noise (isConsumerNoise). */
  gate?: 'market' | 'news';
  /** Printed in the UI wherever a source cannot be served. Honest, not hidden. */
  note?: string;
}

export interface SourceHealth {
  id: string;
  /** Last successful poll, ms. */
  ok: number | null;
  /** Last failure and what it was. */
  err: string | null;
  errAt: number | null;
  /** Consecutive failures, which is what the backoff is computed from. */
  fails: number;
  /** Newest publication time this source has ever handed us. */
  newest: number | null;
  /** How many stories it has contributed this process. */
  count: number;
  /** Milliseconds between the newest story's publication and our seeing it, median of the last 20. */
  lagMs: number | null;
  /** When the next poll is due. */
  next: number;
}
