/* THE REGISTRY: every wire this feed reads, and how often.
 *
 * Nothing is in this list that was not fetched and parsed from this machine on 2026-08-23. That
 * rule is the whole point of the file: a news feed whose source list is aspirational is a feed
 * with dead rows in its settings dialog, and the owner's standing rule here is that a control
 * which cannot work is shown disabled with the reason printed on it rather than quietly offered.
 * What was measured, verbatim:
 *
 *   answering and current   Bloomberg markets/economics/technology, CNBC top, Benzinga, FT,
 *                           MarketWatch top stories (REMOVED 2026-08-25 at the owner's ask), Yahoo Finance,
 *                           Investing.com, ForexLive,
 *                           Seeking Alpha market currents, ZeroHedge, BBC world/business,
 *                           Al Jazeera, SEC press, CoinDesk, Cointelegraph, The Block, Decrypt,
 *                           CryptoSlate, BeInCrypto, CryptoPotato.
 *   404 or paywalled        Reuters' own RSS, AP's own RSS, Benzinga's Lightning endpoint,
 *                           firstsquawk.com, tradingeconomics.
 *   answering but STALE     WSJ markets (573 days), MarketWatch realtime (438), Blockworks (228),
 *                           DL News (108). Off by default, with the measurement in the note.
 *
 * REUTERS AND AP therefore come through Google News' own `site:` feed, which answers in 0.3s and
 * was 18 minutes behind the wire when measured. The row still says Reuters, because Reuters wrote
 * it; the link goes through Google's redirect, which is what that feed publishes.
 *
 * THE X ACCOUNTS are the squawk half of what the owner asked for by name: Watcher Guru, First
 * Squawk, Kalshi, The Kobeissi Letter, Unusual Whales. There are two ways to read them, and this
 * install picks by whether it has an X session - see src/news/x.ts:
 *
 *   with a session      X's own web API, the way x.com itself reads a profile. Current, in order,
 *                       forty posts a call, metered on the account rather than on this address.
 *   without one         the public embed payload - see parse.ts - because there is no free API and
 *                       no working RSS bridge: xcancel, three nitter instances and two RSSHub
 *                       instances were tried and all six returned an error document. Some handles
 *                       answer that endpoint with a frozen snapshot rather than a live timeline,
 *                       which is why those rows stay off until a session exists.
 *
 * A frozen source cannot be told from a quiet one except by watching it, so the poller MEASURES
 * each one's newest post and the settings panel prints it. A source that has gone stale says so.
 */
import type { NewsCategory, Source, SourceKind } from './types.js';

/* Google News' `site:` query as a feed. `when:2d` bounds it, otherwise the query walks back weeks
   and the first poll of a restart floods the feed with a fortnight of old wire copy. */
const gnews = (site: string) =>
  `https://news.google.com/rss/search?q=when:2d+site:${site}&hl=en-US&gl=US&ceid=US:en`;

/* SEC'S RULE, not ours: every request to sec.gov carries a User-Agent that declares who is asking
   and how to reach them. Generic agents get 403s, and an aggressive anonymous poller gets the box's
   whole address blocked - which would take the fastest corporate wire with it. */
export const SEC_UA = 'liquiditycharts.xyz market wire - contact@liquiditycharts.xyz';

export const SOURCES: Source[] = [
  /* ------------------------------------------------------------------ wires */
  { id: 'bloomberg', name: 'Bloomberg', kind: 'rss', url: 'https://feeds.bloomberg.com/markets/news.rss',
    home: 'https://www.bloomberg.com', cats: ['stocks'], every: 45 },
  { id: 'bloomberg-econ', name: 'Bloomberg Economics', display: 'Bloomberg', kind: 'rss', url: 'https://feeds.bloomberg.com/economics/news.rss',
    home: 'https://www.bloomberg.com', cats: ['macro'], every: 60 },
  { id: 'bloomberg-tech', name: 'Bloomberg Technology', display: 'Bloomberg', kind: 'rss', url: 'https://feeds.bloomberg.com/technology/news.rss',
    home: 'https://www.bloomberg.com', cats: ['stocks'], every: 120 },
  /* CNBC's own feed answers 403 from this box and 200 from a home connection, with any user agent -
     an IP block on the range, not a rejection of us. It served the old box for months; that one was
     at Vultr and this one is at Hetzner, whose ranges Akamai blocks widely. Nothing about the feed
     changed, so this takes the route Reuters and AP already take for the same class of refusal. */
  { id: 'cnbc', name: 'CNBC', kind: 'gnews', url: gnews('cnbc.com'),
    home: 'https://www.cnbc.com', cats: ['stocks'], every: 45,
    note: 'The CNBC feed refuses this server address. This is their copy through Google News.' },
  { id: 'reuters', name: 'Reuters', kind: 'gnews', url: gnews('reuters.com'),
    home: 'https://www.reuters.com', cats: ['world'], every: 60,
    note: 'Reuters retired its public RSS. This is their copy through Google News, which is the only free route that answers.' },
  { id: 'ap', name: 'Associated Press', kind: 'gnews', url: gnews('apnews.com'),
    home: 'https://apnews.com', cats: ['world'], every: 90,
    note: 'AP\'s own feed answers 401. This is their copy through Google News.', marketsOnly: true },
  /* THE PRESS-RELEASE WIRES, added 2026-09-24 at the owner's ask: his friend's terminal carries
   * a live corporate-wire tab (Business Wire, PR Newswire, GlobeNewswire, ACCESS Newswire - the
   * four-source mix in his screenshots) and he wants the same stream. MEASURED from this box
   * the same day: PR Newswire's own RSS answers fresh (200, minutes old); GlobeNewswire's feed
   * endpoint and ACCESS Newswire's RSS answer 000/404 from here, and Business Wire retired its
   * public RSS (403) - those three are OFF rows carrying the measurement, on the day a route
   * answers. Godel Terminal's own news API (app.godelterminal.com/api/news/items) is auth-
   * gated, so its exact vendor cannot be read - but the four wires in the screenshots are the
   * giveaway. Each row is noVoice: a release every half minute is a ticker, not a script. */
  { id: 'prnewswire', name: 'PR Newswire', kind: 'rss', url: 'https://www.prnewswire.com/rss/news-releases-list.rss',
    home: 'https://www.prnewswire.com', cats: ['stocks'], every: 60, noVoice: true, gate: 'market',
    note: "Their public RSS, answering fresh. The corporate-release wire the friend's terminal runs on - gated to releases a trader acts on; ticker rows, never read aloud." },
  { id: 'globenewswire', name: 'GlobeNewswire', kind: 'rss', url: 'https://www.globenewswire.com/RssFeed/1352/rss',
    home: 'https://www.globenewswire.com', cats: ['stocks'], every: 120, off: true, noVoice: true, gate: 'market',
    note: 'Their RSS answers 000 from this box today, IPv4 and v6. On the day it answers.' },
  { id: 'accessnewswire', name: 'ACCESS Newswire', kind: 'rss', url: 'https://www.accessnewswire.com/rss',
    home: 'https://www.accessnewswire.com', cats: ['stocks'], every: 120, off: true, noVoice: true, gate: 'market',
    note: 'No RSS route answers (404 on every known path). On the day one appears.' },
  { id: 'businesswire', name: 'Business Wire', kind: 'rss', url: 'https://www.businesswire.com/rss/home.rss',
    home: 'https://www.businesswire.com', cats: ['stocks'], every: 120, off: true, noVoice: true, gate: 'market',
    note: 'Business Wire retired its public RSS (403). The terminals that carry it read a paid vendor.' },

  /* THE INSTITUTIONAL WIRES, added 2026-09-24 at the owner's ask ("i need the actual source"):
   * SEC EDGAR'S OWN ATOM FEED is the fastest corporate news that exists - the 8-K IS the event,
   * and it lands here the second EDGAR accepts it. Polled every 15 seconds with the User-Agent
   * SEC requires; every filing whose company maps to a chartable ticker becomes a ticker row,
   * silent on the desk (the headline is a form number, not a sentence) and first on the tape. */
  { id: 'edgar', name: 'SEC EDGAR 8-K', kind: 'edgar',
    url: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&count=40&output=atom',
    home: 'https://www.sec.gov', cats: ['stocks'], every: 15, noVoice: true, gate: 'news', ua: SEC_UA,
    note: 'EDGAR itself, every 15 seconds: the material-event filings the moment they clear, ticker attached. Ticker rows; the voice leaves 8-Ks to the wires that translate them.' },
  /* POLYGON IS THE BACKBONE, and it is the one row here that needs a key: POLYGON_API_KEY in the
     service environment turns it on (paid tier for real-time). It aggregates the ticker-tagged
     wires - Business Wire, GlobeNewswire, PR Newswire among them - which is how the terminals
     that carry those wires carry them. Until the key lands, the row stays off, honestly. */
  { id: 'polygon', name: 'Polygon wire', kind: 'polygon',
    url: 'https://api.polygon.io/v2/reference/news?limit=50&order=desc&sort=published_utc',
    home: 'https://polygon.io', cats: ['stocks', 'crypto'], every: 15, off: true,
    note: 'Ticker-tagged wire aggregation, real-time on their paid tier. On the moment POLYGON_API_KEY is set on the service.' },

  { id: 'benzinga', name: 'Benzinga', kind: 'rss', url: 'https://www.benzinga.com/feed',
    home: 'https://www.benzinga.com', cats: ['stocks'], every: 60,
    note: 'Benzinga Lightning is a paid squawk with no public endpoint; this is their open newsroom feed.', off: true },
  { id: 'yahoo-finance', name: 'Yahoo Finance', kind: 'rss', url: 'https://finance.yahoo.com/news/rssindex',
    home: 'https://finance.yahoo.com', cats: ['stocks'], every: 90, off: true,
    note: 'Off by default: Shopping copy and listicles down the same pipe as market news. Turn it on here if you want it.' },
  { id: 'investing', name: 'Investing.com', kind: 'rss', url: 'https://www.investing.com/rss/news.rss',
    home: 'https://www.investing.com', cats: ['stocks'], every: 90, off: true,
    note: 'Off by default: Aggregated wire copy that arrives here through better sources first. Turn it on here if you want it.' },
  { id: 'forexlive', beat: true, name: 'ForexLive', kind: 'rss', url: 'https://www.forexlive.com/feed/news',
    home: 'https://www.forexlive.com', cats: ['macro'], every: 60,
    off: true, note: 'Off: not on the source list he settled on.' },
  /* Two he asked for by name, both reachable without a vendor and neither carried by the tool we
     are measured against: "if we could add Axios and Jim Cramer, that would also be good - they
     don't have that". Cramer is CNBC's own Mad Money feed rather than his account, which is both
     self-reliant and the same copy: the show publishes daily on weekdays, so a Sunday reading of
     forty hours old is Friday's episode rather than a dead feed. */
  { id: 'axios', name: 'Axios', kind: 'rss', url: 'https://api.axios.com/feed/',
    home: 'https://www.axios.com', cats: ['macro', 'world'], every: 120, marketsOnly: true },
  { id: 'cramer', name: 'Jim Cramer', kind: 'rss', url: 'https://www.cnbc.com/id/15838459/device/rss/rss.html',
    home: 'https://www.cnbc.com/mad-money', cats: ['stocks'], every: 300,
    off: true,
    note: 'Off: not on the source list he settled on. CNBC Mad Money - the show carries the same calls.' },
  { id: 'wsj', name: 'Wall Street Journal', kind: 'rss', url: 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews',
    home: 'https://www.wsj.com', cats: ['macro'], every: 120,
    note: 'Their markets feed answers with items days old; this is the world desk, which is current.', marketsOnly: true },
  { id: 'fortune', name: 'Fortune', kind: 'rss', url: 'https://fortune.com/feed/fortune-feeds/?id=3230629',
    home: 'https://fortune.com', cats: ['stocks'], every: 180, marketsOnly: true },
  { id: 'ft', name: 'Financial Times', kind: 'rss', url: 'https://www.ft.com/rss/home',
    home: 'https://www.ft.com', cats: ['macro'], every: 180 },
  { id: 'seekingalpha', name: 'Seeking Alpha', kind: 'rss', url: 'https://seekingalpha.com/market_currents.xml',
    home: 'https://seekingalpha.com', cats: ['stocks'], every: 90, off: true,
    note: 'Off by default: Analysis and screens rather than headlines.' },
  /* TWO ZEROHEDGES, AND THE FEED IS THE WRONG ONE.
   *
   * Their RSS is the blog: essays, several paragraphs each, filed a few times an hour. Their X
   * account is a terminal - "*BRASKEM FILES FOR OUT-OF-COURT RESTRUCTURING, LOCAL MEDIA SAYS" -
   * and that is the half a trading feed wants. Measured 2026-08-24: the account's newest post was
   * four minutes old against the blog's latest essay, and the owner spotted the difference in a
   * competitor's feed before this did.
   *
   * The blog stays in the registry, off, because it is a real source and somebody may want it. */
  /* ------------------------------------------- from the reference tool's own list
   *
   * He sent a screenshot of a competitor's source panel and asked for the same sources. These are
   * the ones that turned out to have a feed this install can read, fetched and parsed here on
   * 2026-08-24 before being written down - which is the rule at the top of this file.
   *
   * WHAT DID NOT MAKE IT, and why, because a list that quietly drops four of a man's nine requests
   * is worse than one that says so:
   *
   *   Barron's        No free feed. `barrons.com/feed/rssheadlines` answers 403, and the Dow Jones
   *                   feed usually passed off as Barron's is WSJ - all sixty-three links in it
   *                   point at wsj.com, and this feed already carries WSJ under its own name.
   *   Trump Truth     trumpstruth.org publishes, but its titles are literally "[No Title]" and the
   *                   post is in the description, half of them a bare link to somewhere else. It
   *                   needs a reader of its own to be worth a row rather than noise.
   *   Business Insider  Their markets feed answers, twenty hours stale, and opens on "ROSEN, TOP
   *                   RANKED GLOBAL COUNSEL, Encourages FLOW Cryptocurrency Investors" - a legal
   *                   press release. It is a PR wire wearing a newsroom's name.
   *   SolidIntel, TradFi, Zoomer   X accounts, and the X budget is spent - see X_DEFAULT_ON. They
   *                   can be added the day an account is freed or the quota is raised.
   */
  /* BARRON'S AND BUSINESS INSIDER, THROUGH GOOGLE NEWS, for the same reason Reuters and AP are.
   *
   * Barron's own feed answers 403, and the Dow Jones feed usually passed off as Barron's is WSJ -
   * all sixty-three links in it point at wsj.com, which this registry already carries under its own
   * name. Business Insider's markets feed does answer, twenty hours stale and opening on a legal
   * press release: a PR wire wearing a newsroom's name.
   *
   * The `site:` query is the publisher's own copy, and the row says the publisher's name because
   * the publisher wrote it. The link goes through Google's redirect, which is what that feed
   * publishes and what the Reuters and AP rows have always done. */
  { id: 'barrons', name: "Barron's", kind: 'gnews', url: gnews('barrons.com'),
    home: 'https://www.barrons.com', cats: ['stocks'], every: 180, marketsOnly: true,
    note: "Barron's own feed answers 403. This is their copy through Google News, which is the only free route that answers." },
  { id: 'businessinsider', name: 'Business Insider', kind: 'gnews', url: gnews('businessinsider.com'),
    home: 'https://www.businessinsider.com', cats: ['stocks'], every: 180, marketsOnly: true,
    note: 'Their own markets feed is a press-release wire and runs a day behind. This is their newsroom copy through Google News.' },
  { id: 'semafor', name: 'Semafor', kind: 'rss', url: 'https://www.semafor.com/rss.xml',
    home: 'https://www.semafor.com', cats: ['world'], every: 120, marketsOnly: true },
  { id: 'forbes', name: 'Forbes', kind: 'rss', url: 'https://www.forbes.com/business/feed/',
    home: 'https://www.forbes.com', cats: ['stocks'], every: 180, marketsOnly: true,
    note: 'Their business feed carries sport and lifestyle down the same pipe, so this one is kept to the stories that reach a market.' },
  /* THE SEMIS-AND-AI LANE, added 2026-09-24: the owner scalps Intel, AMD, Nvidia, Broadcom,
     Cerebras and the rest of the complex, and the general wires only carry the biggest
     headlines. MEASURED from this box the same day (registry law): all five answered fresh.
     Tom's Hardware is the volume row (20+ posts a day) and is noVoice - a gadget launch every
     hour would own the desk; the rest are low volume and read normally. */
  { id: 'tomshardware', name: "Tom's Hardware", kind: 'rss', url: 'https://www.tomshardware.com/feeds.xml',
    home: 'https://www.tomshardware.com', cats: ['stocks'], every: 120, noVoice: true, gate: 'news',
    note: 'Chips, GPUs, AI hardware - the highest-volume semis feed there is. Consumer noise (reviews, deals, builds) drops at the door; the voice stays off it.' },
  { id: 'hpcwire', name: 'HPCwire', kind: 'rss', url: 'https://www.hpcwire.com/feed/',
    home: 'https://www.hpcwire.com', cats: ['stocks'], every: 300,
    note: 'AI and supercomputing hardware, low volume.' },
  { id: 'servethehome', name: 'ServeTheHome', kind: 'rss', url: 'https://www.servethehome.com/feed/',
    home: 'https://www.servethehome.com', cats: ['stocks'], every: 480,
    note: 'Server and networking hardware - the AI data-center build-out beat.' },
  { id: 'morethanmoore', name: 'More Than Moore', kind: 'rss', url: 'https://morethanmoore.substack.com/feed',
    home: 'https://morethanmoore.substack.com', cats: ['stocks'], every: 480,
    note: 'Ian Cutress (ex-AnandTech) on CPUs, GPUs and foundries.' },
  { id: 'semianalysis', name: 'SemiAnalysis', kind: 'rss', url: 'https://semianalysis.substack.com/feed/',
    home: 'https://semianalysis.com', cats: ['stocks'], every: 600,
    note: "Dylan Patel's semiconductor research - a post is an event, not a wire item." },

  /* A research letter rather than a wire: it files a few times a month, at length. Polled at the
     slowest interval this registry allows, because anything faster is a request that finds the
     same post it found last time. */
  { id: 'citrini', name: 'Citrini Research', kind: 'rss', url: 'https://www.citriniresearch.com/feed',
    home: 'https://www.citriniresearch.com', cats: ['stocks'], every: 600,
    note: 'A research letter, not a wire - it publishes a few times a month.' },

  { id: 'zerohedge', name: 'ZeroHedge Blog', display: 'ZeroHedge', kind: 'rss', url: 'https://feeds.feedburner.com/zerohedge/feed',
    home: 'https://www.zerohedge.com', cats: ['macro'], every: 120, marketsOnly: true, off: true,
    note: 'Off by default: this is their long-form blog. Their X account carries the one-line market headlines and is on instead.' },

  /* ------------------------------------------------------------------ world */
  { id: 'bbc-world', beat: true, name: 'BBC World', kind: 'rss', url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    home: 'https://www.bbc.com/news', cats: ['world'], every: 180, off: true,
    note: 'Off by default: General news; the wires above carry the market-moving half. Turn it on here if you want it.' },
  { id: 'bbc-business', beat: true, name: 'BBC Business', kind: 'rss', url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    home: 'https://www.bbc.com/news/business', cats: ['macro'], every: 180, off: true },
  { id: 'aljazeera', beat: true, name: 'Al Jazeera', kind: 'rss', url: 'https://www.aljazeera.com/xml/rss/all.xml',
    home: 'https://www.aljazeera.com', cats: ['world'], every: 180,
    note: 'The geo wire: sanctions, strikes, summits. On at the owner ask for more geopolitics.' },
  { id: 'sec', beat: true, name: 'SEC Press', kind: 'rss', url: 'https://www.sec.gov/news/pressreleases.rss',
    home: 'https://www.sec.gov/news/pressreleases', cats: ['macro'], every: 300,
    off: true, note: 'Off: not on the source list he settled on.' },

  /* ----------------------------------------------------------------- crypto */
  { id: 'coindesk', beat: true, name: 'CoinDesk', kind: 'rss', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/?outputType=xml',
    home: 'https://www.coindesk.com', cats: ['crypto'], every: 90, off: true,
    note: 'Off by default: Overlaps The Block and Cointelegraph almost item for item. Turn it on here if you want it.' },
  { id: 'theblock', beat: true, name: 'The Block', kind: 'rss', url: 'https://www.theblock.co/rss.xml',
    home: 'https://www.theblock.co', cats: ['crypto'], every: 90,
    off: true, note: 'Off: not on the source list he settled on - see the note above about crypto coverage.' },
  { id: 'decrypt', beat: true, name: 'Decrypt', kind: 'rss', url: 'https://decrypt.co/feed',
    home: 'https://decrypt.co', cats: ['crypto'], every: 120, off: true,
    note: 'Off by default: Overlaps The Block and Cointelegraph on nearly every story.' },
  { id: 'cryptoslate', beat: true, name: 'CryptoSlate', kind: 'rss', url: 'https://cryptoslate.com/feed/',
    home: 'https://cryptoslate.com', cats: ['crypto'], every: 120, off: true },
  { id: 'beincrypto', beat: true, name: 'BeInCrypto', kind: 'rss', url: 'https://beincrypto.com/feed/',
    home: 'https://beincrypto.com', cats: ['crypto'], every: 120, off: true },
  { id: 'cryptopotato', beat: true, name: 'CryptoPotato', kind: 'rss', url: 'https://cryptopotato.com/feed/',
    home: 'https://cryptopotato.com', cats: ['crypto'], every: 120, off: true },
  { id: 'blockworks', beat: true, name: 'Blockworks', kind: 'rss', url: 'https://blockworks.co/feed',
    home: 'https://blockworks.co', cats: ['crypto'], every: 300, off: true,
    note: 'Answered on 2026-08-23 with a newest item 228 days old. Left here, off, in case they restart it.' },

  /* -------------------------------------------------------------- the squawk
   *
   * The accounts the owner named, read from TELEGRAM wherever they publish there. That is not a
   * preference, it is what works: X's public embed endpoint is quota'd per IP so tightly that a
   * poller cycling eight handles spends most of its life refused (measured 2026-08-23, from two
   * directions - curl succeeded while this server's own request was refused seconds later, and no
   * combination of headers changed it). Telegram serves the same posts as plain HTML with no key
   * and no quota, so the accounts that publish there are polled as hard as the fast wires.
   *
   * The three that do not are still here on the X adapter, polled slowly, with their health
   * printed in the settings panel. A source that is being refused says so. */
  { id: 'watcherguru', name: 'Watcher Guru', kind: 'tg', url: 'WatcherGuru',
    home: 'https://t.me/WatcherGuru', cats: ['crypto'], every: 60 },
  { id: 'walterbloomberg', name: 'Walter Bloomberg', kind: 'tg', url: 'walterbloomberg',
    home: 'https://t.me/walterbloomberg', cats: ['stocks'], every: 30 },
  /* Asked for by name. It overlaps First Squawk on the macro beat, which was the reason it was off
     - but the overlap is the point of a squawk lane: whichever files first is the row, and the
     title key in store.ts drops the other. It reads from Telegram, so it costs no X quota. */
  { id: 'financialjuice', name: 'FinancialJuice', kind: 'tg', url: 'financialjuice',
    home: 'https://t.me/financialjuice', cats: ['macro'], every: 30 },
  /* THE GEO LANE OFF THE QUOTA. OSINT's Telegram channel is a faithful mirror of the X account
     (verified live 2026-09-23: public, posting the same day), and geopolitics is exactly the beat
     where minutes matter and the X lane's budget-cycling costs the most. Read here every ninety
     seconds; the X row stays for the archive but comes off the default X budget. */
  { id: 'osint', beat: true, name: 'Open Source Intel (Telegram)', display: 'Open Source Intel', kind: 'tg', url: 'OSINT613',
    home: 'https://t.me/OSINT613', cats: ['world'], every: 30 },
  /* THE GROUND LANE, added 2026-09-25 at the owner's ask. Four OSINT channels he already reads for
     the Iran-US beat - war escalation, tanker movements, strikes, "small things that could be big
     later" - because that beat is an oil-and-inflation trade before it is anything else, and for
     semis that is the input he watches. Same public-page reader as OSINT, no quota; the fast-wire
     cadence (45s) is the "instant" - a post lands on the tape within one poll of the channel
     publishing it. The voice takes them only above the desk's impact floor, so the tracking
     chatter rides the tape and the strikes speak. */
  { id: 'mideastspectator', beat: true, name: 'Middle East Spectator (Telegram)', display: 'Middle East Spectator', kind: 'tg', url: 'Middle_East_Spectator',
    home: 'https://t.me/Middle_East_Spectator', cats: ['world'], every: 30 },
  { id: 'alibk3', beat: true, name: 'Alibk3 (Telegram)', display: 'Alibk3', kind: 'tg', url: 'Alibk3',
    home: 'https://t.me/Alibk3', cats: ['world'], every: 30 },
  { id: 'alfaqaar', beat: true, name: 'Alfaqaar (Telegram)', display: 'Alfaqaar', kind: 'tg', url: 'Alfaqaar313',
    home: 'https://t.me/Alfaqaar313', cats: ['world'], every: 30 },
  /* Files in Arabic: translated to English at ingest (translate.ts), so its rows tag, score and
     speak like any wire - and the voice reads them. A translation that fails keeps the original,
     which scores low and stays on the tape. */
  { id: 'iraninarabic', beat: true, name: 'Iran in Arabic (Telegram)', display: 'Iran in Arabic', kind: 'tg', url: 'IraninArabic',
    home: 'https://t.me/IraninArabic', cats: ['world'], every: 30 },
  /* TWO CHANNELS, ONE NAME, AND ONLY ONE OF THEM IS ALIVE. `KobeissiLetter` - the X handle, which
     is the obvious guess - is a Telegram channel that exists, parses cleanly and stopped posting
     in May 2024 after sixty-three messages. `thekobeissiletter` is the live one, posting through
     today. A dead channel is indistinguishable from a quiet one without looking at the newest
     timestamp, which is why the poller measures it and the settings panel prints it. */
  { id: 'kobeissi', name: 'The Kobeissi Letter (Telegram)', display: 'The Kobeissi Letter', kind: 'tg', url: 'thekobeissiletter',
    home: 'https://t.me/thekobeissiletter', cats: ['macro'], every: 120, off: true,
    note: 'Off: the X account is on instead, which is where these posts originate. This mirror costs no X quota if that ever needs turning around.' },
  { id: 'wublockchain', beat: true, name: 'Wu Blockchain', kind: 'tg', url: 'WuBlockchainEnglish',
    home: 'https://t.me/WuBlockchainEnglish', cats: ['crypto'], every: 120,
    off: true, note: 'Off: not on the source list he settled on - see the note above about crypto coverage.' },
  /* ---------------------------------------------------------- the odds
   *
   * KALSHI IS READ FROM ITS OWN EXCHANGE, not from its account. The owner asked for that account
   * because of what it posts - "our traders forecast Bitcoin hits X" - and that number is a price
   * on their public API minutes before it is a tweet. No key, no quota, and it arrives first.
   *
   * Polymarket comes with it because it is the venue the reference tool's own screenshot quotes
   * second-hand through Unusual Whales ("a 43% chance that Bitcoin hits $90,000"), and reading it
   * directly is both free and faster. See odds.ts for what turns a price into a headline. */
  { id: 'kalshi', name: 'Kalshi', kind: 'odds', url: 'kalshi',
    home: 'https://kalshi.com', cats: ['macro'], every: 300 },
  { id: 'polymarket', name: 'Polymarket', kind: 'odds', url: 'polymarket',
    home: 'https://polymarket.com', cats: ['macro'], every: 300, off: true,
    note: 'Off by default: Kalshi already carries the prediction-market lane. Turn it on here if you want it.' },

  /* THE WEEK'S SCHEDULE AS A SOURCE. High-impact prints in the currencies this desk trades, said
     once before and once as they land - see calendar.ts. Polled at ten minutes: the host is a
     Cloudflare-fronted JSON with a one-minute cache and a burst rule on top (measured 2026-09-23 -
     a second read within the minute 429s, the block lifting after quiet minutes), and the poller's
     own backoff covers anything stray. Ten minutes still puts four polls inside the 45-minute
     preview window, and the preview carries an absolute clock time, so it cannot go stale between
     polls. */
  { id: 'econcal', beat: true, name: 'Econ Calendar', kind: 'calendar', url: 'faireconomy',
    home: 'https://www.forexfactory.com/calendar', cats: ['macro'], every: 600 },

  /* ------------------------------------------------------------- listings
   *
   * Read from the exchanges themselves. A licensed aggregator carries these too, and this is the
   * corner of its coverage that is strictly better without one: no relay between the exchange
   * publishing and this feed printing it. A Korean listing is one of the sharpest moves in the
   * market and Upbit announces it on a board with no key on it. */
  { id: 'binance-listings', beat: true, name: 'Binance Listings', kind: 'exchange', url: 'binance',
    home: 'https://www.binance.com/en/support/announcement', cats: ['crypto'], every: 60,
    off: true, note: 'Off: not on the source list he settled on - see the note above about crypto coverage.' },
  { id: 'upbit-listings', beat: true, name: 'Upbit Listings', kind: 'exchange', url: 'upbit',
    home: 'https://upbit.com/service_center/notice', cats: ['crypto'], every: 60,
    off: true, note: 'Off: not on the source list he settled on - see the note above about crypto coverage.' },

  /* ------------------------------------------------------------------ X
   *
   * These rows are DARK UNTIL THIS INSTALL HAS AN X SESSION, and then they are the fastest sources
   * in the feed. See src/news/x.ts for what a session is and reference/NEWS-X.md for how to give
   * this install one; the poller turns them on by itself the moment one exists.
   *
   * Why they cannot simply be on. Without a session the only free route to X is the embed payload
   * behind the "put a tweet on your blog" widget, measured from two addresses on 2026-08-23 - this
   * machine and the production box. Its quota is per IP, so a burst refuses everything on the box;
   * and a polite cadence still returns a FROZEN snapshot for some handles, unusual_whales' timeline
   * coming back seven weeks old with no error at all. A source that is quietly seven weeks behind is
   * worse than one that is off, because a reader cannot tell it from a quiet account.
   *
   * With a session they are read the way x.com reads them: current, in order, forty posts a call,
   * on the account's own quota rather than on this box's address.
   *
   * FOUR OF THESE FIVE ALSO ARRIVE ON TELEGRAM, and that is deliberate rather than duplication. X
   * is where these accounts post FIRST and Telegram is a mirror that runs behind it, so both are
   * polled and whichever arrives first is the row - the other is dropped by the title key in
   * store.ts, the same rule that stops fifteen wires printing the same Reuters copy. The Telegram
   * rows stay because they are what keeps the squawk alive on a box with no session. */
  { id: 'firstsquawk', name: 'First Squawk', kind: 'x', url: 'FirstSquawk',
    home: 'https://x.com/FirstSquawk', cats: ['macro'], every: 60, off: true,
    note: 'Read from X, which needs a session on this install; it turns itself on when there is one. Without it, FinancialJuice and Walter Bloomberg carry the same macro squawk on Telegram. 60s: the one wire the owner wants sub-minute.' },
  { id: 'x-unusualwhales', beat: true, name: 'Unusual Whales (X)', display: 'Unusual Whales', kind: 'x', url: 'unusual_whales',
    home: 'https://x.com/unusual_whales', cats: ['stocks'], every: 300, off: true,
    note: 'Read from X, which needs a session on this install. Their Bluesky account is read without one and runs a few hours behind this.' },
  { id: 'x-kobeissi', name: 'The Kobeissi Letter (X)', display: 'The Kobeissi Letter', kind: 'x', url: 'KobeissiLetter',
    home: 'https://x.com/KobeissiLetter', cats: ['macro'], every: 360, off: true,
    note: 'Read from X, which needs a session on this install. Their Telegram channel carries the same posts and is read without one.' },
  { id: 'x-theinformation', beat: true, name: 'The Information', kind: 'x', url: 'theinformation',
    home: 'https://x.com/theinformation', cats: ['stocks'], every: 540, off: true,
    note: 'Read from X, which needs a session on this install. They have no public RSS.' },
  /* A COMMENTATOR RATHER THAN A WIRE, and carried differently because of it.
   *
   * @zephyr_z9 reads Nvidia's own benchmarks against what the silicon actually does - the post the
   * owner pointed at was "The Rubin will 10x Blackwell tokens. This isn't true. Nvidia always likes
   * to cherry-pick their benchmarks". That is worth a row on a day NVDA reports, and it is the
   * only source here that is one person with an opinion.
   *
   * So `marketsOnly`: the account also posts memory-timing detail and laughing emoji, and a story
   * from it has to reach an instrument before it enters the feed. A wire earns the benefit of the
   * doubt because a newsroom files news; a person on X files their afternoon. */
  { id: 'x-zerohedge', name: 'ZeroHedge', kind: 'x', url: 'zerohedge',
    home: 'https://x.com/zerohedge', cats: ['macro'], every: 240, off: true, marketsOnly: true,
    note: 'Read from X, which needs a session on this install. The one-line market headlines; their blog is a separate source and is off.' },
  /* Geopolitics rather than markets: troop movements, parliaments, what a minister just said. Filed
     under world, not kept to instruments - a trader reading the macro chip wants the Strait of
     Hormuz story whether or not the tagger found a barrel of oil in the sentence. It was also the
     THIRD account to carry "IRAN IS COMPLETELY COLLAPSING" within a few minutes, which is the
     repetition similar.ts exists to collapse. */
  { id: 'x-osint', beat: true, name: 'Open Source Intel (X)', display: 'Open Source Intel', kind: 'x', url: 'Osint613',
    home: 'https://x.com/Osint613', cats: ['world'], every: 360, off: true,
    note: 'Off even with a session: the Telegram channel mirrors this account (verified live 2026-09-23) and costs no X quota. Turn it on here if that mirror ever stops.' },
  /* Three more from his list, each read here before being written down. Solid Intel files market
     intelligence one line at a time ("INTEL: Strategy bought no Bitcoin last week"); Zoomer files
     the same shape in capitals ("[ ZOOMER ] JP MORGAN POSITIONING TO SECURE UNDERWRITER ROLE");
     tradfi is the quietest of the three - its newest post was forty-two hours old when measured,
     which is why it sits at the slowest interval rather than being polled like a squawk. */
  /* TRUTH SOCIAL, through the only free mirror that publishes a feed. It needs its own reader -
     see truth.ts - because thirty posts in a hundred have no title and twenty-two are nothing but a
     repost of a link. Measured 2026-08-24: a hundred items in, sixty-four rows out. */
  { id: 'trumptruth', name: 'Trump Truth', kind: 'truth', url: 'https://trumpstruth.org/feed',
    home: 'https://trumpstruth.org', cats: ['world'], every: 120, marketsOnly: true,
    note: 'His Truth Social posts through trumpstruth.org, the only free mirror with a feed. Kept to the posts that reach a market.' },
  { id: 'x-solidintel', name: 'Solid Intel', kind: 'x', url: 'solidintel_x',
    home: 'https://x.com/solidintel_x', cats: ['stocks'], every: 360, off: true,
    note: 'Off, 2026-09-25, the owner\u2019s call: retail-grade recaps of what faster handles already flashed. Re-enable by hand if it earns its slot back.' },
  { id: 'x-zoomer', name: 'Zoomer', kind: 'x', url: 'zoomerfied',
    home: 'https://x.com/zoomerfied', cats: ['stocks'], every: 360, off: true,
    note: 'Read from X, which needs a session on this install.' },
  { id: 'x-tradfi', name: 'TradFi', kind: 'x', url: 'tradfi',
    home: 'https://x.com/tradfi', cats: ['stocks'], every: 600, off: true,
    note: 'Read from X, which needs a session on this install. It posts in bursts - measured forty-two hours between posts - so it is polled at the slowest interval here.' },
  /* A person rather than a desk, and carried the way Zephyr is - `marketsOnly`, so a post has to
     reach an instrument before it becomes a row. Measured 2026-08-24: eleven original posts across
     seventy-four days, because most of his activity is replies and this reader drops those. What is
     left is a mixture of market commentary and remarks about nothing in particular, and the filter
     is what tells them apart. Polled at the slowest interval for the same reason: anything faster
     is a request that finds the post it found last time. */
  { id: 'x-shkreli', name: 'Martin Shkreli', kind: 'x', url: 'MartinShkreli',
    home: 'https://x.com/MartinShkreli', cats: ['stocks'], every: 600, off: true, marketsOnly: true,
    note: 'Read from X, which needs a session on this install. Carried only when a post names an instrument - most of what he files is not market news.' },
  /* THE CRYPTO HALF, back, and closer to what this site is for than what it replaced.
   *
   * Turning off The Block and the exchange listing boards left the Crypto chip with nothing of its
   * own - a gap flagged at the time. These two answer it better than a newsroom would, because they
   * are reading the same thing this application draws: "$BTC Huge sell wall at 80k level on Binance
   * spot orderbook", "chasing bids on the Binance perp orderbook", ETF net flows by the day.
   *
   * `beat`, so everything they file lands under Crypto whatever the tagger makes of it - these are
   * crypto desks and nothing else, which is exactly what `beat` is for. */
  { id: 'x-exitpump', beat: true, name: 'ExitPump', kind: 'x', url: 'exitpumpbtc',
    home: 'https://x.com/exitpumpbtc', cats: ['crypto'], every: 480, off: true,
    note: 'Read from X, which needs a session on this install. Bitcoin orderflow: walls, bids and where they sit.' },
  { id: 'x-lookonchain', beat: true, name: 'Lookonchain', kind: 'x', url: 'lookonchain',
    home: 'https://x.com/lookonchain', cats: ['crypto'], every: 360, off: true,
    note: 'Read from X, which needs a session on this install. On-chain flows: ETF net flows, treasuries, what the large wallets did.' },
  { id: 'x-zephyr', name: 'Zephyr', kind: 'x', url: 'zephyr_z9',
    home: 'https://x.com/zephyr_z9', cats: ['stocks'], every: 600, off: true, marketsOnly: true,
    note: 'Read from X, which needs a session on this install. Semiconductor and AI hardware analysis; carried only when a post names an instrument.' },
  /* THESE TWO STAY OFF EVEN WITH A SESSION, and the reason is the budget rather than the account.
   *
   * X allows fifty timeline reads a quarter of an hour and this install spends three fifths of them
   * (see xSpacingMs in x.ts). Three accounts fit inside that at a poll every two and a half minutes.
   * Five do not: they would sit at the ceiling, which is where a 429 comes from, and a 429 is what
   * gets an account looked at.
   *
   * So the two whose Telegram channels are FAITHFUL MIRRORS are read from Telegram, where the quota
   * is nobody's problem. Nothing is lost: WatcherGuru and walterbloomberg mirror within seconds and
   * are already polled every sixty seconds. Turn either on here if the mirror ever stops. */
  { id: 'x-watcherguru', beat: true, name: 'Watcher Guru (X)', display: 'Watcher Guru', kind: 'x', url: 'WatcherGuru',
    home: 'https://x.com/WatcherGuru', cats: ['crypto'], every: 150, off: true,
    note: 'Off even with a session: the Telegram channel mirrors this account within seconds and costs no X quota, which is better spent on the accounts that publish nowhere else.' },
  { id: 'x-deitaone', name: 'Walter Bloomberg (X)', display: 'Walter Bloomberg', kind: 'x', url: 'DeItaone',
    home: 'https://x.com/DeItaone', cats: ['stocks'], every: 150, off: true,
    note: 'Off even with a session: the Telegram channel mirrors this account and costs no X quota. Turn it on if that mirror ever stops.' },

  { id: 'x-aggr', name: 'Aggr News (X)', display: 'AGGR', kind: 'x', url: 'AggrNews',
    home: 'https://x.com/AggrNews', cats: ['crypto'], every: 300,
    note: 'Aggregated crypto wire, read from X. On by default at the owner\'s request.' },
  { id: 'x-treenews', name: 'Tree News (X)', display: 'Tree News', kind: 'x', url: 'treenews',
    home: 'https://x.com/treenews', cats: ['crypto'], every: 240, off: true,
    note: 'Off 2026-09-24 when the X lane was pruned to the breaking wires: each handle costs one read of the same account budget, and an aggregator is not first-eyes-on-the-wire. One click turns it back on.' },
];

/* WHICH X ACCOUNTS A SESSION TURNS ON, named rather than "everything on the X adapter".
 *
 * The list is short because the quota is: fifty timeline reads a quarter of an hour, three fifths
 * of them spent, which is thirty-two. These thirteen cost thirty-two, because each is polled at the rate it
 * actually posts rather than at one rate for all - the squawks every two and a half minutes, the
 * newsletters every four or five, the analyst every six. Adding one means slowing another, which
 * is the honest way to spend a fixed budget and the reason these numbers move when the list does.
 * They are the accounts that publish nowhere else this feed can reach; the two that mirror to
 * Telegram stay off, because that route costs nothing and arrives just as fast.
 *
 * An operator turning one of those on by hand still works. This is the DEFAULT, not a rule. */
export const X_DEFAULT_ON = [
  /* SIX HANDLES, pruned from seven on 2026-09-25: Solid Intel off at the owner's call ("a bit bs
     retail dumbo news") - it is a recap account, not first-eyes-on-the-wire, and its 360s slot
     was spending breaking budget on summaries of what the other handles had already flashed.
     The lane is single-file, one read every ~23 seconds whatever the list, so the CYCLE is
     23s x handles: seven was two-and-three-quarters of a minute, six is about two-eighteen.
     firstsquawk leads the queue, then zerohedge, kobeissi, unusualwhales, aggr, lookonchain.
     Every pruned row stays in the registry and turns on by hand; the honest next doubling is a
     second X session, which halves the cycle again whenever the owner brings one. */
  'firstsquawk', 'x-zerohedge', 'x-kobeissi',
  'x-unusualwhales', 'x-aggr', 'x-lookonchain',
];

/* THE CADENCE IS WEIGHTED, not even, as of 2026-09-24. The lane is one read every ~23 seconds
 * (39 of X's 50 per quarter hour) and the demand sum over the rows' own `every` values must
 * stay under that pace or the queue drifts late. First Squawk at 60s - the owner wants that
 * wire sub-minute - costs 15 of the 39; the rest stretch to 4-6 minutes so the whole sums to
 * ~83% of capacity. A second session halves everything the moment one exists. */

/* THE DESK'S BREAKING LANE: the sources whose flashes move a market inside a minute - the audio
 * squawk transcriptions and their X originals, the wires, the econ calendar, Trump's Truth (his
 * posts ARE macro events) and the two fast crypto wires. When the desk lane is "breaking",
 * everything else is TICKER-ONLY: Tom's Hardware reviews and a feature in Axios still show in
 * the feed, they just never interrupt the room. */
export const VOICE_WIRES = new Set([
  'firstsquawk', 'walterbloomberg', 'financialjuice', 'osint',
  'mideastspectator', 'alibk3', 'alfaqaar', 'iraninarabic',
  'x-zerohedge', 'x-kobeissi', 'x-aggr', 'x-unusualwhales', 'x-lookonchain',
  'reuters', 'ap', 'bloomberg', 'bloomberg-econ', 'bloomberg-tech', 'cnbc', 'benzinga',
  'forexlive', 'investing', 'econcal', 'trumptruth', 'coindesk', 'theblock', 'polygon',
]);

/* WHEN TWO SOURCES CARRY THE SAME LINE, WHICH ONE THE FEED KEEPS.
 *
 * The squawk lane is four accounts watching one screen, so the same event arrives two or three
 * times in the same minute in different words - see similar.ts for how that is recognised. Once it
 * is, something has to choose, and "whichever arrived first" is the wrong answer: it hands the row
 * to whoever is polled most often rather than to whoever writes it best.
 *
 * The owner picked First Squawk over FinancialJuice by name. The rest of the order follows the same
 * logic - the accounts that write a headline rather than a summary, then the wires, then everything
 * else. A source not named here sits at the back, which is right: the ranked ones are the ones that
 * actually collide.
 */
export const SOURCE_RANK: Record<string, number> = {
  firstsquawk: 1,
  'x-zerohedge': 2,
  walterbloomberg: 3,
  'x-deitaone': 3,
  financialjuice: 4,
  watcherguru: 5,
  'x-watcherguru': 5,
  'x-kobeissi': 6,
  kobeissi: 6,
  'x-unusualwhales': 7,
  wublockchain: 8,
  bloomberg: 10,
  reuters: 11,
  cnbc: 12,
  ft: 12,
};

/** Lower is preferred. Anything unranked sits behind everything ranked. */
export const rankOf = (id: string): number => SOURCE_RANK[id] ?? 50;

export const BY_ID = new Map(SOURCES.map((s) => [s.id, s]));

/** Sources that poll unless the operator turned them off. */
export const DEFAULT_ON = SOURCES.filter((s) => !s.off).map((s) => s.id);

/** Where a source's mark is downloaded from. X accounts carry no favicon; their avatar arrives
 *  with their posts and is stored the first time it is seen (see marks.ts). */
export function faviconUrl(s: Source): string | null {
  /* An account's mark is its own avatar, which arrives with its posts - see marks.ts. t.me's
     favicon is Telegram's logo, which would make five different channels one identical picture. */
  if (s.kind === 'x' || s.kind === 'tg') return null;
  try {
    const host = new URL(s.home).hostname;
    /* Google's favicon service rather than each site's own /favicon.ico: half of these publish an
       .ico that is a 16px bitmap from 2011, and the service returns a clean 64px PNG for all of
       them. One request per source, once, then it lives on disk. */
    return `https://www.google.com/s2/favicons?sz=64&domain=${host}`;
  } catch { return null; }
}

/* ------------------------------------------------------------------- rubbish
 *
 * Two of these wires pay their bills with listicles. Benzinga's open feed files "Best Stocks Under
 * $5" and "Top Financial Stocks for the Week" every morning; Yahoo runs shopping copy through the
 * same pipe as market news. None of it is news and all of it would sit at the top of the feed,
 * because it is published on a schedule that never sleeps.
 *
 * A drop rule is deliberately narrow and deliberately visible: it matches a HEADLINE SHAPE, not a
 * subject. "Best Stocks Under $5" goes; "Best Buy cuts guidance" stays, because the rule requires
 * the plural class noun at the end of the phrase. Anything broader would silently eat real
 * stories, which is the worse failure - a missing headline cannot be noticed.
 *
 * The "price prediction" rule was added from production on the first day: Benzinga's open feed
 * filed eleven consecutive "Toncoin (TON) Price Prediction 2025, 2026, 2027-2030" rows, which took
 * the top of the feed and read as a broken product. No wire writes that phrase about a real
 * story.
 */
export const JUNK: RegExp[] = [
  /^(the\s+)?(best|top)\b[^.?!]{0,60}\b(stocks|etfs|funds|coins|cryptos|brokers|picks)\b/i,
  /\b(horoscope|coupon|black friday|prime day|gift guide|deals? of the (day|week))\b/i,
  /\b(sponsored|press release|advertorial|partner content)\b/i,
  /^(zacks|motley fool)\b/i,
  /\bprice prediction\b/i,
  /\b(forecast|prediction)s?:?\s*20[2-9][0-9]\s*,/i,
  /\bshould you (buy|sell)\b.*\?$/i,
  /^opinion\s*[|:]/i,
  /* NOT "box office": "Sony beats on box office revenue guidance" is an earnings headline, and
     a rule that eats it is worse than the row it was written for - which the marketsOnly
     filter on the wide wires drops anyway, because a Spider-Man story tags no instrument. */
  /\b(red carpet|film festival|grammy award|the oscars|super bowl halftime)\b/i,

  /* THE ENTERTAINMENT REVIEW WEARS A BRAND NAME AS CAMOUFLAGE: "'Brothers' Review: ... Charming
     Apple TV Comedy" tagged AAPL off the word Apple and walked straight through marketsOnly, which
     only asks that a story touch an instrument. A review has no event behind it - no earnings, no
     launch, no guidance - so the pill is a false friend and the row is noise however it tags. The
     grammar is the QUOTED TITLE beside "review" or a recap/trailer colon, which the review desks
     always write and a markets desk never does: "Fed's review of bank oversight" carries no quoted
     title and survives. */
  /[‘“"'][^‘“”"']{1,80}[’”"']\s+review\b/i,
  /\breview\s*[:\-]\s*[‘“"'][^‘“”"']{1,80}[’”"']/i,
  /\b(recap|premiere|finale|trailer)\s*[:\-]\s*[‘“"']/i,

  /* AN ACCOUNT ADVERTISING ITSELF IS NOT NEWS, and this arrived with the X sources: the first
     thing Watcher Guru's timeline filed was "We're on Telegram, follow us for 24/7 news alerts",
     and Unusual Whales' was "We have just launched a free trial of the Unusual Whales API". Both
     are the account talking about the account. A wire never does this; an account does it daily.

     FIRST PERSON PLURAL IS THE TEST, not the subject. "We have launched", "we're on Telegram",
     "our new dashboard" - the rule needs the speaker to be the publisher, which is why it is
     anchored at the start of the line. "Nvidia says we are in the early innings" survives, and
     so does anything quoting somebody: the pattern would have to begin the headline. */
  /^(we|our)\b[^.!?]{0,70}\b(launch(ed|ing)?|introduc(e|ed|ing)|announc(e|ed|ing) (our|the launch)|now available|free trial|sign up|subscribe|follow us|join (us|our)|are on telegram|discount|promo|giveaway)\b/i,
  /^(introducing|announcing)\b.{0,40}\b(our|the new)\b/i,

  /* SPORT AND SHOWBIZ ARE NOT THE DESK. The world wires file Tyson v Whoever and the Oscar
     race, and every one of them reads as noise on a trading feed - the owner's "not breaking
     stuff". Narrow to the unmistakable: league and fight names, award season, celebrity paste.
     EACH RULE STANDS DOWN when market words are present, because "Sony beats on box office
     revenue guidance" is a real headline about a real stock - the stand-down shape is the
     obituary rule's, borrowed verbatim. */
  /(?![\s\S]*\b(beats?|miss(es|ed)?|tops?|shares?|stock|stocks|revenue|earnings|guidance|profit|sales|forecast|jumps?|falls?|rises?|sinks?)\b)[\s\S]*\b(tyson fury|ufc|wwe|nfl|nba|mlb|nhl|nascar|formula one|premier league|la liga|serie a|bundesliga|champions league|super bowl|the olympics?|wimbledon)\b/i,
  /(?![\s\S]*\b(beats?|miss(es|ed)?|tops?|shares?|stock|stocks|revenue|earnings|guidance|profit|sales|forecast|jumps?|falls?|rises?|sinks?)\b)[\s\S]*\b(box office|the oscars?|grammys?|the emmys?|film festival|kardashian|reality show|celebrity)\b/i,

  /* AN OBITUARY IS NOT MARKET NEWS. The Reuters world desk files a few a day - "German billionaire
     Klaus-Michael Kuehne dies at age 89" - and they are the clearest case of a row that belongs to
     a newspaper rather than to a trading feed. It became visible the day the market-only default
     came off, because until then nothing without a ticker was on screen at all.
   *
   * NARROW ON PURPOSE, in two ways. It needs the AGE, so "Kuehne dies, three bidders circle" is
   * untouched. And it stands down entirely if the headline says what the death did to a price -
   * "dies at age 89, shares fall 4%" is the version a trader actually wants, and a rule that ate
   * that would be removing the story rather than the noise. */
  /^(?![\s\S]*\b(shares?|stock|stocks|bond|bonds|yield|merger|stake|shareholders)\b)[\s\S]*\bdies?\s+(?:at\s+)?aged?\s+\d+/i,

  /* A POST THAT IS ONLY A LINK IS NOT A HEADLINE.
   *
   * Walter Bloomberg files "https://t.co/HvQM9Q2zCt" and nothing else - an X post whose whole
   * content is an image, where the text is the media link the platform appends. In the feed that is
   * a row with nothing to read, which is worse than absent because it still takes a line and a
   * glance.
   *
   * `isReaction` does not catch it: that rule counts LETTERS and a t.co link has plenty. And
   * stripTrailingLink cannot help by design - it only removes a link with whitespace before it,
   * precisely so that a post which IS a link is not silently emptied into a blank headline. Its
   * own comment says such a row is "dropped elsewhere". This is elsewhere; it had never been
   * written.
   *
   * Anchored at BOTH ends, so a headline that merely ends in a link is untouched - that is most of
   * the squawk on X, and the link is the version a reader wants. */
  /^\s*(?:https?:\/\/\S+\s*)+$/i,
];

/* A REACTION IS NOT A HEADLINE.
 *
 * An account is a person as well as a publisher, and the person laughs at things: @zephyr_z9 filed
 * a post that is five crying-laughing faces and nothing else. A wire never does this, which is why
 * it arrived with the X sources and not before.
 *
 * TWO TESTS, both deliberately blunt, because the alternative eats real ones. A squawk line is
 * routinely short - "OPEC SAYS OUTPUT RISES" is twenty-two characters and is a complete headline -
 * so LENGTH alone must not decide. What decides is whether there are LETTERS in it at all, and how
 * many: a row with no letters is punctuation or emoji, and a row with fewer than six is a ticker
 * shouted at a chart rather than a story about one. */
const LETTERS = /\p{L}/gu;
export const isReaction = (title: string): boolean => {
  const letters = (title.match(LETTERS) ?? []).length;
  return letters < 6;
};

export const isJunk = (title: string): boolean => isReaction(title) || JUNK.some((re) => re.test(title));

/* A PRESS-RELEASE WIRE PASSES A KEEP GATE, not the drop gates above. The corporate wires file
 * hundreds of releases a day and the owner's verdict on the unfiltered firehose was "too much
 * noise, my head is getting fried - some of them are good". So a PR row only lands when it says
 * something a trader buys or sells on: money changing hands, a deal, an approval, a bankruptcy,
 * a listing, a corner-office exit, a guidance change. A WHITELIST on purpose - it will miss
 * real releases ("So-and-so expands in Europe") and that is the trade he asked for: the wire
 * is for the ten that matter in an hour, not the six hundred that do not. Only noVoice sources
 * (the PR wires) are held to this; journalists' feeds keep the ordinary gates. */
const MARKET_RELEASE = /(acquis|merger|merges with|buyback|repurchas|awarded .*contract|contract worth|multi-year (agreement|contract|deal) worth|\$\d|\bfda\b|\bclearance\b|\bapproval\b|\bearnings\b|financial results|quarterly (results|report|dividend)|revenue (growth|guidance|outlook)|(raises|cuts|updates|revises) (its )?(full-year )?(guidance|outlook|forecast)|\bdividend\b|public offering|priced (its|the) (offering|ipo)|chapter 11|bankruptcy|receivership|\bdelist|\buplist|listing on|\bsettlement\b|\blawsuit\b|\bsues\b|class action|investigat|short seller|\blayoff|workforce reduction|restructuring|reorganiz|(appoints|names) .*(chief (executive|financial|operating)|ceo|cfo|coo)|steps down as|resigns|clinical (trial|study)|phase (1|2|3|i|ii|iii) (trial|data|results)|\bpatent\b|breakthrough|\bfda clears|receives? fda)/i;

export const isMarketRelease = (title: string): boolean => MARKET_RELEASE.test(title);

/* CONSUMER NOISE: the hardware-press half of a semis feed - reviews, deals, build guides,
 * listicles. It is real journalism for a builder and pure static for a scalper, so the noVoice
 * hardware row (tomshardware) drops it at the door and keeps the launches, the supply-chain
 * lines and the earnings-adjacent pieces. */
const CONSUMER_NOISE = /\b(review|reviews|hands-on|unboxing|unboxed|deals?|discount|coupon|giveaway|how to|buying guide|build guide|pc build|gaming laptop|best budget|worth it|top \d+|specs compared|rumor round)\b/i;
export const isConsumerNoise = (title: string): boolean => CONSUMER_NOISE.test(title);

/* IMPACT TIERS for the desk. The owner, verbatim: "very strict quality or emergency type news
 * filters, or medium to high impact, but no low impact - if it can turn into something big, a
 * small news might be useful." So a headline is scored high / mid / low and the desk keeps the
 * first two by default:
 *
 *   HIGH  the event itself: prints, decisions, emergencies, attacks, halts, bankruptcies,
 *         hacks, enforcement, deals done. The words wires shout.
 *   MID   could become the event: guidance, hearings, a cabinet pick, a trial date, a launch
 *         from a company the tagger knows. Speak it on the fast wires, quietly.
 *   LOW   everything else - meetings about meetings, optimism, sport. Never spoken, whatever
 *         lane the desk is on; the ticker can carry it.
 */
const HIGH_IMPACT = /(breaking|urgent|just in|emergency|state of emergency|halt(ed|s|ing)?\b|trading halt|bankrupt|chapter \d+|default(ed|s)? on|receivership|missile(s)? (strike|attack|launched)|airstrike|air strike|drone (strike|attack)|strike[sd]? on|invad|declares? war|war (with|breaks)|nuclear|sanction|coup|earthquake|tsunami|hurricane|landfall|airspace closed|airspace closed|exploit(ed)?|hacked|hack|breach|stolen|drained|liquidat|sec (sues|charges)|cftc (sues|charges)|doj sues|charged with fraud|etf (approval|approved|launches)|approves? (spot )?(bitcoin|ethereum) etf|tariff|trade war|downgrade|upgraded|guidance (cut|raise)|cuts? (full.year )?(guidance|outlook)|raises (full.year )?(guidance|outlook)|acquisition|acquir|merger|takeover|buyout|buyback|repurchase|assassinat|explosion|shooting|direct hits?|rate (cut|hike|hold)|rate decision|cuts? rates? by|hikes? rates? by|interest.rate decision|\bcpi\b|\bnfp\b|nonfarm payrolls|\bgdp\b|\bpce\b|jobless claims|air defenses?|sirens? (sound|heard)|shot down|interceptors? launched|uavs?|drones? (strike|attack|activity|spotted|downed|infiltrat))/i;

const MID_IMPACT = /(\bfed\b|powell|ecb|lagarde|boj|boe|pboc|\bcpi\b|inflation|\bnfp\b|nonfarm|payrolls|\bgdp\b|jobless claims|unemployment|ppi|retail sales|consumer confidence|\bism\b|\bpmi\b|earnings|beats?|miss(es|ed)?|revenue|guidance|outlook|dividend|offering|insider|13d|13f|stake|price target|initiates coverage|upgrade|downgrade|approved|clearance|trial|fda|launch(es|ed)?|partnership|contract|outage|data breach|resign|steps down|layoff|restructuring|export (controls?|ban)|chip ban|blackwell|ryzen|cerebras)/i;

/* SPORT IS NOT THE DESK'S NEWS, and the scorer used to learn that the hard way. The tiers say
 * sport is low - "never spoken, whatever lane the desk is on" - but impactOf only ever knew
 * words, and sport WEARS the desk's words: a cup tie is "halted", a transfer saga is a
 * "takeover", a match report "strikes" and "misses", and the squawk wires prefix celebrity
 * sport with BREAKING and URGENT because that is how they prefix everything. That is how
 * Cristiano Ronaldo's football news got a voice on the strictest lane (2026-09-30, the owner:
 * "it said ronaldo football news yesterday and i had it on high settings"). So the desk names
 * the domain: a headline that is about sport is low whatever else it shouts. The ticker keeps
 * it; the voice never reads it. The word list is chosen so the market keeps its own spellings -
 * a port "strike on" stays high, "penalty" alone is a tariff word and only the shootout/kick
 * spellings are sport, and there is no bare "striker", which is a labour word before it is a
 * football one. */
const SPORT = /\b(football|soccer|premier league|la liga|serie a|bundesliga|ligue 1|champions league|europa league|world cup|goalkeeper|winger|midfielder|penalty (kick|shootout|spot)|own goal|free kick|corner kick|offside|var check|yellow card|red card|extra time|injury time|stoppage time|kick[- ]?off|nba|nfl|nhl|mlb|fifa|uefa|tennis|wimbledon|roland garros|grand slam|golf(er)?|boxing|heavyweight|olympics?|ronaldo|messi|mbappe|neymar|haaland)\b/i;

export type Impact = 'high' | 'mid' | 'low';
export const impactOf = (title: string): Impact => {
  /* The opinion desks are never the event, whatever the words inside say. */
  if (/^(opinion|analysis|commentary|breakingviews?|editorial)\b/i.test(title)) return 'low';
  /* Sport never is either - see SPORT above for why the domain check runs before the words. */
  if (SPORT.test(title)) return 'low';
  if (HIGH_IMPACT.test(title)) return 'high';
  if (MID_IMPACT.test(title)) return 'mid';
  return 'low';
};

/* TRANSCRIPTION TWINS. FinancialJuice and First Squawk are two transcriptions of the same audio
 * squawk feed (Walter Bloomberg rides the same wire), so one event arrives in the same minute
 * wearing each other's words - "RATES ON HOLD" vs "NO CHANGE TO RATES". For these pairs the
 * near-duplicate test runs relaxed: two shared significant words and half the shorter line,
 * instead of three and seven tenths. sameStory's vetoes still apply in full. */
const SQUAWK_TWINS = new Set(['financialjuice', 'firstsquawk', 'walterbloomberg']);
export const areTwinWires = (a: string, b: string): boolean =>
  a !== b && SQUAWK_TWINS.has(a) && SQUAWK_TWINS.has(b);

/* SHAPES THAT ARE ONLY NOISE WHEN THE LINE CARRIES NOTHING ELSE.
 *
 * "Theirs feels cleaner, can we filter out five or ten percent more." The rules above can be
 * decided from the words alone - an obituary is an obituary. These cannot, and measuring them
 * against 300 production rows is what showed why: a rule that drops Bloomberg's video segments
 * would have taken "How the World Adapted to the Strait of Hormuz Crisis (Video)", which carries
 * BRENT and WTI, and "Fed Should Not Hike Rates, JPMorgan AM Says (Video)", which carries gold and
 * the dollar. Four of the six it caught were market news. The shape is not the problem; the shape
 * with nothing behind it is.
 *
 * So every rule here stands down the moment the tagger finds an instrument or a real topic in the
 * headline - including `world`, which is what keeps the geopolitics he asked for. What is left is
 * the television listing, the ratings note on a bank nobody here can trade, the micro-cap result
 * in a currency this feed does not quote, and the property-supplement copy.
 *
 * Measured on that sample: these remove 8 rows of 300. Deliberately fewer than the ten percent
 * asked for - the rest of what looks like filler is real squawk that simply arrived without a
 * pill on it, and the answer to that was giving the tagger the words the wires use, not deleting
 * the rows. */
const THIN: RegExp[] = [
  /* A programme, not a story: "Horizons Middle East & Africa 8/25/2026 (Video)". */
  /\((video|podcast|audio)\)\s*$/i,
  /* A ratings action on an institution that is not in this dictionary and so cannot be traded
     from here. Signet Jewelers' 30-day catalyst watch at Citi is a real event for somebody; it is
     not an event for a feed whose whole purpose is instruments you can act on. */
  /\b(outlook (raised|revised|upgraded|downgraded|affirmed|changed)|catalyst watch|coverage initiated|initiated at (buy|hold|sell|neutral|overweight))\b/i,
  /* A result reported in a currency this feed does not quote, from a company it does not carry. */
  /\b(net (loss|profit|income)|revenue) of (RMB|IDR|VND|PHP|THB|TRY|NGN|PKR|BDT|KZT|UAH|RON|HUF)\b/i,
  /* The property supplement, the travel page and the theme park. */
  /\b(luxury rents?|hotel|resort|restaurant|theme park|direct flights?|new route|tourism|cruise)\b/i,
];

/**
 * Whether a story is one of the thin shapes AND carries nothing to redeem it.
 *
 * @param title    the headline
 * @param tagged   what the tagger made of it - `assets` it named, `derived` whether the headline
 *                 itself put it in a category rather than the source's own being stamped on
 */
export const isLowValue = (
  title: string,
  tagged: { assets: unknown[]; derived: boolean },
): boolean => !tagged.assets.length && !tagged.derived && THIN.some((re) => re.test(title));

/* What the client is told about a source. The poll URL stays here: a browser cannot fetch these
   anyway (the page is single-origin by policy), and a handle or a Google query string in a
   settings list is noise beside the name and the mark. */
export interface PublicSource {
  id: string;
  name: string;
  /** What a row says, where that differs from what the settings list says. */
  display: string;
  kind: SourceKind;
  home: string;
  cats: NewsCategory[];
  beat: boolean;
  every: number;
  polled: boolean;
  note: string | null;
}

export const publicSources = (): PublicSource[] => SOURCES.map((s) => ({
  id: s.id,
  name: s.name,
  display: s.display ?? s.name,
  kind: s.kind,
  home: s.home,
  cats: s.cats,
  beat: !!s.beat,
  every: s.every,
  polled: !s.off,
  note: s.note ?? null,
}));
