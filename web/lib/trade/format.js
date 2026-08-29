/* Hyperliquid's number rules, and the order id that makes a double-click harmless.
 *
 * PRICE: at most 5 significant figures AND at most (6 - szDecimals) decimal places on a perp.
 * Integers are always accepted. SIZE: rounded to szDecimals. Break either and the exchange
 * rejects the order, which at least is loud; round the wrong WAY and it fills at a price nobody
 * asked for, which is not.
 *
 * That is what `mode` is for, and it is the whole reason this is not one Math.round:
 *   up      never below the target - a marketable BUY has to still cross the book.
 *   down    never above it - a SELL price, and a reduce-only SIZE, which must never exceed the
 *           position it is closing or the close flips into a new position on the other side.
 *   nearest a price the user typed, where the nearest tick is what they meant.
 *
 * Ported unchanged in behaviour from the HyperDiscipline routing tier, where these rules were
 * written against HL's docs and audited. Pure functions: no network, no signing, no clock.
 */
const MAX_DECIMALS_PERP = 6;

function roundDir(n, decimals, mode) {
  const f = 10 ** decimals;
  const x = n * f;
  const r = mode === 'up' ? Math.ceil(x) : mode === 'down' ? Math.floor(x) : Math.round(x);
  return r / f;
}

function sigFigsDir(n, sig, mode) {
  if (n === 0) return 0;
  const digits = Math.floor(Math.log10(Math.abs(n))) + 1;
  return roundDir(n, sig - digits, mode);
}

export function normalizePrice(px, szDecimals, mode = 'nearest') {
  const n = Number(px);
  if (!Number.isFinite(n) || n <= 0) return null;
  const maxDec = Math.max(0, MAX_DECIMALS_PERP - Number(szDecimals || 0));
  return roundDir(sigFigsDir(n, 5, mode), maxDec, mode);
}

export function normalizeSize(sz, szDecimals, mode = 'nearest') {
  const n = Number(sz);
  if (!Number.isFinite(n) || n <= 0) return null;
  return roundDir(n, Math.max(0, Number(szDecimals || 0)), mode);
}

/** Coin-unit size from a USD notional at a price. */
export function sizeFromUsd(usd, price, szDecimals, mode = 'nearest') {
  const u = Number(usd);
  const p = Number(price);
  if (!Number.isFinite(u) || !Number.isFinite(p) || p <= 0) return null;
  return normalizeSize(u / p, szDecimals, mode);
}

/**
 * A 128-bit client order id. ONE per order INTENT, reused on every retry of that intent, so a
 * double-click, a re-render or a resent request cannot become a second position. The caller owns
 * it - generate it when the human presses the button, not inside the send.
 */
export function makeCloid() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return '0x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/* --------------------------------------------------------------------- print
 * Display helpers. The panel prints money next to a chart that already prints money, so these
 * follow the same rule the axis does: the decimals a number actually has, not a fixed two. */

/** Price for display at the instrument's own precision. */
export function fmtPx(px, szDecimals) {
  const n = Number(px);
  if (!Number.isFinite(n)) return '-';
  const dp = Math.max(0, Math.min(6, MAX_DECIMALS_PERP - Number(szDecimals || 0)));
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dp });
}

/** USD, two decimals under a thousand and none above - the way a terminal prints equity. */
export function fmtUsd(v, { sign = false } = {}) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '-';
  const dp = Math.abs(n) >= 1000 ? 2 : Math.abs(n) >= 1 ? 2 : 4;
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const lead = n < 0 ? '-' : sign ? '+' : '';
  return `${lead}$${s}`;
}

/** Coin size at szDecimals, trailing zeros trimmed. */
export function fmtSize(sz, szDecimals) {
  const n = Number(sz);
  if (!Number.isFinite(n)) return '-';
  const dp = Math.max(0, Math.min(8, Number(szDecimals || 0)));
  return n.toFixed(dp).replace(/\.?0+$/, '') || '0';
}

export function fmtPct(v, { sign = true, dp = 2 } = {}) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '-';
  return `${sign && n > 0 ? '+' : ''}${n.toFixed(dp)}%`;
}
