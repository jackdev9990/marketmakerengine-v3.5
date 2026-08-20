/* The Web directory: the other tools a desk actually keeps open.
 *
 * Modelled on the reference terminal's own Web Favorites page - the same three groups in the same
 * order, a name on the left and what it IS on the right - with the Hyperliquid tools it predates
 * added, because this product is a Hyperliquid order-flow site before it is a general one.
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
export const WEB_GROUPS = [
  {
    title: 'Hyperliquid',
    links: [
      { name: 'Hyperliquid', what: 'The exchange', url: 'https://app.hyperliquid.xyz/trade' },
      { name: 'Hyperdash', what: 'Positions, leaderboard, analytics', url: 'https://hyperdash.info' },
      { name: 'Hypurrscan', what: 'On-chain explorer', url: 'https://hypurrscan.io' },
      { name: 'HyperStats', what: 'Protocol statistics', url: 'https://hyperliquid.xyz' },
    ],
  },
  {
    title: 'Charting and analytics',
    links: [
      { name: 'TradingView', what: 'Charting', url: 'https://www.tradingview.com/chart/' },
      { name: 'Exocharts', what: 'Order flow', url: 'https://exocharts.com' },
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
      { name: 'DefiLlama', what: 'TVL and chain data', url: 'https://defillama.com' },
      { name: 'Etherscan', what: 'Ethereum explorer', url: 'https://etherscan.io' },
      { name: 'Glassnode', what: 'On-chain metrics', url: 'https://studio.glassnode.com' },
      { name: 'Messari', what: 'Research', url: 'https://messari.io' },
    ],
  },
  {
    title: 'Exchanges',
    links: [
      { name: 'Bybit', what: 'Futures', url: 'https://www.bybit.com/trade/usdt/BTCUSDT' },
      { name: 'Binance Futures', what: 'Futures', url: 'https://www.binance.com/en/futures/BTCUSDT' },
      { name: 'Coinbase', what: 'Spot', url: 'https://www.coinbase.com/advanced-trade/spot/BTC-USD' },
      { name: 'OKX', what: 'Futures / spot', url: 'https://www.okx.com/trade-swap/btc-usdt-swap' },
    ],
  },
];

/** Build the directory into `host`. */
export function renderWebLinks(host) {
  const root = el('div', 'weblinks');

  for (const group of WEB_GROUPS) {
    root.appendChild(el('div', 'wl-head', group.title));
    for (const l of group.links) {
      /* A real anchor, not a div with a click handler: middle-click, copy-link and open-in-window
         are things people do to a list of links, and only an anchor gives them away for free. */
      const a = el('a', 'wl-row');
      a.href = l.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.appendChild(el('span', 'wl-name', l.name));
      a.appendChild(el('span', 'wl-what', l.what));
      root.appendChild(a);
    }
  }

  root.appendChild(el('div', 'wl-note',
    'These open in a new tab. The desktop terminal this borrows from embeds a browser and opens '
    + 'them inside itself; a web page cannot, because almost every site here refuses to be framed.'));

  host.appendChild(root);
  return root;
}
