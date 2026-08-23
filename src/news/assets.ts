/* THE DICTIONARY: the words a headline uses, and the instrument each one means.
 *
 * This is the part of a news feed that is either useful or decorative. "Nvidia is planning to use
 * a $6 billion deal to build open-weight AI models" is a story about NVDA; "Saudi oil logistics
 * roiled again by Houthis' Red Sea threat" is a story about crude, and the reference tool tags it
 * with BOTH grades because Brent and WTI answer that headline differently. A feed that cannot do
 * that is a list of sentences.
 *
 * THREE WAYS A HEADLINE NAMES AN INSTRUMENT, and they need different rules:
 *
 *   the ticker      "$NVDA", or NVDA standing alone in caps. Direct, and the only one that can be
 *                   trusted from a bare token - but only for tickers that are not also words. ON,
 *                   ALL, IT, GO, AI and CEO are real listings and real English, so a bare-token
 *                   match is allowed only from SAFE_TICKERS below.
 *   the name        "Nvidia", "Alibaba", "Bitcoin", "the yen". Matched as a phrase with word
 *                   boundaries, longest phrase first, because "Bank of America" must not be found
 *                   as "America" and "Ether" must not be found inside "Ethereum".
 *   the topic       "OPEC", "crude", "rate cut", "CPI". Not a name at all: it is a subject that
 *                   moves a known set of instruments. These carry a lower score, so a reader who
 *                   only wants stories that name their instrument can filter on it.
 *
 * SCORES exist because a pill is a claim. 1.0 means the headline said this instrument's name or
 * its ticker. 0.6 means the headline is about a subject this instrument tracks. Pills are ordered
 * by score, so the thing the story actually named leads.
 *
 * WHAT IS DELIBERATELY ABSENT: a general company-name database. There are eight thousand listed US
 * companies and no headline feed mentions most of them in a year. What is here is what the wires
 * in sources.ts actually print, plus every instrument this application can price. Adding a name is
 * one line; adding a scraped universe would mean tagging "Amazon" in a story about the rainforest.
 */
import type { AssetKind, NewsCategory } from './types.js';

export interface AssetDef {
  sym: string;
  /** Crypto carries its coin; everything else carries the symbol its price is fetched under. */
  quote: string;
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
}

/* ------------------------------------------------------------------- crypto
 * Every coin here is one this install can price from Hyperliquid or Bybit, which is what makes a
 * pill a number rather than a label. */
const CRYPTO: AssetDef[] = [
  { sym: 'BTC', quote: 'BTC', kind: 'crypto', cats: ['crypto'], safe: true, names: ['bitcoin'] },
  { sym: 'ETH', quote: 'ETH', kind: 'crypto', cats: ['crypto'], safe: true, names: ['ethereum', 'ether'] },
  { sym: 'SOL', quote: 'SOL', kind: 'crypto', cats: ['crypto'], safe: true, names: ['solana'] },
  { sym: 'XRP', quote: 'XRP', kind: 'crypto', cats: ['crypto'], safe: true, names: ['ripple'] },
  { sym: 'BNB', quote: 'BNB', kind: 'crypto', cats: ['crypto'], safe: true, names: ['binance coin', 'bnb chain'] },
  { sym: 'DOGE', quote: 'DOGE', kind: 'crypto', cats: ['crypto'], safe: true, names: ['dogecoin'] },
  { sym: 'ADA', quote: 'ADA', kind: 'crypto', cats: ['crypto'], safe: true, names: ['cardano'] },
  { sym: 'AVAX', quote: 'AVAX', kind: 'crypto', cats: ['crypto'], safe: true, names: ['avalanche'] },
  { sym: 'LINK', quote: 'LINK', kind: 'crypto', cats: ['crypto'], names: ['chainlink'] },
  { sym: 'LTC', quote: 'LTC', kind: 'crypto', cats: ['crypto'], safe: true, names: ['litecoin'] },
  { sym: 'TRX', quote: 'TRX', kind: 'crypto', cats: ['crypto'], safe: true, names: ['tron'] },
  { sym: 'DOT', quote: 'DOT', kind: 'crypto', cats: ['crypto'], names: ['polkadot'] },
  { sym: 'TON', quote: 'TON', kind: 'crypto', cats: ['crypto'], names: ['toncoin'] },
  { sym: 'SUI', quote: 'SUI', kind: 'crypto', cats: ['crypto'], safe: true, names: ['sui network'] },
  { sym: 'APT', quote: 'APT', kind: 'crypto', cats: ['crypto'], names: ['aptos'] },
  { sym: 'ARB', quote: 'ARB', kind: 'crypto', cats: ['crypto'], names: ['arbitrum'] },
  { sym: 'OP', quote: 'OP', kind: 'crypto', cats: ['crypto'], names: ['optimism'] },
  { sym: 'ATOM', quote: 'ATOM', kind: 'crypto', cats: ['crypto'], safe: true, names: ['cosmos'] },
  { sym: 'NEAR', quote: 'NEAR', kind: 'crypto', cats: ['crypto'], names: ['near protocol'] },
  { sym: 'HYPE', quote: 'HYPE', kind: 'crypto', cats: ['crypto'], safe: true, names: ['hyperliquid'] },
  { sym: 'INJ', quote: 'INJ', kind: 'crypto', cats: ['crypto'], safe: true, names: ['injective'] },
  { sym: 'TIA', quote: 'TIA', kind: 'crypto', cats: ['crypto'], safe: true, names: ['celestia'] },
  { sym: 'SEI', quote: 'SEI', kind: 'crypto', cats: ['crypto'], names: ['sei network'] },
  { sym: 'WIF', quote: 'WIF', kind: 'crypto', cats: ['crypto'], names: ['dogwifhat'] },
  { sym: 'BONK', quote: 'BONK', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'PEPE', quote: 'PEPE', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'SHIB', quote: 'SHIB', kind: 'crypto', cats: ['crypto'], safe: true, names: ['shiba inu'] },
  { sym: 'ENA', quote: 'ENA', kind: 'crypto', cats: ['crypto'], names: ['ethena'] },
  { sym: 'ONDO', quote: 'ONDO', kind: 'crypto', cats: ['crypto'], safe: true, names: ['ondo finance'] },
  { sym: 'JUP', quote: 'JUP', kind: 'crypto', cats: ['crypto'], names: ['jupiter exchange'] },
  { sym: 'PYTH', quote: 'PYTH', kind: 'crypto', cats: ['crypto'], names: ['pyth network'] },
  { sym: 'AAVE', quote: 'AAVE', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'UNI', quote: 'UNI', kind: 'crypto', cats: ['crypto'], names: ['uniswap'] },
  { sym: 'MKR', quote: 'MKR', kind: 'crypto', cats: ['crypto'], names: ['makerdao'] },
  { sym: 'LDO', quote: 'LDO', kind: 'crypto', cats: ['crypto'], names: ['lido finance'] },
  { sym: 'CRV', quote: 'CRV', kind: 'crypto', cats: ['crypto'], names: ['curve finance'] },
  { sym: 'DYDX', quote: 'DYDX', kind: 'crypto', cats: ['crypto'], safe: true },
  { sym: 'WLD', quote: 'WLD', kind: 'crypto', cats: ['crypto'], names: ['worldcoin'] },
  { sym: 'TAO', quote: 'TAO', kind: 'crypto', cats: ['crypto'], names: ['bittensor'] },
  { sym: 'FIL', quote: 'FIL', kind: 'crypto', cats: ['crypto'], names: ['filecoin'] },
  { sym: 'ICP', quote: 'ICP', kind: 'crypto', cats: ['crypto'], safe: true, names: ['internet computer'] },
  { sym: 'HBAR', quote: 'HBAR', kind: 'crypto', cats: ['crypto'], safe: true, names: ['hedera'] },
  { sym: 'XLM', quote: 'XLM', kind: 'crypto', cats: ['crypto'], safe: true, names: ['stellar lumens'] },
  { sym: 'BCH', quote: 'BCH', kind: 'crypto', cats: ['crypto'], safe: true, names: ['bitcoin cash'] },
  { sym: 'ETC', quote: 'ETC', kind: 'crypto', cats: ['crypto'], names: ['ethereum classic'] },
  { sym: 'XMR', quote: 'XMR', kind: 'crypto', cats: ['crypto'], safe: true, names: ['monero'] },
  { sym: 'ZEC', quote: 'ZEC', kind: 'crypto', cats: ['crypto'], safe: true, names: ['zcash'] },
  { sym: 'KAS', quote: 'KAS', kind: 'crypto', cats: ['crypto'], names: ['kaspa'] },
  { sym: 'RUNE', quote: 'RUNE', kind: 'crypto', cats: ['crypto'], names: ['thorchain'] },
  { sym: 'STX', quote: 'STX', kind: 'crypto', cats: ['crypto'], names: ['stacks protocol'] },
  { sym: 'POL', quote: 'POL', kind: 'crypto', cats: ['crypto'], names: ['polygon network'] },
  { sym: 'FET', quote: 'FET', kind: 'crypto', cats: ['crypto'], names: ['fetch.ai'] },
  { sym: 'TRUMP', quote: 'TRUMP', kind: 'crypto', cats: ['crypto'], names: ['official trump', 'trump coin'] },
];

/* ----------------------------------------------------------------- equities
 * The names these wires print. A US listing is preferred wherever a company has one, because the
 * price beside the pill has to be a price the reader can act on. */
const EQUITY: AssetDef[] = [
  { sym: 'NVDA', quote: 'NVDA', kind: 'equity', cats: ['stocks'], safe: true, names: ['nvidia'] },
  { sym: 'AAPL', quote: 'AAPL', kind: 'equity', cats: ['stocks'], safe: true, names: ['apple inc', 'apple'],
    veto: ['apple orchard', 'apple harvest', 'apple tree', 'apple pie', 'apple cider'] },
  { sym: 'MSFT', quote: 'MSFT', kind: 'equity', cats: ['stocks'], safe: true, names: ['microsoft'] },
  { sym: 'AMZN', quote: 'AMZN', kind: 'equity', cats: ['stocks'], safe: true, names: ['amazon.com', 'amazon'],
    veto: ['amazon rainforest', 'amazon river', 'amazon basin', 'amazon jungle', 'amazon forest'] },
  { sym: 'GOOGL', quote: 'GOOGL', kind: 'equity', cats: ['stocks'], safe: true, names: ['alphabet', 'google'],
    veto: ['google news', 'google search results', 'google it'] },
  { sym: 'META', quote: 'META', kind: 'equity', cats: ['stocks'], names: ['meta platforms', 'facebook', 'instagram'] },
  { sym: 'TSLA', quote: 'TSLA', kind: 'equity', cats: ['stocks'], safe: true, names: ['tesla'] },
  { sym: 'PLTR', quote: 'PLTR', kind: 'equity', cats: ['stocks'], safe: true, names: ['palantir'] },
  { sym: 'BABA', quote: 'BABA', kind: 'equity', cats: ['stocks'], safe: true, names: ['alibaba'] },
  { sym: 'AMD', quote: 'AMD', kind: 'equity', cats: ['stocks'], safe: true, names: ['advanced micro devices'] },
  { sym: 'INTC', quote: 'INTC', kind: 'equity', cats: ['stocks'], safe: true, names: ['intel'] },
  { sym: 'AVGO', quote: 'AVGO', kind: 'equity', cats: ['stocks'], safe: true, names: ['broadcom'] },
  { sym: 'TSM', quote: 'TSM', kind: 'equity', cats: ['stocks'], safe: true, names: ['tsmc', 'taiwan semiconductor'] },
  { sym: 'MU', quote: 'MU', kind: 'equity', cats: ['stocks'], names: ['micron'] },
  { sym: 'ARM', quote: 'ARM', kind: 'equity', cats: ['stocks'], names: ['arm holdings'] },
  { sym: 'SMCI', quote: 'SMCI', kind: 'equity', cats: ['stocks'], safe: true, names: ['super micro'] },
  { sym: 'QCOM', quote: 'QCOM', kind: 'equity', cats: ['stocks'], safe: true, names: ['qualcomm'] },
  { sym: 'ORCL', quote: 'ORCL', kind: 'equity', cats: ['stocks'], safe: true, names: ['oracle'] },
  { sym: 'CRM', quote: 'CRM', kind: 'equity', cats: ['stocks'], names: ['salesforce'] },
  { sym: 'ADBE', quote: 'ADBE', kind: 'equity', cats: ['stocks'], safe: true, names: ['adobe'] },
  { sym: 'NFLX', quote: 'NFLX', kind: 'equity', cats: ['stocks'], safe: true, names: ['netflix'] },
  { sym: 'DIS', quote: 'DIS', kind: 'equity', cats: ['stocks'], names: ['walt disney', 'disney'] },
  { sym: 'CSCO', quote: 'CSCO', kind: 'equity', cats: ['stocks'], safe: true, names: ['cisco'] },
  { sym: 'IBM', quote: 'IBM', kind: 'equity', cats: ['stocks'], safe: true },
  { sym: 'COIN', quote: 'COIN', kind: 'equity', cats: ['stocks', 'crypto'], names: ['coinbase'] },
  { sym: 'MSTR', quote: 'MSTR', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['microstrategy'] },
  { sym: 'HOOD', quote: 'HOOD', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['robinhood'] },
  { sym: 'MARA', quote: 'MARA', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['marathon digital', 'mara holdings'] },
  { sym: 'RIOT', quote: 'RIOT', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['riot platforms'] },
  { sym: 'CRCL', quote: 'CRCL', kind: 'equity', cats: ['stocks', 'crypto'], safe: true, names: ['circle internet'] },
  { sym: 'JPM', quote: 'JPM', kind: 'equity', cats: ['stocks'], safe: true, names: ['jpmorgan', 'jp morgan'] },
  { sym: 'GS', quote: 'GS', kind: 'equity', cats: ['stocks'], names: ['goldman sachs', 'goldman'] },
  { sym: 'MS', quote: 'MS', kind: 'equity', cats: ['stocks'], names: ['morgan stanley'] },
  { sym: 'BAC', quote: 'BAC', kind: 'equity', cats: ['stocks'], safe: true, names: ['bank of america'] },
  { sym: 'WFC', quote: 'WFC', kind: 'equity', cats: ['stocks'], safe: true, names: ['wells fargo'] },
  { sym: 'C', quote: 'C', kind: 'equity', cats: ['stocks'], names: ['citigroup', 'citibank'] },
  { sym: 'V', quote: 'V', kind: 'equity', cats: ['stocks'], names: ['visa inc'] },
  { sym: 'HSBC', quote: 'HSBC', kind: 'equity', cats: ['stocks'], safe: true },
  { sym: 'DB', quote: 'DB', kind: 'equity', cats: ['stocks'], names: ['deutsche bank'] },
  { sym: 'BLK', quote: 'BLK', kind: 'equity', cats: ['stocks'], names: ['blackrock'] },
  { sym: 'BRK-B', quote: 'BRK-B', kind: 'equity', cats: ['stocks'], names: ['berkshire hathaway', 'berkshire'] },
  { sym: 'MA', quote: 'MA', kind: 'equity', cats: ['stocks'], names: ['mastercard'] },
  { sym: 'PYPL', quote: 'PYPL', kind: 'equity', cats: ['stocks'], safe: true, names: ['paypal'] },
  { sym: 'XOM', quote: 'XOM', kind: 'equity', cats: ['stocks'], safe: true, names: ['exxon', 'exxonmobil'] },
  { sym: 'CVX', quote: 'CVX', kind: 'equity', cats: ['stocks'], safe: true, names: ['chevron'] },
  { sym: 'BA', quote: 'BA', kind: 'equity', cats: ['stocks'], names: ['boeing'] },
  { sym: 'LMT', quote: 'LMT', kind: 'equity', cats: ['stocks'], safe: true, names: ['lockheed martin'] },
  { sym: 'RTX', quote: 'RTX', kind: 'equity', cats: ['stocks'], safe: true, names: ['raytheon'] },
  { sym: 'F', quote: 'F', kind: 'equity', cats: ['stocks'], names: ['ford motor'] },
  { sym: 'GM', quote: 'GM', kind: 'equity', cats: ['stocks'], names: ['general motors'] },
  { sym: 'RIVN', quote: 'RIVN', kind: 'equity', cats: ['stocks'], safe: true, names: ['rivian'] },
  { sym: 'LCID', quote: 'LCID', kind: 'equity', cats: ['stocks'], safe: true, names: ['lucid group'] },
  { sym: 'NIO', quote: 'NIO', kind: 'equity', cats: ['stocks'], safe: true },
  { sym: 'BIDU', quote: 'BIDU', kind: 'equity', cats: ['stocks'], safe: true, names: ['baidu'] },
  { sym: 'JD', quote: 'JD', kind: 'equity', cats: ['stocks'], names: ['jd.com'] },
  { sym: 'PDD', quote: 'PDD', kind: 'equity', cats: ['stocks'], safe: true, names: ['pinduoduo', 'temu'] },
  { sym: 'WMT', quote: 'WMT', kind: 'equity', cats: ['stocks'], safe: true, names: ['walmart'] },
  { sym: 'COST', quote: 'COST', kind: 'equity', cats: ['stocks'], names: ['costco'] },
  { sym: 'NKE', quote: 'NKE', kind: 'equity', cats: ['stocks'], safe: true, names: ['nike'] },
  { sym: 'SBUX', quote: 'SBUX', kind: 'equity', cats: ['stocks'], safe: true, names: ['starbucks'] },
  { sym: 'MCD', quote: 'MCD', kind: 'equity', cats: ['stocks'], safe: true, names: ["mcdonald's", 'mcdonalds'] },
  { sym: 'UBER', quote: 'UBER', kind: 'equity', cats: ['stocks'], safe: true, names: ['uber technologies'] },
  { sym: 'ABNB', quote: 'ABNB', kind: 'equity', cats: ['stocks'], safe: true, names: ['airbnb'] },
  { sym: 'LLY', quote: 'LLY', kind: 'equity', cats: ['stocks'], safe: true, names: ['eli lilly'] },
  { sym: 'PFE', quote: 'PFE', kind: 'equity', cats: ['stocks'], safe: true, names: ['pfizer'] },
  { sym: 'MRNA', quote: 'MRNA', kind: 'equity', cats: ['stocks'], safe: true, names: ['moderna'] },
  { sym: 'NVO', quote: 'NVO', kind: 'equity', cats: ['stocks'], names: ['novo nordisk'] },
  { sym: 'UNH', quote: 'UNH', kind: 'equity', cats: ['stocks'], safe: true, names: ['unitedhealth'] },
];

/* --------------------------------------------------------------------- ETFs
 * The baskets a wire reaches for when a story is about a SECTOR or a COUNTRY rather than a
 * company. The reference tool tags a Korean selloff EWY and a chip rout SMH, which is the right
 * instinct: those are the tradeable expressions of those sentences. */
const ETF: AssetDef[] = [
  { sym: 'SPY', quote: 'SPY', kind: 'etf', cats: ['stocks'], safe: true },
  { sym: 'QQQ', quote: 'QQQ', kind: 'etf', cats: ['stocks'], safe: true },
  { sym: 'SMH', quote: 'SMH', kind: 'etf', cats: ['stocks'], safe: true, names: ['semiconductor etf'] },
  { sym: 'EWY', quote: 'EWY', kind: 'etf', cats: ['stocks'], safe: true, names: ['south korea etf'] },
  { sym: 'EWJ', quote: 'EWJ', kind: 'etf', cats: ['stocks'], safe: true, names: ['japan etf'] },
  { sym: 'FXI', quote: 'FXI', kind: 'etf', cats: ['stocks'], safe: true, names: ['china large-cap etf'] },
  { sym: 'IBIT', quote: 'IBIT', kind: 'etf', cats: ['stocks', 'crypto'], safe: true, names: ['ishares bitcoin trust'] },
  { sym: 'TLT', quote: 'TLT', kind: 'etf', cats: ['macro'], safe: true, names: ['long treasury etf'] },
  { sym: 'GLD', quote: 'GLD', kind: 'etf', cats: ['macro'], safe: true, names: ['gold etf'] },
];

/* -------------------------------------------------- commodities, FX, indices
 * Named the way the reference feed names them, because those labels are what a reader recognises
 * on a pill: CL and BRENTOIL rather than "Crude Oil WTI Front Month". */
const MACRO: AssetDef[] = [
  { sym: 'CL', quote: 'CL=F', kind: 'commodity', cats: ['macro'], names: ['wti', 'west texas intermediate'],
    veto: ['olive oil', 'palm oil', 'cooking oil', 'oil painting', 'snake oil', 'castor oil'] },
  { sym: 'BRENTOIL', quote: 'BZ=F', kind: 'commodity', cats: ['macro'], names: ['brent crude', 'brent'] },
  { sym: 'NATGAS', quote: 'NG=F', kind: 'commodity', cats: ['macro'], names: ['natural gas', 'nat gas'] },
  { sym: 'GOLD', quote: 'GC=F', kind: 'commodity', cats: ['macro'], names: ['gold', 'bullion'],
    veto: ['gold medal', 'gold rush', 'gold cup', 'golden globe'] },
  { sym: 'SILVER', quote: 'SI=F', kind: 'commodity', cats: ['macro'], names: ['silver'] },
  { sym: 'COPPER', quote: 'HG=F', kind: 'commodity', cats: ['macro'], names: ['copper'] },
  { sym: 'WHEAT', quote: 'ZW=F', kind: 'commodity', cats: ['macro'], names: ['wheat'] },
  { sym: 'DXY', quote: 'DX-Y.NYB', kind: 'fx', cats: ['macro'], safe: true, names: ['dollar index', 'greenback'] },
  { sym: 'JPY', quote: 'JPY=X', kind: 'fx', cats: ['macro'], safe: true, names: ['yen', 'japanese yen'] },
  { sym: 'EUR', quote: 'EURUSD=X', kind: 'fx', cats: ['macro'], names: ['the euro'] },
  { sym: 'GBP', quote: 'GBPUSD=X', kind: 'fx', cats: ['macro'], names: ['sterling'] },
  { sym: 'CNY', quote: 'CNY=X', kind: 'fx', cats: ['macro'], names: ['yuan', 'renminbi'] },
  { sym: 'CHF', quote: 'CHF=X', kind: 'fx', cats: ['macro'], names: ['swiss franc'] },
  { sym: 'KRW', quote: 'KRW=X', kind: 'fx', cats: ['macro'], names: ['korean won'] },
  { sym: 'MXN', quote: 'MXN=X', kind: 'fx', cats: ['macro'], names: ['mexican peso'] },
  { sym: 'TRY', quote: 'TRY=X', kind: 'fx', cats: ['macro'], names: ['turkish lira'] },
  { sym: 'SPX', quote: '^GSPC', kind: 'index', cats: ['stocks'], safe: true, names: ['s&p 500', 's&p500'] },
  { sym: 'NDX', quote: '^NDX', kind: 'index', cats: ['stocks'], safe: true, names: ['nasdaq 100'] },
  { sym: 'DJI', quote: '^DJI', kind: 'index', cats: ['stocks'], names: ['dow jones', 'the dow'] },
  { sym: 'RUT', quote: '^RUT', kind: 'index', cats: ['stocks'], names: ['russell 2000'] },
  { sym: 'VIX', quote: '^VIX', kind: 'index', cats: ['stocks'], safe: true, names: ['volatility index'] },
  { sym: 'N225', quote: '^N225', kind: 'index', cats: ['stocks'], names: ['nikkei'] },
  { sym: 'HSI', quote: '^HSI', kind: 'index', cats: ['stocks'], names: ['hang seng'] },
  { sym: 'DAX', quote: '^GDAXI', kind: 'index', cats: ['stocks'], safe: true },
  { sym: 'KOSPI', quote: '^KS11', kind: 'index', cats: ['stocks'], names: ['kospi'] },
  { sym: 'US10Y', quote: '^TNX', kind: 'rate', cats: ['macro'], names: ['10-year treasury', '10 year treasury', 'ten-year yield'] },
  { sym: 'US02Y', quote: '^IRX', kind: 'rate', cats: ['macro'], names: ['2-year treasury', 'two-year yield'] },
];

export const ASSETS: AssetDef[] = [...CRYPTO, ...EQUITY, ...ETF, ...MACRO];

export const BY_SYM = new Map(ASSETS.map((a) => [a.sym, a]));

/* ------------------------------------------------------------------- topics
 * A subject and the instruments it moves. Lower score than a name, and the reason the reference
 * tool can put CL and BRENTOIL under a Houthi headline that mentions neither.
 *
 * Every entry earns its place by being a phrase that is ABOUT the instrument rather than one that
 * merely co-occurs with it. "opec" is oil. "supply chain" is not. */
export const TOPICS: Array<{ phrase: string; syms: string[]; cats?: NewsCategory[] }> = [
  /* Bare 'oil' is the single highest-yield topic on these wires and the one most likely to be
     wrong, so it carries the vetoes for its other senses on CL itself. Everything a wire writes
     about crude - output, exports, logistics, a refiner's profit - reads as oil and nothing
     else. */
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
  { phrase: 'lng', syms: ['NATGAS'] },
  { phrase: 'gas output', syms: ['NATGAS'] },
  { phrase: 'gas flow', syms: ['NATGAS'] },
  { phrase: 'gas supply', syms: ['NATGAS'] },
  { phrase: 'gas pipeline', syms: ['NATGAS'] },
  { phrase: 'iran', syms: ['CL', 'BRENTOIL'], cats: ['world'] },
  { phrase: 'venezuela', syms: ['CL', 'BRENTOIL'], cats: ['world'] },
  { phrase: 'taiwan', syms: ['TSM', 'SMH'], cats: ['world'] },
  { phrase: 'chip export', syms: ['SMH', 'NVDA'], cats: ['stocks'] },
  { phrase: 'ukraine', syms: [], cats: ['world'] },
  { phrase: 'gaza', syms: [], cats: ['world'] },
  { phrase: 'sanction', syms: [], cats: ['world'] },
  { phrase: 'ceasefire', syms: [], cats: ['world'] },
  { phrase: 'federal reserve', syms: ['DXY', 'US10Y', 'SPX'], cats: ['macro'] },
  { phrase: 'the fed', syms: ['DXY', 'US10Y', 'SPX'], cats: ['macro'] },
  { phrase: 'fomc', syms: ['DXY', 'US10Y', 'SPX'], cats: ['macro'] },
  { phrase: 'powell', syms: ['DXY', 'US10Y', 'SPX'], cats: ['macro'] },
  { phrase: 'rate cut', syms: ['DXY', 'US10Y'], cats: ['macro'] },
  { phrase: 'rate hike', syms: ['DXY', 'US10Y'], cats: ['macro'] },
  { phrase: 'interest rate', syms: ['US10Y'], cats: ['macro'] },
  { phrase: 'inflation', syms: ['US10Y', 'GOLD'], cats: ['macro'] },
  { phrase: 'cpi', syms: ['US10Y', 'DXY'], cats: ['macro'] },
  { phrase: 'nonfarm payroll', syms: ['DXY', 'US10Y'], cats: ['macro'] },
  { phrase: 'jobless claims', syms: ['DXY', 'US10Y'], cats: ['macro'] },
  { phrase: 'treasury yield', syms: ['US10Y'], cats: ['macro'] },
  { phrase: 'treasury bill', syms: ['US10Y'], cats: ['macro'] },
  { phrase: 'bond market', syms: ['US10Y', 'TLT'], cats: ['macro'] },
  { phrase: 'bond yield', syms: ['US10Y', 'TLT'], cats: ['macro'] },
  { phrase: 'debt ceiling', syms: ['US10Y', 'SPX'], cats: ['macro'] },
  { phrase: 'government shutdown', syms: ['SPX', 'US10Y'], cats: ['macro'] },
  { phrase: 'jobs report', syms: ['DXY', 'US10Y'], cats: ['macro'] },
  { phrase: 'retail sales', syms: ['SPX'], cats: ['macro'] },
  { phrase: 'ppi', syms: ['US10Y'], cats: ['macro'] },
  { phrase: 'earnings season', syms: ['SPX'], cats: ['stocks'] },
  { phrase: 'ai boom', syms: ['NVDA', 'SMH'], cats: ['stocks'] },
  { phrase: 'ai capex', syms: ['NVDA', 'SMH'], cats: ['stocks'] },
  { phrase: 'boj', syms: ['JPY'], cats: ['macro'] },
  { phrase: 'bank of japan', syms: ['JPY'], cats: ['macro'] },
  { phrase: 'ecb', syms: ['EUR'], cats: ['macro'] },
  { phrase: 'european central bank', syms: ['EUR'], cats: ['macro'] },
  { phrase: 'bank of england', syms: ['GBP'], cats: ['macro'] },
  { phrase: "people's bank of china", syms: ['CNY'], cats: ['macro'] },
  { phrase: 'carry trade', syms: ['JPY'], cats: ['macro'] },
  { phrase: 'tariff', syms: ['SPX', 'DXY'], cats: ['macro', 'world'] },
  { phrase: 'trade talks', syms: ['SPX'], cats: ['macro', 'world'] },
  { phrase: 'stock market', syms: ['SPX'], cats: ['stocks'] },
  { phrase: 'wall street', syms: ['SPX'], cats: ['stocks'] },
  { phrase: 'chip stocks', syms: ['SMH'], cats: ['stocks'] },
  { phrase: 'chip rout', syms: ['SMH'], cats: ['stocks'] },
  { phrase: 'semiconductor', syms: ['SMH'], cats: ['stocks'] },
  { phrase: 'south korea', syms: ['EWY', 'KRW'], cats: ['world'] },
  { phrase: 'spot bitcoin etf', syms: ['BTC', 'IBIT'], cats: ['crypto'] },
  { phrase: 'bitcoin etf', syms: ['BTC', 'IBIT'], cats: ['crypto'] },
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
