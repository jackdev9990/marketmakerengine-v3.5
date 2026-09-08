/* AN ASSET'S OWN MARK, for any instrument a list can name.
 *
 * A watchlist of ten rows set in the same grey capitals is a wall of text: BTCUSD, BNBUSDT and
 * BTCUSDC differ by two characters and the eye has to read every one of them. Every desk tool
 * solves this the same way - the coin's own mark at the head of the row - and the mark is
 * recognised before the name is read, which is the entire job of the first column of a list
 * somebody GLANCES at rather than reads.
 *
 * NOTHING HERE IS DRAWN. The rule for this product is that artwork is the owner's or the venue's,
 * never invented, so this file is a downloader and a cache and holds no opinion about what a coin
 * looks like. Two sources:
 *
 *   1. COINCAP, `/assets/icons/btc@2x.png`. Symbol-keyed, small, and every mark is the project's
 *      own BADGE - the filled disc a coin is recognised by. It answers a clean 404 for a symbol it
 *      does not know, which is what the long tail of a 3,000-pair catalogue needs.
 *   2. HYPERLIQUID, `/coins/BTC.svg`, for everything CoinCap has never listed: HYPE, PURR, the
 *      HIP-3 markets, and whatever was listed this week. The venue's own art for the markets it
 *      trades, and the source the news feed already uses (src/news/logos.ts). A miss on that host
 *      answers 200 with the app's HTML shell, so the CONTENT decides here, never the status code.
 *
 * IN THAT ORDER, and the order is the whole quality of the column. Hyperliquid draws its marks for
 * its own surfaces - transparent grounds, several of them near-black or a single flat grey, because
 * they are set against a light panel there. On this panel ETH was a dark grey diamond and XRP a
 * grey smudge, both effectively invisible, while BTC and SOL beside them were perfect. A first
 * column where half the marks read and half do not is worse than one with no marks at all: the eye
 * stops trusting the column and starts reading the names again, which is the exact cost this was
 * built to remove.
 *
 * Cached on disk and served from this origin. Three reasons, and the third is the one that
 * matters: one local URL per asset instead of a row of requests to two other hosts; a list that
 * still draws when either host is slow; and no page on this site telling another company's server
 * who is looking at which coins.
 *
 * An asset with no art is NOT an error. The client draws the ticker's own initials in a box, which
 * is a real answer rather than a placeholder - DXY has no coin logo because it is not a coin.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tickers } from './tickers.js';

const DIR = join('data', 'logos');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/126.0.0.0 Safari/537.36';
/* A mark is a few kilobytes. Past this it is a photograph or a page, and neither belongs in a
   table cell - Hyperliquid carries a handful of hand-drawn SVGs well over a hundred kilobytes.
   RAISED to 400KB once the HIP-3 equities arrived: Meta's mark on that venue is a 372KB vector,
   which is neither a photograph nor a page - it is a detailed logo - and at 150KB the only stock
   on the list with a real mark available was drawing its initials instead. It is fetched once,
   cached on disk and served from this origin, so the size is paid one time rather than per row. */
const MAX = 400_000;
/* One asset at a time with a gap between, because this runs behind a list that can ask for forty
   names at once on its first paint. A watchlist is not a reason to open forty sockets to somebody
   else's CDN. */
const GAP_MS = 140;
/* A runaway guard, not a budget: the boot warm alone asks for four hundred, and a picker showing
   the whole catalogue behind it must not find the queue already full. */
const QUEUE_CAP = 1200;
/* THIS SITE IS PUBLIC, and `?syms=` is a list a stranger writes. Every name is already shaped like
   a ticker and the queue is one request every 140ms, so the worst case is slow rather than loud -
   but a caller feeding it fresh nonsense forever would have this process crawling two other hosts
   for the rest of its life. The whole tradeable universe here is 8,441 symbols across some 3,000
   assets, so a process that has tried this many has tried everything real. */
const LIFETIME_CAP = 6000;

export interface AssetLogo { bytes: Buffer; type: string }

const mem = new Map<string, AssetLogo>();
/* Asked for, and neither source had it. Held for the life of the process so a row that will never
   have art cannot become a request on every poll for the rest of the session. */
const missing = new Set<string>();
const queue: string[] = [];
/** Distinct assets this process has ever queued, against LIFETIME_CAP. */
const tried = new Set<string>();
let draining = false;
let scanned = false;

/** The picture kinds this cache stores, and how each one is recognised from its own first bytes. */
const KINDS: Array<{ ext: string; type: string; is: (b: Buffer) => boolean }> = [
  { ext: 'svg', type: 'image/svg+xml', is: (b) => b.toString('ascii', 0, 400).includes('<svg') },
  {
    ext: 'png',
    type: 'image/png',
    is: (b) => b.length > 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG',
  },
  /* CoinCap answers `image/png` and sends WEBP. The bytes are the truth: served back under the
     wrong content type, some browsers draw nothing and the column silently empties. */
  {
    ext: 'webp',
    type: 'image/webp',
    is: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  },
  { ext: 'jpg', type: 'image/jpeg', is: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 },
];

const kindOf = (b: Buffer): { ext: string; type: string } | null => KINDS.find((k) => k.is(b)) ?? null;

/* A HIP-3 MARKET IS NOT A COIN AND IT STILL HAS A PICTURE.
 *
 * Hyperliquid's builder dexes are namespaced - `xyz:SOXL`, `xyz:NVDA`, `xyz:GOLD` - and those
 * markets liquidate like any other, so the flow feed prints them beside BTC. The colon is the
 * whole problem: it is not a ticker character, so the check below rejected the name and every
 * equity, commodity and FX row in the feed sat as initials next to a column of coin marks.
 *
 * They are kept as their own key rather than collapsed to the bare symbol, because the bare
 * symbol is not unique - a coin called SOXL would file its art over the stock's. The venue names
 * the market; this files it under the name the venue gave it. */
const DEX_RE = /^([A-Z0-9]{1,8}):([A-Z0-9][A-Z0-9._-]{0,15})$/;

/** Upper case, and only what can also be a file name. Anything else is not an asset ticker. */
export const cleanBase = (s: string): string => {
  const up = String(s ?? '').toUpperCase();
  if (DEX_RE.test(up)) return up;
  return /^[A-Z0-9][A-Z0-9._-]{0,15}$/.test(up) ? up : '';
};

/* A COLON IS NOT A FILENAME. It is a stream separator on Windows and a nuisance on every other
   system, so the cache spells it `__` on disk and reads it back the same way. The key in memory
   and on the wire stays the venue's own `XYZ:SOXL`, which is the name the row asks for. */
const fileOf = (base: string): string => base.replace(':', '__');
const keyOfFile = (name: string): string => name.replace('__', ':');

/* THE NAME THE ART IS FILED UNDER IS NOT ALWAYS THE NAME THE VENUE TRADES.
 *
 * Perpetual venues rescale a cheap coin so its tick is usable - 1000PEPE, kBONK and 1MSHIB are one
 * coin quoted in bundles - and the art belongs to the coin, not to the bundle. XBT is BitMEX's
 * spelling of BTC, and a wrapped token is the same asset with a bridge in front of it. Without
 * this, several of the most-traded alt perps on any list would sit as initials while their spot
 * pair two rows below showed a logo. */
const ALIAS: Record<string, string> = {
  XBT: 'BTC', WBTC: 'BTC', CBBTC: 'BTC', WETH: 'ETH', STETH: 'ETH', WSTETH: 'ETH', WHYPE: 'HYPE',
  WSOL: 'SOL', WAVAX: 'AVAX',
};

/** The coin an instrument's base name refers to, which is what the art is filed under. */
export function coinOf(base: string): string {
  const b = cleanBase(base);
  if (!b) return '';
  /* A dex market is already the venue's own name for itself: nothing to rescale and nothing to
     alias, because 1000PEPE and WBTC are coin spellings and this is a stock. */
  if (DEX_RE.test(b)) return b;
  const scaled = b.replace(/^(1000+|1M|1B|K)(?=[A-Z]{2,})/, '');
  return ALIAS[scaled] ?? scaled;
}

/* WHEN THE RULE CHANGES, THE CACHE IS WRONG - and it is a cache, so it is allowed to be thrown
 * away rather than migrated.
 *
 * The art on disk was chosen by whatever rule was in force when it was fetched. The rule changed
 * when the venue became the first source for a coin it lists, so every mark already cached is the
 * index's answer to a question that is now asked differently - which is what left ADA wearing the
 * retired teal badge. Bumping this makes the next boot ignore what is on disk and re-fetch it at
 * the queue's own pace; the marks re-appear over a couple of minutes and the rows show initials
 * until they do. Nothing is deleted: the files are simply overwritten as their coins come round.
 */
const GENERATION = 3;
const GEN_FILE = join(DIR, 'generation.txt');

function cacheGeneration(): number {
  try { return Number(readFileSync(GEN_FILE, 'utf8').trim()) || 0; } catch { return 0; }
}

/* Everything already downloaded, read once at first use. The directory is read rather than four
   `existsSync` calls being tried per asset per request: a watchlist asks for its whole list every
   time a panel opens, and this is one small array either way. */
function scan(): void {
  if (scanned) return;
  scanned = true;
  if (cacheGeneration() !== GENERATION) {
    try {
      if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
      writeFileSync(GEN_FILE, `${GENERATION}\n`);
    } catch { /* read-only disk: this process re-fetches, the next one tries again */ }
    return;   // nothing on disk counts as held; every asked-for mark is fetched under the new rule
  }
  try {
    for (const f of readdirSync(DIR)) {
      const dot = f.lastIndexOf('.');
      if (dot <= 0) continue;
      const base = keyOfFile(f.slice(0, dot));
      const kind = KINDS.find((k) => k.ext === f.slice(dot + 1));
      if (!kind || mem.has(base)) continue;
      try {
        const bytes = readFileSync(join(DIR, f));
        if (kind.is(bytes)) mem.set(base, { bytes, type: kind.type });
      } catch { /* unreadable file: the asset has no art until it is fetched again */ }
    }
  } catch { /* no cache directory yet - the first download makes it */ }
}

/* ONE ASSET, ONE FILE.
 *
 * The cache is keyed by asset and the extension says what KIND the bytes are, so an asset that has
 * been answered by two sources over its life has two files - and scan() reads the directory in
 * name order, which means ADA.png beat the ADA.svg written beside it and the retired badge came
 * back from the dead on the next boot. Writing a mark clears whatever else was filed under that
 * asset: it is a cache of one picture per asset, and it should look like one on disk. */
function writeArt(base: string, bytes: Buffer, ext: string): void {
  try {
    if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
    for (const k of KINDS) {
      if (k.ext === ext) continue;
      const stale = join(DIR, `${fileOf(base)}.${k.ext}`);
      if (existsSync(stale)) rmSync(stale, { force: true });
    }
    writeFileSync(join(DIR, `${fileOf(base)}.${ext}`), bytes);
  } catch { /* read-only disk: the mark still serves out of memory for this session */ }
}

/** What the route serves. Null means the client draws the ticker's initials instead. */
export function assetLogo(base: string): AssetLogo | null {
  const b = cleanBase(base);
  if (!b) return null;
  scan();
  return mem.get(b) ?? null;
}

async function grab(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length && buf.length <= MAX ? buf : null;
  } catch {
    return null;
  }
}

/* IS THIS MARK LEGIBLE ON A NEAR-BLACK PANEL?
 *
 * The venue's own art is the CURRENT art - Hyperliquid redraws a market's mark when the project
 * does, and CoinCap does not: their ADA is the retired teal badge while Hyperliquid carries the
 * blue one the project uses today, which is what "the ADA logo isn't correct" meant.
 *
 * The reason CoinCap was asked first anyway is real too: Hyperliquid draws for a LIGHT surface, so
 * several of its marks are near-black or a single flat grey - ETH is a dark diamond, XRP a grey
 * smudge, NEAR a black N - and a first column where half the marks are invisible is worse than one
 * with no marks at all.
 *
 * So the choice is made by looking rather than by remembering: every colour an SVG names is read,
 * the brightest is measured against this product's own panel, and the venue's mark is taken when
 * it can actually be seen. Crude on purpose - a gradient stop, a fill, a stroke, all of them are
 * just colours in a file - and conservative: anything this cannot read falls back to the index.
 *
 * NOT for HIP-3 markets: those have one source, and a dark stock logo is still that stock's logo.
 */
/* SIX DIGITS FIRST. Written the other way round the three-digit branch matches the first half of
   every #0033AD and the mark is read as #003 - a colour nobody used, three times too dark. */
const HEX = /#([0-9a-f]{6}|[0-9a-f]{3})/gi;
/* The few colours these files name in words rather than in hex. Only the bright ones are worth
   listing: the question is whether ANY ink in the mark is far from the ground. */
const NAMED = ['white', 'silver', 'red', 'lime', 'yellow', 'cyan', 'aqua', 'magenta', 'fuchsia', 'orange', 'gold'];

/** The brightest CHANNEL in a #rgb / #rrggbb string, 0 (black) to 1. */
function peak(hex: string): number {
  const h = hex.length === 4
    ? hex.slice(1).split('').map((c) => parseInt(c + c, 16))
    : [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((c) => parseInt(c, 16));
  return Math.max(...h.map((v) => (v || 0) / 255));
}

/* CHANNEL, NOT LUMINANCE, and the difference is what decides ADA.
 *
 * Relative luminance models how bright a colour LOOKS, and it underrates saturated blues savagely:
 * Cardano's #0033AD scores 0.19 on it, below Ethereum's flat grey #8C8C8C at 0.55 - so a luminance
 * rule would have kept the retired teal badge this started with. Against a near-black ground what
 * matters is whether any channel is far enough from the ground to be seen at all, and that is the
 * peak channel.
 *
 * MEASURED over the twenty markets this feed prints most, each mark rendered at 30px on the
 * product's own panel and looked at:
 *
 *   unreadable   NEAR 0.00   ONDO 0.00   XRP 0.18   ETH 0.55
 *   readable     ADA 0.68   DOT 0.90   TIA 0.98   HYPE 0.99   and eleven more at 1.00
 *
 * The gap between 0.55 and 0.68 is where the threshold goes. NEAR and ONDO score zero because
 * their marks name no colour at all - currentColor, or an embedded raster - which is the same
 * answer for the same reason. */
const INK_FLOOR = 0.62;

function legibleOnDark(svg: Buffer): boolean {
  const text = svg.toString('utf8');
  let best = 0;
  for (const m of text.matchAll(HEX)) best = Math.max(best, peak(m[0]));
  if (best < 1) {
    for (const name of NAMED) {
      if (new RegExp(`(fill|stop-color|stroke)="${name}"`, 'i').test(text)) { best = 1; break; }
    }
  }
  /* A mark that names NO colour at all is currentColor or an embedded raster: unreadable here, so
     the index answers for it. */
  return best >= INK_FLOOR;
}

async function download(base: string): Promise<boolean> {
  const coin = coinOf(base);
  if (!coin) return false;
  const dex = DEX_RE.exec(coin);
  /* A HIP-3 market has ONE source and it is the venue that lists it. CoinCap is a coin index, so
     asking it for SOXL is at best a 404 and at worst somebody else's coin of the same name filed
     over a stock's mark. The dex prefix is lower case in the venue's own path (`xyz:SOXL`). */
  const tries = dex
    ? [
      `https://app.hyperliquid.xyz/coins/${encodeURIComponent(`${(dex[1] ?? '').toLowerCase()}:${dex[2] ?? ''}`)}.svg`,
      /* A BUILDER DEX LISTING A COIN THE VENUE ALREADY DRAWS. `hyna:BNB` is BNB - same asset, same
         mark - and the dex publishes no art of its own for it, so every crypto duplicate was a
         grey box beside the core row's real logo.
         THE VENUE'S OWN BARE NAME ONLY, never the coin index. That is what keeps the rule above
         intact: asking an index for SOXL risks filing somebody's coin over a stock's mark, while
         the venue answers its app shell for a name it does not draw - `TSLA.svg` and `AAPL.svg`
         both come back as HTML - so a stock self-rejects here and a coin does not. */
      `https://app.hyperliquid.xyz/coins/${encodeURIComponent(dex[2] ?? '')}.svg`,
    ]
    : [
      `https://assets.coincap.io/assets/icons/${encodeURIComponent(coin.toLowerCase())}@2x.png`,
      `https://app.hyperliquid.xyz/coins/${encodeURIComponent(coin)}.svg`,
    ];
  /* THE VENUE FIRST, WHEN IT CAN BE SEEN. A coin listed on Hyperliquid is asked of Hyperliquid
     before the index, and the answer is kept only if it reads on this panel - see legibleOnDark.
     Everything else falls through to the order below, which is the one this file shipped with. */
  if (!dex) {
    const venue = await grab(`https://app.hyperliquid.xyz/coins/${encodeURIComponent(coin)}.svg`);
    if (venue && kindOf(venue)?.ext === 'svg' && legibleOnDark(venue)) {
      writeArt(base, venue, 'svg');
      mem.set(base, { bytes: venue, type: 'image/svg+xml' });
      return true;
    }
  }
  for (const url of tries) {
    const buf = await grab(url);
    if (!buf) continue;
    const kind = kindOf(buf);
    if (!kind) continue;                 // an HTML shell, or something that is not a picture
    writeArt(base, buf, kind.ext);
    mem.set(base, { bytes: buf, type: kind.type });
    return true;
  }
  /* THE VENUE'S NAMESPACED MARK, UNDER THE BARE NAME THE ROW ASKS FOR.
   *
   * Commodities, equities, indexes and FX on the HIP-3 dexes are drawn by the venue as
   * `xyz:GOLD`, `xyz:COPPER`, `xyz:NATGAS` - and a picker row asks for the bare base, which
   * neither source answers: a coin index has no ticker for a barrel of oil, and the venue's
   * own bare-name path self-rejects (`GOLD.svg` is its app shell). One last try under the
   * venue's own namespace, filed under the name the list asked for. The source still decides:
   * a name the venue does not draw comes back as HTML and self-rejects, exactly as above. */
  if (!dex) {
    const ns = await grab(`https://app.hyperliquid.xyz/coins/${encodeURIComponent(`xyz:${coin}`)}.svg`);
    if (ns && kindOf(ns)?.ext === 'svg') {
      writeArt(base, ns, 'svg');
      mem.set(base, { bytes: ns, type: 'image/svg+xml' });
      return true;
    }
  }
  missing.add(base);
  return false;
}

async function drain(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (queue.length) {
      const base = queue.shift() as string;
      if (mem.has(base) || missing.has(base)) continue;
      await download(base);
      await new Promise((r) => setTimeout(r, GAP_MS));
    }
  } finally {
    draining = false;
  }
}

/**
 * Which of these assets have art right now, plus a background fetch for the ones that do not.
 *
 * Deliberately two steps rather than one blocking call. A list must paint the moment it has
 * prices; waiting on twenty downloads from two other hosts before drawing a single row would trade
 * the one thing a watchlist is for - a number, now - against decoration. Rows with no art draw
 * their initials, the next poll finds the file, and the mark appears in place.
 */
export function logosFor(bases: string[]): string[] {
  scan();
  const have: string[] = [];
  for (const raw of bases) {
    const b = cleanBase(raw);
    if (!b) continue;
    if (mem.has(b)) { have.push(b); continue; }
    if (missing.has(b) || queue.includes(b) || queue.length >= QUEUE_CAP) continue;
    if (tried.size >= LIFETIME_CAP && !tried.has(b)) continue;
    tried.add(b);
    queue.push(b);
  }
  if (queue.length) void drain();
  return have;
}

/**
 * Queue the art for the assets this install is most likely to be asked about, once, at boot.
 *
 * WHY AT BOOT AND NOT ON DEMAND. The picker renders a thousand rows; on a cold cache it draws a
 * thousand sets of initials and fills them in over the next two minutes, which reads as a list
 * still loading rather than as a list. The marks are permanent once written, so this is a cost
 * paid once per install - and it is deliberately taken from the TICKER TABLE rather than from the
 * catalogue, ordered by what actually trades: 400 assets covers every row anybody scrolls past,
 * and the tail is fetched by the panel that asks for it.
 *
 * Behind the queue like everything else here, so it is one request every 140ms and it yields to
 * nothing - a boot task that hammered another company's CDN would be the wrong kind of thorough.
 */
export async function warmAssetLogos(): Promise<void> {
  try {
    const rows = Object.values((await tickers()).tickers);
    rows.sort((a, b) => (b.turnover ?? 0) - (a.turnover ?? 0));
    const bases: string[] = [];
    const seen = new Set<string>();
    for (const t of rows) {
      /* The instrument's base, the way a client reads it off the symbol. */
      const base = cleanBase(t.symbol.replace(/[-_/]?(USDT|USDC|USDE|USDH|PERP|USD)$/i, '').replace(/[-_/].*$/, ''));
      if (!base || seen.has(base)) continue;
      seen.add(base);
      bases.push(base);
      if (bases.length >= 800) break;
    }
    logosFor(bases);
  } catch { /* no network at boot: every panel that asks will queue its own */ }
}
