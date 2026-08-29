/* The Web directory: the other tools a desk actually keeps open.
 *
 * Modelled on the reference terminal's own Web Favorites page - a name on the left and what it IS
 * on the right - with the Hyperliquid tools it predates put first, because this product is a
 * Hyperliquid order-flow site before it is a general one.
 *
 * Short on purpose, and it has to fit ONE screen without scrolling. A directory you scroll is a
 * directory you search instead, at which point the browser's own address bar has already won. The
 * bar for inclusion is "a desk actually keeps this open" - which is why a competitor's charting
 * product and a stats page that is really the exchange's own site are not here.
 *
 * ONE HONEST DIFFERENCE, stated on the page rather than discovered: the reference embeds a
 * Chromium and opens these inside itself. This is a web page, and almost every site here refuses
 * to be framed - X-Frame-Options and frame-ancestors exist precisely to stop it. So these open in
 * a new tab. Pretending otherwise would produce a grid of blank rectangles.
 */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Grouped as the reference groups them, with Hyperliquid first because that is what this site is
 * for. Every entry is a tool someone reading order flow plausibly has open; none of them are
 * affiliate links and none of them are ours. */
/* Three groups, not four: the owner cut the Hyperliquid section - "just add them under the
 * other ones" - so the exchange lives with the exchanges and its tools live with their kinds. */
export const WEB_GROUPS = [
  {
    title: 'Charting and analytics',
    links: [
      { name: 'TradingView', what: 'Charting', url: 'https://www.tradingview.com/chart/' },
      { name: 'Hyperdash', what: 'Hyperliquid positions and leaderboard', url: 'https://hyperdash.info' },
      { name: 'Aggr.trade', what: 'Aggregated tape', url: 'https://aggr.trade' },
      { name: 'Coinglass', what: 'Liquidations, funding, OI', url: 'https://www.coinglass.com' },
      { name: 'Velo', what: 'Futures data', url: 'https://velo.xyz' },
      { name: 'Laevitas', what: 'Derivatives analytics', url: 'https://app.laevitas.ch' },
    ],
  },
  {
    title: 'Research and on-chain',
    links: [
      { name: 'Arkham', what: 'Entity attribution', url: 'https://intel.arkm.com' },
      { name: 'Hypurrscan', what: 'Hyperliquid explorer', url: 'https://hypurrscan.io' },
      { name: 'DefiLlama', what: 'TVL and chain data', url: 'https://defillama.com' },
      { name: 'Glassnode', what: 'On-chain metrics', url: 'https://studio.glassnode.com' },
    ],
  },
  {
    title: 'Exchanges',
    links: [
      { name: 'Hyperliquid', what: 'Perps DEX', url: 'https://app.hyperliquid.xyz/trade' },
      { name: 'Bybit', what: 'Futures', url: 'https://www.bybit.com/trade/usdt/BTCUSDT' },
      { name: 'Binance Futures', what: 'Futures', url: 'https://www.binance.com/en/futures/BTCUSDT' },
      { name: 'Coinbase', what: 'Spot', url: 'https://www.coinbase.com/advanced-trade/spot/BTC-USD' },
    ],
  },
];

/** Build the directory into `host`. */
export function renderWebLinks(host) {
  const root = el('div', 'weblinks');

  /* Each group is its own BLOCK, read top to bottom. The first pass poured heads and rows into
     one two-column grid, which interleaved neighbouring groups' rows side by side - two lists
     shuffled together, and it read as exactly that. A block per group keeps every list vertical;
     the blocks sit beside each other, which is how a directory fits one screen without a single
     row of it running sideways. */
  for (const group of WEB_GROUPS) {
    const block = el('div', 'wd-group');
    block.appendChild(el('div', 'wd-head', group.title));
    for (const l of group.links) {
      /* A real anchor, not a div with a click handler: middle-click, copy-link and open-in-window
         are things people do to a list of links, and only an anchor gives them away for free. */
      const a = el('a', 'wd-row');
      a.href = l.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.appendChild(el('span', 'wd-name', l.name));
      a.appendChild(el('span', 'wd-what', l.what));
      block.appendChild(a);
    }
    root.appendChild(block);
  }

  root.appendChild(el('div', 'wd-note',
    'These open in a new tab. The desktop terminal this borrows from embeds a browser and opens '
    + 'them inside itself; a web page cannot, because almost every site here refuses to be framed.'));

  host.appendChild(root);
  return root;
}
