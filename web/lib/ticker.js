/* How an instrument's name is SET.
 *
 * A ticker is the string this product says most often - in the toolbar, in every tab, in the
 * picker, in a watchlist row, on a wallet's positions - and it was set as six or seven capitals
 * at one weight with no join. That is a wall: BTCUSD, BTCPERP and BTCUSDT differ only in their
 * tail, so a column of them reads as one texture and each row has to be spelled out. It is also
 * the specific thing that made the picker look like nobody had designed it.
 *
 * Every venue's own screen solves this the same way, and so does this: the ASSET in full ink, the
 * SETTLEMENT half a step back. Same string, same order, nothing added - the eye is simply given
 * the join. Set in the UI face rather than a monospace, because a name is not a column of digits.
 *
 * The split lives here rather than in the picker that first needed it, because the toolbar, the
 * tab strip and the wallet views all say the same names and a second copy of this rule would be a
 * second answer to it within a week.
 */

/* The settlement halves this product actually meets, longest first so USDT wins over USD and
   USD_PERP wins over USD. Not a guess at every quote currency in existence: a tail that is not
   recognised is left attached to the asset, which prints the name exactly as it always did. */
const QUOTES = [
  'USD_PERP', 'USDT', 'USDC', 'USDE', 'BUSD', 'PERP', 'USD', 'EUR', 'GBP', 'JPY', 'BTC', 'ETH',
];

/**
 * Split a symbol into [asset, settlement].
 *
 * @param {string} shown  the name as displayed - HIP-3 assets arrive here already stripped of
 *                        their `dex:` prefix, because that prefix is routing, not identity
 * @param {string} [base] the catalogue's own base when the caller has it. Authoritative: it is
 *                        the venue's answer rather than this file's guess, and it is the only
 *                        way to be right about a pair like ETHBTC, whose asset and settlement
 *                        are both in the list below.
 * @returns {[string, string]} the second half is '' when there is nothing to set back
 */
export function tickerParts(shown, base) {
  const s = String(shown ?? '');
  const b = String(base ?? '').toUpperCase();
  if (b && s.length > b.length && s.toUpperCase().startsWith(b)) {
    return [s.slice(0, b.length), s.slice(b.length)];
  }
  if (!b) {
    const up = s.toUpperCase();
    for (const q of QUOTES) {
      /* The whole string being the quote is not a pair - USD alone is an asset here, not USD
         quoted in nothing - so a split has to leave something on both sides. */
      if (up.length > q.length && up.endsWith(q)) return [s.slice(0, s.length - q.length), s.slice(-q.length)];
    }
  }
  return [s, ''];
}

/**
 * Fill an element with a split ticker. Returns the element, so it can be created and filled in
 * one expression the way the rest of this codebase builds nodes.
 *
 * @param {HTMLElement} host  emptied first: this is the whole of its content
 * @param {string} shown
 * @param {string} [base]
 * @param {string} [cls]  the class prefix. One name for one rule: `tk` everywhere, unless a
 *                        surface genuinely needs its own hover behaviour.
 */
export function setTicker(host, shown, base, cls = 'tk') {
  const [asset, settle] = tickerParts(shown, base);
  host.textContent = '';
  /* The halves are two elements and most hosts here are flex rows with a gap, which would open a
     word space in the middle of one word - "BTC USD" instead of BTCUSD. The marker closes it,
     rather than every caller remembering to. */
  host.classList.add('tk');
  const a = document.createElement('span');
  a.className = `${cls}-base`;
  a.textContent = asset;
  host.appendChild(a);
  if (settle) {
    const q = document.createElement('span');
    q.className = `${cls}-quote`;
    q.textContent = settle;
    host.appendChild(q);
  }
  return host;
}

/* THE COIN A BASE NAME REFERS TO, for the initials drawn where an asset has no art.
 *
 * A perpetual venue rescales a cheap coin so its tick is usable - 1000PEPE, kBONK, 1000000BABYDOGE
 * are one coin quoted in bundles - and the first three characters of the string are then "100",
 * which is a mark that names a multiplier rather than an asset. The server files the art the same
 * way (server/logos.ts); this is the client's half of the same rule. */
export const assetOf = (base) => String(base ?? '').toUpperCase()
  .replace(/^(1000+|1M|1B|K)(?=[A-Z]{2,})/, '') || String(base ?? '');

/* A STABLE HUE FOR AN ASSET WITH NO ART. The fallback mark must be the same colour every time
 * that asset is drawn - a coin whose mark flickers between hues reads as broken - so the colour
 * is derived from the name itself, hashed round 360. */
export const hueOf = (key) => {
  let h = 0;
  for (const ch of String(key ?? '')) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
};
