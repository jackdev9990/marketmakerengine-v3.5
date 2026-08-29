/* WHICH HYPERLIQUID PERP IS THE CHART LOOKING AT.
 *
 * The chart is on a venue's own spelling - bybit BTCUSD, binance BTCUSDT, coinbase BTC-USD - and
 * Hyperliquid has its own, which is the bare base with a couple of conventions of its own. The
 * panel has to answer "can I trade what is on screen" before it renders anything, and it has to
 * answer it wrong NEVER: trading BTC because the chart said ETH is not a bug that gets a second
 * chance.
 *
 * So the mapping is: strip the quote, then look the base up in Hyperliquid's LIVE universe. There
 * is no table of coins in this file. The only guessing is the k-prefix, and it is checked against
 * the universe like everything else:
 *
 *   1000PEPE  ->  kPEPE      Hyperliquid prices the thousand-lot memecoins as kX; the other
 *   1MBABYDOGE -> kBABYDOGE  venues spell the same contract 1000X or 1MX.
 *
 * A base with no perp is a normal answer, not an error - most of what this site charts is not on
 * Hyperliquid. The panel says so and stays out of the way.
 */
import { tradableCoins } from './exchange.js';

/* Quote currencies, longest first so USDT is stripped before USD would match inside it. */
const QUOTES = ['USDT', 'USDC', 'USDE', 'PERP', 'USD', 'EUR', 'BTC', 'ETH'];

/**
 * The base asset of a venue symbol. Handles the three spellings this app charts: welded
 * (BTCUSDT), dashed (BTC-USD) and underscored (BTC_USDT), plus a trailing perpetual marker.
 */
export function baseOf(symbol) {
  if (!symbol) return '';
  const raw = String(symbol).trim();
  /* A HIP-3 asset is already Hyperliquid's own name, colon and all - hand it back UNTOUCHED,
     including its case. The dex prefix is lowercase and the ticker is upper ("xyz:SOXL"), and
     upper-casing the pair invents a market nobody lists. */
  if (raw.includes(':')) return raw;
  let s = raw.toUpperCase();
  s = s.replace(/[-_/]/g, '');
  s = s.replace(/\.P$/, '').replace(/PERP$/, '');
  for (const q of QUOTES) {
    if (s.length > q.length && s.endsWith(q)) return s.slice(0, -q.length);
  }
  return s;
}

/** The candidate Hyperliquid names for a base, in the order they should be tried. */
export function candidates(base) {
  const b = String(base || '').toUpperCase();
  if (!b) return [];
  const out = [b];
  const thousand = b.match(/^1000(.+)$/);
  if (thousand) out.push(`k${thousand[1]}`);
  const million = b.match(/^1M(.+)$/);
  if (million) out.push(`k${million[1]}`, `m${million[1]}`);
  /* The other direction: a venue that spells it bare where Hyperliquid uses the k-lot. */
  out.push(`k${b}`);
  if (b === 'XBT') out.push('BTC');
  return [...new Set(out)];
}

/* One resolution per (symbol, network) is plenty - the universe is cached upstream, but the
   string work and the array scan are not free on a symbol the panel re-checks on every repaint. */
const memo = new Map();

/**
 * Resolve a chart symbol to a tradable Hyperliquid coin, or null. Async because the answer is
 * checked against the live universe rather than assumed.
 */
export async function hlCoinFor(symbol) {
  const base = baseOf(symbol);
  if (!base) return null;
  if (memo.has(base)) return memo.get(base);
  let coins;
  try {
    coins = await tradableCoins();
  } catch {
    /* The universe is unreachable. Not knowing is not the same as "no", so this is not memoised
       and the next call asks again. */
    return null;
  }
  const set = new Set(coins);
  const hit = candidates(base).find((c) => set.has(c)) || null;
  memo.set(base, hit);
  return hit;
}

/**
 * THE MARKET FOR A PRACTICE ACCOUNT IS WHATEVER THE CHART IS SHOWING.
 *
 * Paper fills against the tape on screen, so it needs no exchange to have listed anything: a
 * Bybit inverse, a Binance perp, a Coinbase spot pair, one of Hyperliquid's own equity or
 * commodity markets, or something none of them carry - if this application can draw it, you can
 * practise on it. Requiring a Hyperliquid perp here was a live-trading rule applied to a mode that
 * never reaches an exchange, and it left most of what this site charts untradable on a balance
 * that is not real.
 *
 * The Hyperliquid name is still PREFERRED when there is one, so a position opened in practice on
 * BTC is the same row as a position opened live on BTC, and the size precision comes from the
 * venue rather than from a guess.
 */
export async function paperCoinFor(symbol) {
  return (await hlCoinFor(symbol)) || baseOf(symbol) || null;
}

/**
 * How many decimals a size is quoted to, when no exchange is there to say. Derived from the price,
 * because that is what the answer actually depends on: a five-figure asset is traded in
 * ten-thousandths and a two-dollar one is not. The rungs match what Hyperliquid uses for assets in
 * each band, so a market it DOES list rounds the same way in practice as it would live.
 */
export function guessSzDecimals(price) {
  const p = Number(price);
  if (!Number.isFinite(p) || p <= 0) return 2;
  if (p >= 10_000) return 5;
  if (p >= 1_000) return 4;
  if (p >= 100) return 3;
  if (p >= 1) return 2;
  if (p >= 0.01) return 1;
  return 0;
}

/** Drop the memo - the universe differs between testnet and mainnet, so a switch clears it. */
export function resetSymbolMemo() { memo.clear(); }

/**
 * How many of the venue's units make one Hyperliquid unit. A chart showing 1000PEPE against a
 * kPEPE perp is showing the same price for the same lot, so this is 1 in every case we map today
 * - it exists so a future asymmetric mapping has one place to live rather than being discovered
 * inside a size calculation.
 */
export const unitRatio = () => 1;
