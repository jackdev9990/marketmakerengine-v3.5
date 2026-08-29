/* THE DICTIONARY: the words a headline uses, and the TRADEABLE market each one means.
 *
 * Two rules, and the second one is the owner's, given after seeing the first version live:
 *
 *   1. A headline names an instrument in three ways - by ticker ($NVDA), by name (Nvidia), or by
 *      subject ("OPEC", "the Fed"). Each needs its own matcher; see tag.ts.
 *   2. THE INSTRUMENT HAS TO BE ONE THIS AUDIENCE CAN TRADE. "The assets should be only assets
 *      that are available on Bybit, Binance and Hyperliquid ... because traders on ours are either
 *      Hyperliquid or other CEX traders." So every entry carries the market it resolves to, and
 *      nothing is in this file that is not listed on one of those venues.
 *
 * WHICH IS WHY THE EQUITIES ARE THE HIP-3 LIST. Hyperliquid's `xyz` dex lists 116 perpetuals -
 * Apple, Nvidia, Tesla, Samsung, SK Hynix, gold, crude, Brent, natural gas, copper, the S&P, the
 * VIX, the dollar index, yen, euro - and that IS the tradeable universe for this audience. It is
 * also why a pill can be pressed: every one of these has a price from the venue's own API and a
 * logo the venue publishes, rather than a number from a data vendor and no picture.
 *
 * The cost of the rule is real and worth stating: a story about JPMorgan or Walmart now tags
 * nothing, because neither is listed anywhere this audience trades. A pill that cannot be acted on
 * was decoration, and decoration is what made the first cut read as cheap.
 *
 * VENUES
 *   hl    Hyperliquid perpetual, priced from the main dex under its own name.
 *   xyz   Hyperliquid HIP-3 equity, commodity or FX perpetual; market `xyz:SYM`.
 *   cex   listed on Bybit or Binance but not on Hyperliquid; priced from Bybit.
 */
import type { AssetKind, NewsCategory } from './types.js';

export type Venue = 'hl' | 'xyz' | 'cex';

export interface AssetDef {
  /** What the pill says, and the venue's own ticker for it. */
  sym: string;
  /** Where it trades, which decides where its price and its logo come from. */
  venue: Venue;
  /** The market string the venue knows it by: `BTC`, `xyz:AAPL`, `BTCUSDT`. */
  market: string;
  kind: AssetKind;
  /** The categories a story inherits from mentioning this instrument. */
  cats: NewsCategory[];
  /** Lower-case phrases that mean this instrument. The symbol itself is added automatically. */
  names?: string[];
  /** A bare uppercase token in a headline is this instrument, with no other evidence needed. */
  safe?: boolean;
  /** Phrases that mean this name is being used in its OTHER sense. "amazon rainforest" is not a
   *  story about AMZN, and a pill saying otherwise is worse than no pill at all. */
  veto?: string[];
  /** AN INDEX IS A LEVEL, NOT A PRICE. The dollar index reads 97.15 and the S&P reads 7,687;
   *  printing either with a dollar sign in front of it - which is what a pill did, because every
   *  quote here is stamped USD - states that one of them costs ninety-seven dollars. The venue
   *  quotes exposure to these in dollars; the NUMBER on the pill is the index, so it carries no
   *  unit at all. */
  level?: boolean;
}

/* ------------------------------------------------------------------- crypto
 * Listed on Hyperliquid's main dex unless marked `cex`, where Bybit carries it. Both are prices
 * this install already holds open. */
const CRYPTO: AssetDef[] = [
  { sym: 'BTC', venue: 'hl', market: 'BTC', kind: 'crypto', cats: ['crypto'], safe: true, names: ['bitcoin'] },
  { sym: 'ETH', venue: 'hl', market: 'ETH', kind: 'crypto', cats: ['crypto'], safe: true, names: ['ethereum', 'ether'] },
  { sym: 'SOL', venue: 'hl', market: 'SOL', kind: 'crypto', cats: ['crypto'], safe: true, names: ['solana'] },
  { sym: 'XRP', venue: 'hl', market: 'XRP', kind: 'crypto', cats: ['crypto'], safe: true, names: ['ripple'] },
  { sym: 'BNB', venue: 'hl', market: 'BNB', kind: 'crypto', cats: ['crypto'], safe: true, names: ['binance coin', 'bnb chain'] },
  { sym: 'DOGE', venue: 'hl', market: 'DOGE', kind: 'crypto', cats: ['crypto'], safe: true, names: ['dogecoin'] },
  { sym: 'ADA', venue: 'hl', market: 'ADA', kind: 'crypto', cats: ['crypto'], safe: true, names: ['cardano'] },
  { sym: 'AVAX', venue: 'hl', market: 'AVAX', kind: 'crypto', cats: ['crypto'], safe: true, names: ['avalanche'] },
  { sym: 'LINK', venue: 'hl', market: 'LINK', kind: 'crypto', cats: ['crypto'], names: ['chainlink'] },
  { sym: 'LTC', venue: 'hl', market: 'LTC', kind: 'crypto', cats: ['crypto'], safe: true, names: ['litecoin'] },
  { sym: 'TRX', venue: 'hl', market: 'TRX', kind: 'crypto', cats: ['crypto'], safe: true, names: ['tron'] },
  { sym: 'DOT', venue: 'hl', market: 'DOT', kind: 'crypto', cats: ['crypto'], names: ['polkadot'] },
  { sym: 'TON', venue: 'hl', market: 'TON', kind: 'crypto', cats: ['crypto'], names: ['toncoin'] },
  { sym: 'SUI', venue: 'hl', market: 'SUI', kind: 'crypto', cats: ['crypto'], safe: true, names: ['sui network'] },
  { sym: 'APT', venue: 'hl', market: 'APT', kind: 'crypto', cats: ['crypto'], names: ['aptos'] },
  { sym: 'ARB', venue: 'hl', market: 'ARB', kind: 'crypto', cats: ['crypto'], names: ['arbitrum'] },
  { sym: 'OP', venue: 'hl', market: 'OP', kind: 'crypto', cats: ['crypto'], names: ['optimism'] },
  { sym: 'ATOM', venue: 'hl', market: 'ATOM', kind: 'crypto', cats: ['crypto'], safe: true, names: ['cosmos'] },
  { sym: 'NEAR', venue: 'hl', market: 'NEAR', kind: 'crypto', cats: ['crypto'], names: ['near protocol'] },
  { sym: 'HYPE', venue: 'hl', market: 'HYPE', kind: 'crypto', cats: ['crypto'], safe: true, names: ['hyperliquid'] },
  { sym: 'INJ', venue: 'hl', market: 'INJ', kind: 'crypto', cats: ['crypto'], safe: true, names: ['injective'] },
  { sym: 'TIA', venue: 'hl', market: 'TIA', kind: 'crypto', cats: ['crypto'], safe: true, names: ['celestia'] },
  { sym: 'SEI', venue: 'hl', market: 'SEI', kind: 'crypto', cats: ['crypto'], names: ['sei network'] },
  { sym: 'WIF', venue: 'hl', market: 'WIF', kind: 'crypto', cats: ['crypto'], names: ['dogwifhat'] },
  { sym: 'BONK', venue: 'hl', market: 'kBONK', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'PEPE', venue: 'hl', market: 'kPEPE', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'SHIB', venue: 'hl', market: 'kSHIB', kind: 'crypto', cats: ['crypto'], safe: true, names: ['shiba inu'] },
  { sym: 'ENA', venue: 'hl', market: 'ENA', kind: 'crypto', cats: ['crypto'], names: ['ethena'] },
  { sym: 'ONDO', venue: 'hl', market: 'ONDO', kind: 'crypto', cats: ['crypto'], safe: true, names: ['ondo finance'] },
  { sym: 'JUP', venue: 'hl', market: 'JUP', kind: 'crypto', cats: ['crypto'], names: ['jupiter exchange'] },
  { sym: 'PYTH', venue: 'hl', market: 'PYTH', kind: 'crypto', cats: ['crypto'], names: ['pyth network'] },
  { sym: 'AAVE', venue: 'hl', market: 'AAVE', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'UNI', venue: 'hl', market: 'UNI', kind: 'crypto', cats: ['crypto'], names: ['uniswap'] },
  { sym: 'MKR', venue: 'hl', market: 'MKR', kind: 'crypto', cats: ['crypto'], names: ['makerdao'] },
  { sym: 'LDO', venue: 'hl', market: 'LDO', kind: 'crypto', cats: ['crypto'], names: ['lido finance'] },
  { sym: 'CRV', venue: 'hl', market: 'CRV', kind: 'crypto', cats: ['crypto'], names: ['curve finance'] },
  { sym: 'DYDX', venue: 'hl', market: 'DYDX', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'WLD', venue: 'hl', market: 'WLD', kind: 'crypto', cats: ['crypto'], names: ['worldcoin'] },
  { sym: 'TAO', venue: 'hl', market: 'TAO', kind: 'crypto', cats: ['crypto'], names: ['bittensor'] },
  { sym: 'FIL', venue: 'hl', market: 'FIL', kind: 'crypto', cats: ['crypto'], names: ['filecoin'] },
  { sym: 'HBAR', venue: 'hl', market: 'HBAR', kind: 'crypto', cats: ['crypto'], safe: true, names: ['hedera'] },
  { sym: 'XLM', venue: 'hl', market: 'XLM', kind: 'crypto', cats: ['crypto'], safe: true, names: ['stellar lumens'] },
  { sym: 'BCH', venue: 'hl', market: 'BCH', kind: 'crypto', cats: ['crypto'], safe: true, names: ['bitcoin cash'] },
  { sym: 'ETC', venue: 'hl', market: 'ETC', kind: 'crypto', cats: ['crypto'], names: ['ethereum classic'] },
  { sym: 'KAS', venue: 'hl', market: 'KAS', kind: 'crypto', cats: ['crypto'], names: ['kaspa'] },
  { sym: 'RUNE', venue: 'hl', market: 'RUNE', kind: 'crypto', cats: ['crypto'], names: ['thorchain'] },
  { sym: 'STX', venue: 'hl', market: 'STX', kind: 'crypto', cats: ['crypto'], names: ['stacks protocol'] },
  { sym: 'POL', venue: 'hl', market: 'POL', kind: 'crypto', cats: ['crypto'], names: ['polygon network'] },
  { sym: 'FET', venue: 'hl', market: 'FET', kind: 'crypto', cats: ['crypto'], names: ['fetch.ai'] },
  { sym: 'TRUMP', venue: 'hl', market: 'TRUMP', kind: 'crypto', cats: ['crypto'], names: ['official trump', 'trump coin'] },
  { sym: 'FARTCOIN', venue: 'hl', market: 'FARTCOIN', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'PENGU', venue: 'hl', market: 'PENGU', kind: 'crypto', cats: ['crypto'], names: ['pudgy penguins'] },
  { sym: 'VIRTUAL', venue: 'hl', market: 'VIRTUAL', kind: 'crypto', cats: ['crypto'], names: ['virtuals protocol'] },
  /* On Bybit and Binance but not on Hyperliquid - still tradeable for this audience, priced from
     Bybit's linear book. */
  { sym: 'ICP', venue: 'cex', market: 'ICPUSDT', kind: 'crypto', cats: ['crypto'], safe: true, names: ['internet computer'] },
  { sym: 'XMR', venue: 'cex', market: 'XMRUSDT', kind: 'crypto', cats: ['crypto'], safe: true, names: ['monero'] },
  { sym: 'ZEC', venue: 'cex', market: 'ZECUSDT', kind: 'crypto', cats: ['crypto'], safe: true, names: ['zcash'] },
];

/* ------------------------------------------------------- equities, HIP-3 only
 * Every one of these is a live market on Hyperliquid's xyz dex. Anything a wire mentions that is
 * NOT listed there tags nothing, on purpose - see the header. */
const EQUITY: AssetDef[] = [
  { sym: 'NVDA', venue: 'xyz', market: 'xyz:NVDA', kind: 'equity', cats: ['stocks'], safe: true, names: ['nvidia'] },
  { sym: 'AAPL', venue: 'xyz', market: 'xyz:AAPL', kind: 'equity', cats: ['stocks'], safe: true, names: ['apple inc', 'apple'],
    veto: ['apple orchard', 'apple harvest', 'apple tree', 'apple pie', 'apple cider'] },
  { sym: 'MSFT', venue: 'xyz', market: 'xyz:MSFT', kind: 'equity', cats: ['stocks'], safe: true, names: ['microsoft'] },
  { sym: 'AMZN', venue: 'xyz', market: 'xyz:AMZN', kind: 'equity', cats: ['stocks'], safe: true, names: ['amazon.com', 'amazon'],
    veto: ['amazon rainforest', 'amazon river', 'amazon basin', 'amazon jungle', 'amazon forest'] },
  { sym: 'GOOGL', venue: 'xyz', market: 'xyz:GOOGL', kind: 'equity', cats: ['stocks'], safe: true, names: ['alphabet', 'google'],
    veto: ['google news', 'google search results', 'google it'] },
  { sym: 'META', venue: 'xyz', market: 'xyz:META', kind: 'equity', cats: ['stocks'], names: ['meta platforms', 'facebook', 'instagram'] },
  { sym: 'TSLA', venue: 'xyz', market: 'xyz:TSLA', kind: 'equity', cats: ['stocks'], safe: true, names: ['tesla'] },
  { sym: 'PLTR', venue: 'xyz', market: 'xyz:PLTR', kind: 'equity', cats: ['stocks'], safe: true, names: ['palantir'] },
  { sym: 'BABA', venue: 'xyz', market: 'xyz:BABA', kind: 'equity', cats: ['stocks'], safe: true, names: ['alibaba'] },
  { sym: 'AMD', venue: 'xyz', market: 'xyz:AMD', kind: 'equity', cats: ['stocks'], safe: true, names: ['advanced micro devices'] },
  { sym: 'INTC', venue: 'xyz', market: 'xyz:INTC', kind: 'equity', cats: ['stocks'], safe: true, names: ['intel'] },
  { sym: 'AVGO', venue: 'xyz', market: 'xyz:AVGO', kind: 'equity', cats: ['stocks'], safe: true, names: ['broadcom'] },
  { sym: 'TSM', venue: 'xyz', market: 'xyz:TSM', kind: 'equity', cats: ['stocks'], safe: true, names: ['tsmc', 'taiwan semiconductor'] },
  { sym: 'MU', venue: 'xyz', market: 'xyz:MU', kind: 'equity', cats: ['stocks'], names: ['micron'] },
  { sym: 'ARM', venue: 'xyz', market: 'xyz:ARM', kind: 'equity', cats: ['stocks'], names: ['arm holdings'] },
  { sym: 'QCOM', venue: 'xyz', market: 'xyz:QCOM', kind: 'equity', cats: ['stocks'], safe: true, names: ['qualcomm'] },
  { sym: 'ORCL', venue: 'xyz', market: 'xyz:ORCL', kind: 'equity', cats: ['stocks'], safe: true, names: ['oracle'] },
  { sym: 'NFLX', venue: 'xyz', market: 'xyz:NFLX', kind: 'equity', cats: ['stocks'], safe: true, names: ['netflix'] },
  { sym: 'IBM', venue: 'xyz', market: 'xyz:IBM', kind: 'equity', cats: ['stocks'], safe: true },
  { sym: 'DELL', venue: 'xyz', market: 'xyz:DELL', kind: 'equity', cats: ['stocks'], safe: true },
  { sym: 'NOW', venue: 'xyz', market: 'xyz:NOW', kind: 'equity', cats: ['stocks'], names: ['servicenow'] },
  { sym: 'NET', venue: 'xyz', market: 'xyz:NET', kind: 'equity', cats: ['stocks'], names: ['cloudflare'] },
  { sym: 'CRWD', venue: 'xyz', market: 'xyz:CRWD', kind: 'equity', cats: ['stocks'], safe: true, names: ['crowdstrike'] },
  { sym: 'RDDT', venue: 'xyz', market: 'xyz:RDDT', kind: 'equity', cats: ['stocks'], safe: true, names: ['reddit'] },
  { sym: 'COIN', venue: 'xyz', market: 'xyz:COIN', kind: 'equity', cats: ['stocks', 'crypto'], names: ['coinbase'] },
  { sym: 'MSTR', venue: 'xyz', market: 'xyz:MSTR', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['microstrategy'] },
  { sym: 'HOOD', venue: 'xyz', market: 'xyz:HOOD', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['robinhood'] },
  { sym: 'CRCL', venue: 'xyz', market: 'xyz:CRCL', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['circle internet'] },
  { sym: 'IREN', venue: 'xyz', market: 'xyz:IREN', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['iris energy'] },
  { sym: 'RIVN', venue: 'xyz', market: 'xyz:RIVN', kind: 'equity', cats: ['stocks'], safe: true, names: ['rivian'] },
  { sym: 'COST', venue: 'xyz', market: 'xyz:COST', kind: 'equity', cats: ['stocks'], names: ['costco'] },
  { sym: 'LLY', venue: 'xyz', market: 'xyz:LLY', kind: 'equity', cats: ['stocks'], safe: true, names: ['eli lilly'] },
  { sym: 'MRNA', venue: 'xyz', market: 'xyz:MRNA', kind: 'equity', cats: ['stocks'], safe: true, names: ['moderna'] },
  { sym: 'HIMS', venue: 'xyz', market: 'xyz:HIMS', kind: 'equity', cats: ['stocks'], safe: true, names: ['hims & hers'] },
  { sym: 'MRVL', venue: 'xyz', market: 'xyz:MRVL', kind: 'equity', cats: ['stocks'], safe: true, names: ['marvell'] },
  { sym: 'AMAT', venue: 'xyz', market: 'xyz:AMAT', kind: 'equity', cats: ['stocks'], safe: true, names: ['applied materials'] },
  { sym: 'ASML', venue: 'xyz', market: 'xyz:ASML', kind: 'equity', cats: ['stocks'], safe: true },
  { sym: 'WDC', venue: 'xyz', market: 'xyz:WDC', kind: 'equity', cats: ['stocks'], safe: true, names: ['western digital'] },
  { sym: 'SNDK', venue: 'xyz', market: 'xyz:SNDK', kind: 'equity', cats: ['stocks'], safe: true, names: ['sandisk'] },
  { sym: 'GME', venue: 'xyz', market: 'xyz:GME', kind: 'equity', cats: ['stocks'], safe: true, names: ['gamestop'] },
  { sym: 'DKNG', venue: 'xyz', market: 'xyz:DKNG', kind: 'equity', cats: ['stocks'], safe: true, names: ['draftkings'] },
  { sym: 'EBAY', venue: 'xyz', market: 'xyz:EBAY', kind: 'equity', cats: ['stocks'], safe: true },
  { sym: 'ZM', venue: 'xyz', market: 'xyz:ZM', kind: 'equity', cats: ['stocks'], names: ['zoom video'] },
  { sym: 'RKLB', venue: 'xyz', market: 'xyz:RKLB', kind: 'equity', cats: ['stocks'], safe: true, names: ['rocket lab'] },
  { sym: 'GEV', venue: 'xyz', market: 'xyz:GEV', kind: 'equity', cats: ['stocks'], safe: true, names: ['ge vernova'] },
  { sym: 'BX', venue: 'xyz', market: 'xyz:BX', kind: 'equity', cats: ['stocks'], names: ['blackstone'] },
  { sym: 'NBIS', venue: 'xyz', market: 'xyz:NBIS', kind: 'equity', cats: ['stocks'], safe: true, names: ['nebius'] },
  { sym: 'CRWV', venue: 'xyz', market: 'xyz:CRWV', kind: 'equity', cats: ['stocks'], safe: true, names: ['coreweave'] },
  { sym: 'NOK', venue: 'xyz', market: 'xyz:NOK', kind: 'equity', cats: ['stocks'], names: ['nokia'] },
  { sym: 'SMSN', venue: 'xyz', market: 'xyz:SMSN', kind: 'equity', cats: ['stocks'], names: ['samsung electronics', 'samsung'] },
  { sym: 'SKHX', venue: 'xyz', market: 'xyz:SKHX', kind: 'equity', cats: ['stocks'], names: ['sk hynix'] },
  { sym: 'KIOXIA', venue: 'xyz', market: 'xyz:KIOXIA', kind: 'equity', cats: ['stocks'], names: ['kioxia'] },
  { sym: 'SOFTBANK', venue: 'xyz', market: 'xyz:SOFTBANK', kind: 'equity', cats: ['stocks'], names: ['softbank'] },
  { sym: 'HYUNDAI', venue: 'xyz', market: 'xyz:HYUNDAI', kind: 'equity', cats: ['stocks'], names: ['hyundai'] },
  { sym: 'UNITREE', venue: 'xyz', market: 'xyz:UNITREE', kind: 'equity', cats: ['stocks'], names: ['unitree'] },
  /* The rest of the HIP-3 list that a wire actually writes about. Names only, no bare-ticker
     matching: BB, BE and BOT are all real markets and all ordinary English in a headline. */
  { sym: 'SPCX', venue: 'xyz', market: 'xyz:SPCX', kind: 'equity', cats: ['stocks'], names: ['spacex'] },
  { sym: 'ZHIPU', venue: 'xyz', market: 'xyz:ZHIPU', kind: 'equity', cats: ['stocks'], names: ['zhipu'] },
  { sym: 'MINIMAX', venue: 'xyz', market: 'xyz:MINIMAX', kind: 'equity', cats: ['stocks'], names: ['minimax'] },
  { sym: 'BB', venue: 'xyz', market: 'xyz:BB', kind: 'equity', cats: ['stocks'], names: ['blackberry'] },
  { sym: 'BE', venue: 'xyz', market: 'xyz:BE', kind: 'equity', cats: ['stocks'], names: ['bloom energy'] },
  { sym: 'AAOI', venue: 'xyz', market: 'xyz:AAOI', kind: 'equity', cats: ['stocks'], names: ['applied optoelectronics'] },
  { sym: 'IBIDEN', venue: 'xyz', market: 'xyz:IBIDEN', kind: 'equity', cats: ['stocks'], names: ['ibiden'] },
  { sym: 'CXMT', venue: 'xyz', market: 'xyz:CXMT', kind: 'equity', cats: ['stocks'], names: ['changxin memory'] },
];

/* ------------------------------------------------------------- baskets, HIP-3
 * The index and sector perpetuals the same dex lists. A story about a chip rout or a Korean
 * selloff is about one of these, and each is a MARKET here rather than a reference index. */
const BASKET: AssetDef[] = [
  { sym: 'SP500', venue: 'xyz', market: 'xyz:SP500', kind: 'index', level: true, cats: ['stocks'], safe: true, names: ['s&p 500', 's&p500'] },
  { sym: 'VIX', venue: 'xyz', market: 'xyz:VIX', kind: 'index', level: true, cats: ['stocks'], safe: true, names: ['volatility index'] },
  { sym: 'SMH', venue: 'xyz', market: 'xyz:SMH', kind: 'etf', cats: ['stocks'], safe: true, names: ['semiconductor etf'] },
  { sym: 'MAGS', venue: 'xyz', market: 'xyz:MAGS', kind: 'etf', cats: ['stocks'], safe: true, names: ['magnificent seven'] },
  { sym: 'XLE', venue: 'xyz', market: 'xyz:XLE', kind: 'etf', cats: ['stocks'], safe: true, names: ['energy sector etf'] },
  { sym: 'XBI', venue: 'xyz', market: 'xyz:XBI', kind: 'etf', cats: ['stocks'], safe: true, names: ['biotech etf'] },
  { sym: 'EWY', venue: 'xyz', market: 'xyz:EWY', kind: 'etf', cats: ['stocks'], safe: true, names: ['south korea etf'] },
  { sym: 'EWJ', venue: 'xyz', market: 'xyz:EWJ', kind: 'etf', cats: ['stocks'], safe: true, names: ['japan etf'] },
  { sym: 'EWZ', venue: 'xyz', market: 'xyz:EWZ', kind: 'etf', cats: ['stocks'], safe: true, names: ['brazil etf'] },
  { sym: 'EWT', venue: 'xyz', market: 'xyz:EWT', kind: 'etf', cats: ['stocks'], safe: true, names: ['taiwan etf'] },
  { sym: 'JP225', venue: 'xyz', market: 'xyz:JP225', kind: 'index', level: true, cats: ['stocks'], names: ['nikkei'] },
  { sym: 'KR200', venue: 'xyz', market: 'xyz:KR200', kind: 'index', level: true, cats: ['stocks'], names: ['kospi'] },
  { sym: 'NIFTY', venue: 'xyz', market: 'xyz:NIFTY', kind: 'index', level: true, cats: ['stocks'], names: ['nifty 50'] },
  { sym: 'IBOV', venue: 'xyz', market: 'xyz:IBOV', kind: 'index', level: true, cats: ['stocks'], names: ['bovespa'] },
  { sym: 'SOXL', venue: 'xyz', market: 'xyz:SOXL', kind: 'etf', cats: ['stocks'], safe: true, names: ['semiconductor bull etf'] },
  { sym: 'KORU', venue: 'xyz', market: 'xyz:KORU', kind: 'etf', cats: ['stocks'], safe: true, names: ['korea bull etf'] },
  { sym: 'URNM', venue: 'xyz', market: 'xyz:URNM', kind: 'etf', cats: ['stocks'], safe: true, names: ['uranium miners etf'] },
  /* THE VENUE'S TICKER IS NOT THE INDEX'S NAME. This carried one name - "xyz 100" - which is what
     Hyperliquid calls the market and what no wire has ever written. Every squawk about it
     ("NASDAQ 100 INDEX FUTURES EXTEND GAIN TO 0.7%") arrived with no instrument on it, which is
     most of why this feed looked unfinished beside the reference: the same line has a pill there.
     Bare "nasdaq" is deliberately absent - it appears in "Nasdaq-listed" and "the Nasdaq exchange",
     which are about the venue rather than the index. */
  { sym: 'XYZ100', venue: 'xyz', market: 'xyz:XYZ100', kind: 'index', level: true, cats: ['stocks'],
    names: ['xyz 100', 'nasdaq 100', 'nasdaq-100', 'nasdaq100', 'ndx', 'nasdaq futures', 'nasdaq index'] },
];

/* -------------------------------------------------- commodities and currencies
 * Also HIP-3 markets, named the way the venue names them - CL and BRENTOIL rather than "Crude Oil
 * WTI Front Month", which is both the venue's label and the one a reader recognises. */
const MACRO: AssetDef[] = [
  { sym: 'CL', venue: 'xyz', market: 'xyz:CL', kind: 'commodity', cats: ['macro'], names: ['wti', 'west texas intermediate'],
    veto: ['olive oil', 'palm oil', 'cooking oil', 'oil painting', 'snake oil', 'castor oil'] },
  { sym: 'BRENTOIL', venue: 'xyz', market: 'xyz:BRENTOIL', kind: 'commodity', cats: ['macro'], names: ['brent crude', 'brent'] },
  { sym: 'NATGAS', venue: 'xyz', market: 'xyz:NATGAS', kind: 'commodity', cats: ['macro'], names: ['natural gas', 'nat gas'] },
  { sym: 'TTF', venue: 'xyz', market: 'xyz:TTF', kind: 'commodity', cats: ['macro'], names: ['european gas', 'dutch ttf'] },
  { sym: 'GOLD', venue: 'xyz', market: 'xyz:GOLD', kind: 'commodity', cats: ['macro'], names: ['gold', 'bullion'],
    veto: ['gold medal', 'gold rush', 'gold cup', 'golden globe'] },
  { sym: 'SILVER', venue: 'xyz', market: 'xyz:SILVER', kind: 'commodity', cats: ['macro'], names: ['silver'] },
  { sym: 'PLATINUM', venue: 'xyz', market: 'xyz:PLATINUM', kind: 'commodity', cats: ['macro'], names: ['platinum'] },
  { sym: 'PALLADIUM', venue: 'xyz', market: 'xyz:PALLADIUM', kind: 'commodity', cats: ['macro'], names: ['palladium'] },
  { sym: 'COPPER', venue: 'xyz', market: 'xyz:COPPER', kind: 'commodity', cats: ['macro'], names: ['copper'] },
  { sym: 'ALUMINIUM', venue: 'xyz', market: 'xyz:ALUMINIUM', kind: 'commodity', cats: ['macro'], names: ['aluminium', 'aluminum'] },
  { sym: 'URANIUM', venue: 'xyz', market: 'xyz:URANIUM', kind: 'commodity', cats: ['macro'], names: ['uranium'] },
  { sym: 'WHEAT', venue: 'xyz', market: 'xyz:WHEAT', kind: 'commodity', cats: ['macro'], names: ['wheat'] },
  { sym: 'CORN', venue: 'xyz', market: 'xyz:CORN', kind: 'commodity', cats: ['macro'], names: ['corn'] },
  { sym: 'DXY', venue: 'xyz', market: 'xyz:DXY', kind: 'fx', level: true, cats: ['macro'], safe: true, names: ['dollar index', 'greenback'] },
  { sym: 'JPY', venue: 'xyz', market: 'xyz:JPY', kind: 'fx', cats: ['macro'], safe: true, names: ['yen', 'japanese yen'] },
  { sym: 'EUR', venue: 'xyz', market: 'xyz:EUR', kind: 'fx', cats: ['macro'], names: ['the euro'] },
  { sym: 'GBP', venue: 'xyz', market: 'xyz:GBP', kind: 'fx', cats: ['macro'], names: ['sterling', 'the pound'] },
  { sym: 'KRW', venue: 'xyz', market: 'xyz:KRW', kind: 'fx', cats: ['macro'], names: ['korean won'] },
];

export const ASSETS: AssetDef[] = [...CRYPTO, ...EQUITY, ...BASKET, ...MACRO];

export const BY_SYM = new Map(ASSETS.map((a) => [a.sym, a]));

/* ------------------------------------------------------------------- topics
 * A subject and the instruments it moves. Lower score than a name, and the reason a Houthi
 * headline that mentions neither can still carry crude.
 *
 * Every symbol here is now a tradeable market, which changed several of them: rate and inflation
 * stories used to point at a ten-year Treasury nobody on these venues can trade, and now point at
 * the dollar index and gold, which is where this audience expresses the same view. */
export const TOPICS: Array<{ phrase: string; syms: string[]; cats?: NewsCategory[] }> = [
  { phrase: 'oil', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'opec', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'crude', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'oil output', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'oil price', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'oil supply', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'oil export', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'oil logistics', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'refinery', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'refiner', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'barrels a day', syms: ['CL', 'BRENTOIL'] },
  { phrase: 'strait of hormuz', syms: ['CL', 'BRENTOIL'], cats: ['world'] },
  { phrase: 'red sea', syms: ['CL', 'BRENTOIL'], cats: ['world'] },
  { phrase: 'houthi', syms: ['CL', 'BRENTOIL'], cats: ['world'] },
  { phrase: 'iran', syms: ['CL', 'BRENTOIL'], cats: ['world'] },
  { phrase: 'venezuela', syms: ['CL', 'BRENTOIL'], cats: ['world'] },
  { phrase: 'lng', syms: ['NATGAS'] },
  { phrase: 'gas output', syms: ['NATGAS'] },
  { phrase: 'gas flow', syms: ['NATGAS'] },
  { phrase: 'gas supply', syms: ['NATGAS'] },
  { phrase: 'gas pipeline', syms: ['NATGAS'] },
  { phrase: 'taiwan', syms: ['TSM', 'EWT'], cats: ['world'] },
  { phrase: 'chip export', syms: ['SMH', 'NVDA'], cats: ['stocks'] },
  { phrase: 'ukraine', syms: [], cats: ['world'] },
  { phrase: 'gaza', syms: [], cats: ['world'] },
  { phrase: 'sanction', syms: [], cats: ['world'] },
  { phrase: 'ceasefire', syms: [], cats: ['world'] },
  { phrase: 'federal reserve', syms: ['DXY', 'GOLD', 'SP500'], cats: ['macro'] },
  { phrase: 'the fed', syms: ['DXY', 'GOLD', 'SP500'], cats: ['macro'] },
  { phrase: 'fomc', syms: ['DXY', 'GOLD', 'SP500'], cats: ['macro'] },
  { phrase: 'powell', syms: ['DXY', 'GOLD', 'SP500'], cats: ['macro'] },
  { phrase: 'rate cut', syms: ['DXY', 'GOLD'], cats: ['macro'] },
  { phrase: 'rate hike', syms: ['DXY', 'GOLD'], cats: ['macro'] },
  { phrase: 'interest rate', syms: ['DXY'], cats: ['macro'] },
  { phrase: 'inflation', syms: ['GOLD', 'DXY'], cats: ['macro'] },
  { phrase: 'cpi', syms: ['DXY', 'GOLD'], cats: ['macro'] },
  { phrase: 'ppi', syms: ['DXY'], cats: ['macro'] },
  { phrase: 'nonfarm payroll', syms: ['DXY', 'SP500'], cats: ['macro'] },
  { phrase: 'jobless claims', syms: ['DXY', 'SP500'], cats: ['macro'] },
  { phrase: 'jobs report', syms: ['DXY', 'SP500'], cats: ['macro'] },
  /* Read off what the squawks actually filed and went untagged. `nonfarm payroll` above is the
     formal name; the wires write "PAYROLL GAIN" and "payrolls rose". */
  { phrase: 'payroll', syms: ['DXY', 'SP500'], cats: ['macro'] },
  /* The symposium, by name. "JACKSON HOLE COULD TRIGGER BIG MARKET MOVES" is a Fed story that
     never says Fed. */
  { phrase: 'jackson hole', syms: ['DXY', 'GOLD', 'SP500'], cats: ['macro'] },
  /* `rate hike` and `rate cut` above only match that word order. "Fed Should Not Hike Rates" and
     "the ECB will cut rates" are the other one, and both are the same story. */
  { phrase: 'hike rates', syms: ['DXY', 'GOLD'], cats: ['macro'] },
  { phrase: 'cut rates', syms: ['DXY', 'GOLD'], cats: ['macro'] },
  /* What a squawk says when the whole US market moves and it will not name which index. */
  { phrase: 'stock index futures', syms: ['SP500', 'XYZ100'], cats: ['stocks'] },
  { phrase: 'treasury yield', syms: ['DXY', 'GOLD'], cats: ['macro'] },
  { phrase: 'bond market', syms: ['DXY', 'GOLD'], cats: ['macro'] },
  { phrase: 'bond yield', syms: ['DXY', 'GOLD'], cats: ['macro'] },
  { phrase: 'debt ceiling', syms: ['DXY', 'SP500'], cats: ['macro'] },
  { phrase: 'government shutdown', syms: ['SP500', 'DXY'], cats: ['macro'] },
  { phrase: 'retail sales', syms: ['SP500'], cats: ['macro'] },
  { phrase: 'boj', syms: ['JPY'], cats: ['macro'] },
  { phrase: 'bank of japan', syms: ['JPY'], cats: ['macro'] },
  { phrase: 'carry trade', syms: ['JPY'], cats: ['macro'] },
  { phrase: 'ecb', syms: ['EUR'], cats: ['macro'] },
  { phrase: 'european central bank', syms: ['EUR'], cats: ['macro'] },
  { phrase: 'bank of england', syms: ['GBP'], cats: ['macro'] },
  { phrase: 'tariff', syms: ['SP500', 'DXY'], cats: ['macro', 'world'] },
  { phrase: 'trade talks', syms: ['SP500'], cats: ['macro', 'world'] },
  { phrase: 'stock market', syms: ['SP500'], cats: ['stocks'] },
  { phrase: 'wall street', syms: ['SP500'], cats: ['stocks'] },
  { phrase: 'earnings season', syms: ['SP500'], cats: ['stocks'] },
  { phrase: 'chip stocks', syms: ['SMH'], cats: ['stocks'] },
  { phrase: 'chip rout', syms: ['SMH'], cats: ['stocks'] },
  { phrase: 'semiconductor', syms: ['SMH'], cats: ['stocks'] },
  { phrase: 'ai boom', syms: ['NVDA', 'SMH'], cats: ['stocks'] },
  { phrase: 'ai capex', syms: ['NVDA', 'SMH'], cats: ['stocks'] },
  { phrase: 'south korea', syms: ['EWY', 'KRW'], cats: ['world'] },
  { phrase: 'spot bitcoin etf', syms: ['BTC'], cats: ['crypto'] },
  { phrase: 'bitcoin etf', syms: ['BTC'], cats: ['crypto'] },
  { phrase: 'ether etf', syms: ['ETH'], cats: ['crypto'] },
  { phrase: 'stablecoin', syms: ['CRCL'], cats: ['crypto'] },
  { phrase: 'defi', syms: ['ETH'], cats: ['crypto'] },
  { phrase: 'ethereum foundation', syms: ['ETH'], cats: ['crypto'] },
  { phrase: 'memecoin', syms: ['DOGE'], cats: ['crypto'] },
  { phrase: 'perp dex', syms: ['HYPE'], cats: ['crypto'] },
];

/* Words that are also tickers. A bare-token match on any of these is what turns "the US IT sector
 * is ON edge" into three pills, so a token is only accepted when its definition says `safe`. */
export const SAFE_TICKERS = new Set(ASSETS.filter((a) => a.safe).map((a) => a.sym));

export const TOPIC_SCORE = 0.6;
