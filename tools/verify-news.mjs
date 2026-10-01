/* The news feed's own gate.
 *
 *   npx tsx tools/verify-news.mjs        (npm run verify:news, and part of npm run check)
 *
 * Three things are checked, and every one of them exists because it broke or nearly did.
 *
 * 1. THE TAGGER, against real headlines. Every fixture below is a line that actually came off one
 *    of these wires, with the instruments a trader would say it is about. This is the only part of
 *    the feed that can be wrong in a way that LOOKS right: a missing pill is invisible, and a wrong
 *    pill is a claim the product made. The false-positive fixtures matter as much as the rest -
 *    "the US IT sector is ON edge" must tag nothing at all.
 *
 * 2. THE DICTIONARY'S SHAPE. No two instruments may answer to the same name, no bare-token ticker
 *    may be an ordinary English word, and every symbol a topic points at must exist.
 *
 * 3. THE REGISTRY. Every source needs an adapter that knows its kind, a mark to download or an
 *    account to take one from, and a poll interval that is neither a hammer nor a nap.
 */
import { tag, tagFor, admits, titleKey } from '../src/news/tag.js';
import { ASSETS, BY_SYM, TOPICS, SAFE_TICKERS } from '../src/news/assets.js';
import { SOURCES, isJunk, isLowValue, publicSources, impactOf } from '../src/news/sources.js';
import { parseFeed, parseX, parseTelegram, decode, trimPublisher, stripLeadingFlags } from '../src/news/parse.js';
import { canonicalUrl } from '../src/news/store.js';
import { oddsTitle } from '../src/news/odds.js';

const fail = [];
const bad = (msg) => fail.push(msg);

/* ------------------------------------------------------------- 1. the tagger
 * `must` is what has to be tagged; `never` is what must not be. A fixture with an empty `must`
 * and no `never` asserts the story tags NOTHING, which is the hardest case to get right. */
const WIRE = { fallback: ['stocks'] };
const FIXTURES = [
  { t: 'Saudi Arabia is yet again being forced to overhaul how its oil gets to customers around the world', must: ['CL', 'BRENTOIL'] },
  { t: "Saudis Oil Logistics Roiled Again by Houthis' Red Sea Threat", must: ['CL', 'BRENTOIL'] },
  { t: 'Palantir has been on a tear this year. Two numbers signal investors should protect their gains', must: ['PLTR'] },
  { t: 'Alibaba announces $10.2bn share placement as Chinese companies expand AI investment', must: ['BABA'] },
  { t: "China's biggest oil refiner saw its first-half profit rise 12% from a year ago", must: ['CL', 'BRENTOIL'] },
  { t: 'U.S. Energy Chief Wright Says American Oil, Gas Output Hits Record High', must: ['CL', 'NATGAS'] },
  { t: "Japan's historic effort to prop up the yen may have had an unintended consequence for the carry trade", must: ['JPY'] },
  { t: "Takaichi's 2027 BOJ appointments loom over Japan's rate-hike path", must: ['JPY'] },
  { t: "Investors try to catch 'falling knife' with bets on risky funds during chip rout", must: ['SMH'] },
  { t: 'Nvidia is planning to use a $6 billion deal it struck this week to build open-weight AI models', must: ['NVDA'] },
  { t: 'Nvidia customers reportedly warned about AI-related price hikes', must: ['NVDA'] },
  { t: 'There is a 43% chance that Bitcoin hits $90,000 by December 31, 2026, per Polymarket.com', must: ['BTC'] },
  { t: "A historic stock selloff has driven South Korea's retail investors toward complex structured products", must: ['EWY'] },
  /* WHAT IS NOT TRADEABLE IS NOT TAGGED. Wells Fargo and Citigroup are not listed on Bybit,
     Binance or Hyperliquid, so the story about them carries no pill at all - which is the owner's
     rule, and worth a fixture because it looks like a regression from the outside. */
  { t: 'Wells Fargo and Citigroup have room to buy a big bank. These 5 regionals fit the bill', must: [] },
  { t: "The Treasury's bond-market intervention isn't working. So what comes next?", must: ['DXY'] },
  { t: 'Trump accuses Canada of charging tariffs on farmers for years', must: ['SP500'] },
  { t: 'Earnings Week Ahead: NVDA, MRVL, ZM, XPEV, and more', must: ['NVDA'] },
  { t: 'Bitcoin and ether ETFs draw $2.6 billion in strongest inflows since January', must: ['BTC', 'ETH'] },
  { t: 'Samsung and SK Hynix lift the Kospi as memory prices climb', must: ['SMSN', 'SKHX'] },
  { t: 'Solana cuts mainnet slot time to 350 milliseconds in first step toward faster finality', must: ['SOL'] },
  { t: 'Hyperliquid open interest hits a record as HYPE breaks out', must: ['HYPE'] },
  { t: 'Fed officials signal one more rate cut this year, minutes show', must: ['DXY', 'GOLD'] },
  { t: 'Israel strikes targets near the Strait of Hormuz as tankers reroute', must: ['CL', 'BRENTOIL'] },
  { t: 'Russia halts gas flows through the pipeline as Ukraine talks stall', must: ['NATGAS'] },
  { t: 'Gold tops $4,700 an ounce on haven demand', must: ['GOLD'] },
  { t: 'MicroStrategy adds 5,000 bitcoin, taking its stack past 700,000', must: ['MSTR', 'BTC'] },
  /* The ones that must tag NOTHING. Each is a sentence an over-eager matcher trips on. */
  { t: "I'm turning 70. Here's how I'm making this decade the richest of my retirement.", must: [] },
  { t: 'Dozens of co-ordinated arson attacks hit southern Thailand', must: [] },
  { t: 'The US IT sector is ON edge over ALL of it, say analysts', must: [] },
  { t: 'A GO decision is expected on the ARM of the new rover', never: ['GO'] },
  { t: 'Amazon rainforest deforestation slowed again last year', never: ['AMZN'] },
  { t: 'Apple orchards in Washington report a record harvest', never: ['AAPL'] },
];

for (const f of FIXTURES) {
  const got = tag(f.t, WIRE);
  const syms = got.assets.map((a) => a.sym);
  for (const m of f.must ?? []) {
    if (!syms.includes(m)) bad(`tagger: "${f.t.slice(0, 60)}..." should tag ${m}, tagged [${syms.join(',') || 'nothing'}]`);
  }
  for (const n of f.never ?? []) {
    if (syms.includes(n)) bad(`tagger: "${f.t.slice(0, 60)}..." must NOT tag ${n}`);
  }
  if (f.must && !f.must.length && !f.never && syms.length) {
    bad(`tagger: "${f.t.slice(0, 60)}..." should tag nothing, tagged [${syms.join(',')}]`);
  }
  if (!got.cats.length) bad(`tagger: "${f.t.slice(0, 40)}..." came out with no category`);
}

/* A source with a beat stamps every story; a broad wire only stamps the ones that said nothing. */
const beat = tag('Dozens of arson attacks hit southern Thailand', { always: ['crypto'] });
if (!beat.cats.includes('crypto')) bad('tagger: a beat source must stamp its category on every story');
const wire = tag('Bitcoin tops $100,000', { fallback: ['world'] });
if (wire.cats.includes('world')) bad('tagger: a fallback category must not be applied to a story that named its own subject');

/* Scores: what the headline SAID outranks what it implied, because the pills are drawn in that
   order and a story about Nvidia must not lead with the semiconductor basket. */
const scored = tag('Nvidia leads a chip stocks rally', WIRE);
if (scored.assets[0]?.sym !== 'NVDA') bad(`tagger: a named instrument must lead the pills, got ${scored.assets[0]?.sym}`);
if (!(scored.assets.find((a) => a.sym === 'SMH')?.score < 1)) bad('tagger: an implied instrument must score below a named one');

/* A WIDE WIRE IS ADMITTED ON EVIDENCE, NOT ON ITS OWN FALLBACK.
 *
 * This is the bug the rule shipped with: "reached a market" was tested against the categories
 * after the source's fallback had been applied, and the fallback is what a story gets when the
 * tagger found NOTHING - so every story from a fallback-stocks wire counted as a market story and
 * the filter admitted the lot, including a hundred thousand years of forest recovery. */
const wide = { cats: ['stocks'], marketsOnly: true };
const soft = tagFor(wide, "Earth's forests took 100,000 years to recover from the last collapse");
if (soft.derived) bad('marketsOnly: a story that named no market must not read as derived');
if (admits(wide, soft)) bad('marketsOnly: a wide wire must not admit a story that reached no market');
if (!soft.cats.length) bad('marketsOnly: a rejected story must still be filed somewhere');
const hard = tagFor(wide, 'Nvidia lifts the chip sector on AI capex guidance');
if (!hard.derived || !admits(wide, hard)) bad('marketsOnly: a story naming an instrument must be admitted');
const onBeat = tagFor({ beat: true, cats: ['crypto'] }, 'A quiet day on the desk');
if (!onBeat.cats.includes('crypto')) bad('tagFor: a beat source still stamps its category');

/* ---------------------------------------------------------- 2. the dictionary */
const seen = new Map();
for (const a of ASSETS) {
  if (seen.has(a.sym)) bad(`dictionary: ${a.sym} is defined twice`);
  seen.set(a.sym, a);
  for (const n of a.names ?? []) {
    if (n !== n.toLowerCase()) bad(`dictionary: ${a.sym} name "${n}" must be lower case`);
    if (n.length < 3) bad(`dictionary: ${a.sym} name "${n}" is too short to match safely`);
  }
}
const byName = new Map();
for (const a of ASSETS) {
  for (const n of a.names ?? []) {
    if (byName.has(n) && byName.get(n) !== a.sym) bad(`dictionary: "${n}" means both ${byName.get(n)} and ${a.sym}`);
    byName.set(n, a.sym);
  }
}
/* EVERY ASSET IS A MARKET. The owner's rule after the first live day: "the assets should be only
   assets that are available on Bybit, Binance and Hyperliquid". A pill with no market behind it is
   decoration, so the shape of that promise is checked here - the universe itself is checked
   against the live venues by tools/news-universe.mjs, which needs the network. */
for (const a of ASSETS) {
  if (!['hl', 'xyz', 'cex'].includes(a.venue)) bad(`dictionary: ${a.sym} has no venue`);
  if (!a.market) bad(`dictionary: ${a.sym} names no market`);
  if (a.venue === 'xyz' && !a.market.startsWith('xyz:')) bad(`dictionary: ${a.sym} is HIP-3 but its market is ${a.market}`);
  if (a.venue === 'hl' && a.market.includes(':')) bad(`dictionary: ${a.sym} is a perp; its market is just the coin`);
}

/* A bare token in caps is trusted only for these, so an English word among them is a bug that
   shows up as a pill on an unrelated story. */
const ENGLISH = new Set(['ALL', 'AND', 'ARE', 'BUT', 'CAN', 'FOR', 'GO', 'HAS', 'IT', 'ITS', 'NEW', 'NOW',
  'ON', 'ONE', 'OUT', 'SO', 'THE', 'TWO', 'WAR', 'WAS', 'WHO', 'YOU', 'AI', 'CEO', 'CPI', 'GDP', 'US', 'UK', 'EU', 'UN']);
for (const s of SAFE_TICKERS) {
  if (ENGLISH.has(s)) bad(`dictionary: ${s} is an ordinary word and cannot be a bare-token ticker`);
}
for (const t of TOPICS) {
  for (const s of t.syms) if (!BY_SYM.has(s)) bad(`topics: "${t.phrase}" points at unknown symbol ${s}`);
  if (t.phrase !== t.phrase.toLowerCase()) bad(`topics: "${t.phrase}" must be lower case`);
}

/* --------------------------------------------------------------- 3. the registry */
const ids = new Set();
for (const s of SOURCES) {
  if (ids.has(s.id)) bad(`sources: ${s.id} is listed twice`);
  ids.add(s.id);
  if (!/^[a-z0-9-]{2,32}$/.test(s.id)) bad(`sources: ${s.id} is not a usable id (it becomes a URL path)`);
  if (!['rss', 'gnews', 'x', 'tg', 'odds', 'exchange', 'bsky', 'truth', 'calendar', 'edgar', 'polygon'].includes(s.kind)) bad(`sources: ${s.id} has no adapter for kind ${s.kind}`);
  if (s.kind === 'exchange' && !['binance', 'upbit'].includes(s.url)) {
    bad(`sources: ${s.id} is an exchange source with no reader for "${s.url}"`);
  }
  if (s.kind === 'odds' && !['kalshi', 'polymarket'].includes(s.url)) {
    bad(`sources: ${s.id} is an odds source with no reader for "${s.url}"`);
  }
  if (s.kind === 'bsky' && !/^[a-z0-9.-]{4,64}$/.test(s.url)) bad(`sources: ${s.id} needs a bluesky handle`);
  if (['x', 'tg', 'odds', 'exchange'].includes(s.kind) && !/^[A-Za-z0-9_]{1,32}$/.test(s.url)) {
    bad(`sources: ${s.id} reads an account, so its url must be a bare handle`);
  }
  if (s.kind === 'rss' || s.kind === 'gnews' || s.kind === 'truth' || s.kind === 'edgar' || s.kind === 'polygon') {
    if (!/^https:\/\//.test(s.url)) bad(`sources: ${s.id} must be fetched over https`);
  }
  if (!/^https:\/\//.test(s.home)) bad(`sources: ${s.id} needs a home page, which is where its mark comes from`);
  if (!s.cats.length) bad(`sources: ${s.id} declares no category, so its stories can reach no filter`);
  /* THE 30-SECOND FLOOR applies to anonymous scrapes of free endpoints. EDGAR's feed is published
     for exactly this polling (SEC's fair-access rules ask for a declared User-Agent, which the
     registry carries on the row), and Polygon is a paid, keyed API - a 15-second poll of either is
     the design, not a hammer. Telegram's public channel pages are static CDN HTML with no
     published quota, asked with a conditional GET, and they carry the desk's VOICE - 21z.35 puts
     them on ten seconds because "delayed by 30 sec" was the squawk lane itself. */
  if (s.every < 30 && !['edgar', 'polygon', 'tg'].includes(s.kind)) bad(`sources: ${s.id} polls every ${s.every}s, which is hammering a free endpoint`);
  if (s.kind === 'tg' && s.every < 10) bad(`sources: ${s.id} polls Telegram every ${s.every}s - the voice lane's floor is ten`);
  if (s.kind === 'edgar' && !s.ua) bad(`sources: ${s.id} polls sec.gov without the User-Agent SEC requires`);
  /* Ten minutes is the ceiling for anything that can be polled properly. The X accounts sit
     exactly on it because their endpoint's quota does not allow more, which is a limit of the
     source rather than a choice about the news. */
  if (s.every > 600) bad(`sources: ${s.id} polls every ${s.every}s, which is slower than the news`);
}
if (publicSources().some((s) => 'url' in s)) bad('sources: the public list must not carry poll urls');

/* THE DESK'S IMPACT FLOORS, probed. High is the event itself, mid is what can become one, low is
   what the ticker can carry and the voice must never say. Each fixture is a real headline shape. */
const IMPACT = [
  { t: 'US CPI 3.1% VS 3.0% EXP', want: 'high' },
  { t: 'FED CUTS RATES BY 25BPS', want: 'high' },
  { t: 'NVDA HALTED, NEWS PENDING', want: 'high' },
  { t: 'MASSIVE EXPLOSION REPORTED NEAR THE PORT', want: 'high' },
  { t: 'AIR DEFENSES ACTIVATED OVER TEL AVIV', want: 'high' },
  { t: 'Sirens sounded in northern Israel', want: 'high' },
  { t: 'Satellite images show direct hits at Fahd base in Taif', want: 'high' },
  { t: 'Nvidia launches Blackwell Ultra at GTC', want: 'mid' },
  { t: 'TSMC says July revenue rose 26% year over year', want: 'mid' },
  { t: "China's Xi says the two councils will meet again soon", want: 'low' },
  { t: "Australia's ASX 200 slides 0.6% at the open", want: 'low' },
  { t: 'OPINION: Five books to read before earnings season', want: 'low' },
  /* SPORT IS LOW, AND THE WORDS SPORT WEARS DO NOT RESCUE IT. 2026-09-30: Ronaldo's football
     news was SPOKEN on the strict lane because the headline wore wire words. Each pair below
     keeps the market spelling scoring as it always did. */
  { t: 'BREAKING: RONALDO STRIKE SINKS AL-NASSR IN ADDED TIME', want: 'low' },
  { t: 'URGENT: CHAMPIONS LEAGUE TIE HALTED AFTER FLOODLIGHT FAILURE', want: 'low' },
  { t: 'MAN CITY TAKEOVER TALKS: RONALDO GROUP DENIES ANY DEAL', want: 'low' },
  { t: 'NBA STAR MISSES GAME 5 WITH A SPRAIN', want: 'low' },
  { t: 'PENALTY KICK AWARDED AFTER VAR CHECK, SCORED FROM THE SPOT', want: 'low' },
  { t: 'PORT STRIKE ON THE WEST COAST HALTS CONTAINER TRADE', want: 'high' },
  { t: 'US TO IMPOSE TARIFF PENALTY RATES ON STEEL IMPORTS', want: 'high' },
];
for (const f of IMPACT) {
  const got = impactOf(f.t);
  if (got !== f.want) bad(`impact: "${f.t}" scored ${got}, wanted ${f.want}`);
}

/* The junk rules must eat the listicles and nothing else. */
for (const t of ['Best Stocks Under $5', 'Top Financial Stocks for the Week', 'Best Energy Stocks',
  'Toncoin (TON) Price Prediction 2025, 2026, 2027-2030', 'Uniswap (UNI) Price Prediction: 2025, 2026, 2030',
  'Opinion | The Syria Disaster Washington Helped Create', 'Grammy Award nominations are out',
  /* An account advertising itself, which is what the X accounts file between headlines. Both of
     these are verbatim from the first timelines read on 2026-08-23. */
  "We're on Telegram, follow us for 24/7 news alerts.",
  'We have just launched a free trial of the Unusual Whales API. The Unusual Whales API is now open',
  'Introducing our new options flow dashboard',
  /* An obituary, verbatim from the Reuters world desk. */
  'German billionaire Klaus-Michael Kuehne dies at age 89',
  'Founder of the group dies aged 74',
  /* A reaction, verbatim from @zephyr_z9. An account is a person as well as a publisher. */
  '\u{1F923}\u{1F923}\u{1F923}\u{1F923}\u{1F923}', '!!!', '...', '\u{1F44F}',
  /* A post that is only a link, verbatim from Walter Bloomberg: an image post, where the text is
     the media link the platform appends. A row with nothing in it to read. */
  'https://t.co/HvQM9Q2zCt', '  https://example.com/a  ', 'https://a.co/x https://a.co/y']) {
  if (!isJunk(t)) bad(`junk: "${t}" should have been dropped`);
}
for (const t of ['Best Buy cuts guidance', 'Top executives leave Intel', 'Stocks rise as yields fall',
  'Goldman raises its 2026 oil price forecast', 'Fed officials predict two cuts in 2026',
  'Opinions divided on the Fed path', 'Sony beats on box office revenue guidance',
  /* The self-promotion rule must not eat a quote or a company doing something real. Each of these
     contains the words the rule looks for and is a headline a trader wants. */
  'Nvidia says we are in the early innings of the AI build-out',
  'OpenAI announces the launch of a new reasoning model',
  'Coinbase launches perpetual futures for US customers',
  'We Company files for bankruptcy',
  /* The version a trader wants survives, because it says what it did to the price. */
  'Kuehne dies at age 89, Kuehne+Nagel shares fall 4%',
  'Founder dies at age 81 as the stock hits a record',
  /* SHORT IS NOT THE SAME AS EMPTY. Every one of these is a complete headline a trader acts on,
     and the shortest is twenty-two characters. The rule counts LETTERS, not length. */
  'OPEC SAYS OUTPUT RISES', 'FED HOLDS', 'BOJ HIKES TO 1%', 'NVDA HALTED', 'US CPI 3.1% VS 3.0% EXP',
  /* ENDING in a link is not BEING one. Most of the squawk on X carries a link, and the rule is
     anchored at both ends so every one of these survives. */
  'OPEC says output rises https://t.co/abc123',
  'Fed holds rates steady - full statement https://reuters.com/x',
  'Watch: Bessent on the dollar https://t.co/aa https://t.co/bb']) {
  if (isJunk(t)) bad(`junk: "${t}" is a real headline and must not be dropped`);
}

/* ------------------------------------------------------------ 4. the readers */
const rss = parseFeed(`<rss><channel>
  <item><title><![CDATA[Oil &amp; gas output hits a record]]></title>
    <link>https://example.com/a?utm_source=feed</link><pubDate>Sat, 23 Aug 2026 09:00:00 GMT</pubDate>
    <description>&lt;p&gt;Body text&lt;/p&gt;</description><guid>abc</guid></item>
</channel></rss>`);
if (rss.length !== 1) bad('parse: one item in, one item out');
if (rss[0]?.title !== 'Oil & gas output hits a record') bad(`parse: entities must be decoded, got "${rss[0]?.title}"`);
if (rss[0]?.body !== 'Body text') bad(`parse: the body must come out as text, got "${rss[0]?.body}"`);
if (!Number.isFinite(rss[0]?.ts)) bad('parse: pubDate must parse');

const atom = parseFeed(`<feed><entry><title>Atom headline</title>
  <link rel="self" href="https://example.com/feed"/><link rel="alternate" href="https://example.com/story"/>
  <published>2026-08-23T09:00:00Z</published></entry></feed>`);
if (atom[0]?.url !== 'https://example.com/story') bad(`parse: an atom entry must use its alternate link, got "${atom[0]?.url}"`);

if (decode('&amp;#39;') !== "'") bad('parse: double-encoded entities must decode');
if (trimPublisher('Norway to give $9 billion - Reuters', 'Reuters') !== 'Norway to give $9 billion') {
  bad('parse: the publisher suffix google news appends must come off');
}
if (parseX('<html>no island here</html>').length) bad('parse: an X page with no payload must yield nothing, not throw');

const tg = parseTelegram(`<div class="tgme_widget_message js" data-post="Chan/12">
  <div class="tgme_widget_message_text js-message_text">*OPEC SAYS OUTPUT RISES<br/>second line (@Chan)</div>
  <time datetime="2026-08-23T12:31:06+00:00"></time></div>
  <meta property="og:image" content="https://cdn.telesco.pe/file/x.jpg">`, 'Chan');
if (tg.posts.length !== 1) bad(`parse: one telegram message in, one out, got ${tg.posts.length}`);
if (tg.posts[0]?.title !== 'OPEC SAYS OUTPUT RISES') {
  bad(`parse: a telegram headline is its FIRST line, without the leading star, got "${tg.posts[0]?.title}"`);
}
if (tg.posts[0]?.body !== 'OPEC SAYS OUTPUT RISES second line') {
  bad(`parse: the rest of a telegram post belongs in the body, got "${tg.posts[0]?.body}"`);
}
if (tg.posts[0]?.url !== 'https://t.me/Chan/12') bad('parse: a telegram post must link to itself');

/* The signature arrives as an anchor, so stripping tags leaves spaces inside the brackets. The
   tight pattern missed that and printed "( @WalterBloomberg )" on the end of every headline from
   that channel. */
const signed = parseTelegram(`<div class="tgme_widget_message js" data-post="C/1">
  <div class="tgme_widget_message_text js-message_text">IRAN OIL MINISTER SAYS X - STATE MEDIA<br/>(<a href="#">@WalterBloomberg</a>)</div>
  <time datetime="2026-08-23T12:31:06+00:00"></time></div>`, 'C');
const piped = parseTelegram(`<div class="tgme_widget_message js" data-post="C/3">
  <div class="tgme_widget_message_text js-message_text">Israel warns Hamas: Gaza strikes will escalate| FJ</div>
  <time datetime="2026-08-23T12:31:06+00:00"></time></div>`, 'C');
if (piped.posts[0]?.title !== 'Israel warns Hamas: Gaza strikes will escalate') {
  bad(`parse: a piped channel mark must come off, got "${piped.posts[0]?.title}"`);
}

if (signed.posts[0]?.title !== 'IRAN OIL MINISTER SAYS X - STATE MEDIA') {
  bad(`parse: a channel signature with spaces inside the brackets must come off, got "${signed.posts[0]?.title}"`);
}

/* A lead-in line is not a headline: "Key Events This Week:" says nothing on its own, and the
   first-line rule turned exactly that into a row. A colon, or a line too short to be a sentence,
   takes the next line with it. */
const leadIn = parseTelegram(`<div class="tgme_widget_message js" data-post="C/2">
  <div class="tgme_widget_message_text js-message_text">Key Events This Week:<br/>1. August CB Consumer Confidence - Tuesday<br/>2. July New Home Sales - Tuesday</div>
  <time datetime="2026-08-23T12:31:06+00:00"></time></div>`, 'C');
if (!/Key Events This Week: 1\. August CB Consumer Confidence/.test(leadIn.posts[0]?.title ?? '')) {
  bad(`parse: a lead-in line must take the next line with it, got "${leadIn.posts[0]?.title}"`);
}
if (!tg.avatar) bad('parse: the channel avatar is where a telegram source gets its mark');

/* FLAGS AT THE FRONT, verbatim from production. Windows draws no flag glyph, so these render as
   the letter pairs underneath them and the row reads like a typo. The country is in the sentence
   every time. A flag in the MIDDLE is left alone - there it is doing work. */
const FLAG_CASES = [
  ['JUST IN: \u{1F1FA}\u{1F1F8} \u{1F1EE}\u{1F1F7} Treasury Secretary Bessent says tomorrow US will launch',
    'JUST IN: Treasury Secretary Bessent says tomorrow US will launch'],
  ['JUST IN: \u{1F1E8}\u{1F1E6} \u{1F1FA}\u{1F1F8} Canada says it will match new US tariffs',
    'JUST IN: Canada says it will match new US tariffs'],
  ['\u{1F1FA}\u{1F1F8} Fed holds rates steady', 'Fed holds rates steady'],
  ['BREAKING: \u{1F1EF}\u{1F1F5} BOJ hikes to 1%', 'BREAKING: BOJ hikes to 1%'],
  /* Left alone: no flags, and a flag doing work mid-sentence. */
  ['Fed holds rates steady', 'Fed holds rates steady'],
  ['Tariffs on \u{1F1E8}\u{1F1F3} goods rise again', 'Tariffs on \u{1F1E8}\u{1F1F3} goods rise again'],
];
for (const [input, want] of FLAG_CASES) {
  const got = stripLeadingFlags(input);
  if (got !== want) bad(`flags: ${JSON.stringify(input.slice(0, 40))} became ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
}

if (canonicalUrl('https://x.com/a/b/?utm_source=rss&id=2#frag') !== 'https://x.com/a/b/?id=2') {
  bad(`store: tracking parameters must come off, got "${canonicalUrl('https://x.com/a/b/?utm_source=rss&id=2#frag')}"`);
}
if (titleKey('BREAKING: Oil jumps 3% - Reuters') !== titleKey('Oil jumps 3%')) {
  bad('store: the same wire copy through two publishers must share a title key');
}
if (titleKey('Bitcoin tops $100,000') === titleKey('Bitcoin tops $90,000')) {
  bad('store: two different headlines must not share a title key');
}

/* ------------------------------------------------------- 5. prediction markets
 * A market becomes a headline only when it MOVED, and the sentence has to read like one. */
if (oddsTitle('Fed cuts rates in December', 0.62, 0.54) !== 'Fed cuts rates in December: 62%, up 8 points') {
  bad(`odds: a moved market reads wrong - "${oddsTitle('Fed cuts rates in December', 0.62, 0.54)}"`);
}
if (oddsTitle('Bitcoin above $100k', 0.4, 0.41) !== 'Bitcoin above $100k: 40%, down 1 point') {
  bad(`odds: a one point move must be singular - "${oddsTitle('Bitcoin above $100k', 0.4, 0.41)}"`);
}
if (oddsTitle('Bitcoin above $100k', 0.4, null) !== 'Bitcoin above $100k: 40%') {
  bad('odds: with no previous price there is no move clause');
}
/* And it must survive the tagger, or a prediction-market row arrives with no pill under it. */
const oddsTagged = tag(oddsTitle('Will Bitcoin dip to $75,000 in August', 0.6, 0.69), { fallback: ['macro'] });
if (!oddsTagged.assets.some((a) => a.sym === 'BTC')) bad('odds: a bitcoin market must tag BTC');

/* --------------------------------------------------- the thin shapes, and what redeems them
 *
 * isLowValue exists because the shape alone cannot decide. Measured against production, a rule
 * that dropped Bloomberg's video segments would have taken the Strait of Hormuz one, which
 * carries BRENT and WTI. So both halves are held here: the shape with nothing behind it goes, and
 * the same shape carrying an instrument or a real topic - `world` included, which is what keeps
 * the geopolitics - stays. */
const thinDesk = { id: 'test', cats: ['world'] };
for (const [title, want] of [
  ['Machete Attacks Disrupt Congo Ebola Response (Video)', true],
  ['Horizons Middle East & Africa 8/25/2026 (Video)', true],
  ['S&P: Hamkorbank outlook upgraded to positive on strong asset quality', true],
  ['Signet Jewelers awarded upside-30-day catalyst watch at Citi', true],
  ['Hong Kong’s 2026 Luxury Rents to Rise 5% on Expat Wave, JLL Says', true],
  /* Redeemed by an instrument. */
  ['How the World Adapted to the Strait of Hormuz Crisis (Video)', false],
  ['Fed Should Not Hike Rates, JPMorgan AM Says (Video)', false],
  /* Redeemed by a world topic - the geopolitics must survive its own shape. */
  ['Israel Warns Hamas Over Gaza Kites and Balloons (Video)', false],
  /* Not a thin shape at all. */
  ['NASDAQ 100 INDEX FUTURES EXTEND GAIN TO 0.7%', false],
]) {
  const got = isLowValue(title, tagFor(thinDesk, title));
  if (got !== want) {
    bad(`isLowValue ${got ? 'dropped' : 'kept'} "${title.slice(0, 50)}" - expected the opposite`);
  }
}

/* ------------------------------------------------------ the phrases the wires actually file
 *
 * Every line below was read off production, untagged, in a sample of 300 - and the reference feed
 * this is measured against puts a pill on the same story. A headline with no instrument on it is
 * not wrong, but a feed of them looks unfinished, which is what "theirs feels cleaner" was.
 * The `never` half matters as much: "nasdaq" alone is in "Nasdaq-listed", which is about the
 * exchange and not the index. */
for (const [title, must, never] of [
  ['NASDAQ 100 INDEX FUTURES EXTEND GAIN TO 0.7%', ['XYZ100'], []],
  ['NASDAQ 100 FUTURES EXTEND GAINS, LAST UP 1%', ['XYZ100'], []],
  ['US STOCK INDEX FUTURES EXTEND GAINS FURTHER', ['SP500', 'XYZ100'], []],
  ['JACKSON HOLE COULD TRIGGER BIG MARKET MOVES', ['DXY', 'GOLD', 'SP500'], []],
  ['US JOBS COULD BEAT EXPECTATIONS - WOLFE SEES 65K PAYROLL GAIN', ['DXY', 'SP500'], []],
  ['Fed Should Not Hike Rates, JPMorgan AM Says', ['DXY', 'GOLD'], []],
  ['A Nasdaq-listed shell company changed its name', [], ['XYZ100']],
]) {
  const got = tag(title, { fallback: [] }).assets.map((a) => a.sym);
  for (const sym of must) {
    if (!got.includes(sym)) bad(`"${title.slice(0, 46)}" should tag ${sym}, tagged [${got.join(',')}]`);
  }
  for (const sym of never) {
    if (got.includes(sym)) bad(`"${title.slice(0, 46)}" must NOT tag ${sym}`);
  }
}

/* ------------------------------------------------- marketsOnly and beat are mutually exclusive
 *
 * `marketsOnly` asks whether the HEADLINE was about anything this feed carries, and admits a
 * matched `world` topic so real geopolitics survives - see tagFor. A `beat` source stamps its own
 * categories onto every row it files, so that question would always answer yes and the filter
 * would silently stop filtering. Nothing is both today; this is what keeps it that way. */
for (const s of SOURCES) {
  if (s.beat && s.marketsOnly) {
    bad(`${s.id} is both beat and marketsOnly - a beat source injects its categories, so marketsOnly would admit everything it files`);
  }
}

/* A matched world topic is admitted; a headline the tagger finds nothing in is not. Both halves,
   because this rule was widened deliberately and the half that still drops is the point of it. */
const worldDesk = { id: 'test', cats: ['world'], marketsOnly: true };
for (const [title, want] of [
  ['France, UK pledge stronger military support for Ukraine', true],
  ['Fully autonomous Russian drone kills three Ukrainians', true],
  ['Uganda and Burundi military officials visit Israel to discuss Gaza troop deployment', true],
  ['Haaland\u2019s haircut: Man City star chops off his locks for the new season', false],
  ['Enes Kanter Freedom and Royce White are not eligible for the WNBA draft', false],
  ['Shelley Fabares, Johnny Angel singer, has died', false],
]) {
  const got = admits(worldDesk, tagFor(worldDesk, title));
  if (got !== want) bad(`marketsOnly ${got ? 'admitted' : 'dropped'} "${title.slice(0, 52)}" - expected the opposite`);
}

if (fail.length) {
  console.log(`news: ${fail.length} problem(s)`);
  for (const f of fail) console.log('  ' + f);
  process.exitCode = 1;
} else {
  console.log(`news: ${FIXTURES.length} headline fixtures, ${ASSETS.length} instruments, `
    + `${TOPICS.length} topics, ${SOURCES.length} sources - all consistent`);
}
