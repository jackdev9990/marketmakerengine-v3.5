/* The HyperDiscipline liquidation map PAGE, ported.
 *
 * Asked for by name, repeatedly, and finally in the plainest terms available: "why does it say a
 * search engine at the top and then BTC SOL and all the crypto pairs at the top left? This is not
 * hyperdiscipline. I want the same liquidation heatmap page that was on hyperdiscipline."
 *
 * Everything he is describing is OUR chrome - a search field, a rail of coin chips, a row of tabs -
 * bolted above a canvas. His page had none of it. It is a centred column: an icon, a title, the
 * mark, one sentence saying what you are looking at, three cluster cards, and a table of levels.
 * That is the whole page. The reason it reads as finished and ours reads as generated is not the
 * colours or the font; it is that his page is a DOCUMENT with a hierarchy, and ours was a control
 * panel with a picture in it.
 *
 * Source: HyperDiscipline/src/components/LiquidationMapPage.jsx, with the cluster maths from
 * lib/trade/liquidationHeat.js. Ported measurement for measurement - the 1100px column, the 20px
 * 650-weight title, the 12.5px sentence at a 640px measure, the 180px-basis cards, the
 * 1.4fr/96/80/96/110 grid, the 8.5px LONG/SHORT badge at 0.04em, the 7%-tint size bar behind each
 * row, the liquidation price in HD.warn. Where a number here looks arbitrary it is because it is
 * his, and it is copied rather than re-derived.
 *
 * WHAT IS DIFFERENT, and only this: his universe was "your wallet plus your watchlist", because a
 * broad-market index did not exist yet - his own note says so and says the swap is a change of
 * address source alone. Ours is the whole Hyperliquid whale sweep, which is the thing that page
 * was waiting for. The layout does not change.
 */

import { lucide } from './icons.js';import { listState } from './list-states.js';
import { openLiqLevel } from './liqmap-panel.js';
import { openWallet } from './wallet-window.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* His formatters, to the digit. A page that prints $77,221 in one place and $77,220.50 in another
   is the kind of thing that reads as unfinished without anybody being able to say why.
   Deliberately NOT exported: `fmtUsd` is a generic enough name that lib/liqheat.js takes one as a
   PARAMETER, and an export of the same name makes every reference to it ambiguous to a reader and
   to verify:refs. Nothing outside this page needs them. */
function fmtPx(n) {
  if (!Number.isFinite(n)) return '—';
  const dp = n >= 1000 ? 0 : n >= 1 ? 2 : 5;
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: dp })}`;
}
function fmtUsd(n) {
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}
const shortAddr = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '');
const ticker = (c) => (c && String(c).includes(':') ? String(c).split(':').slice(1).join(':') : c || '');

/** Signed % distance of a liq price from the mark. Negative is below. */
export function distancePct(liqPx, mark) {
  if (!Number.isFinite(mark) || mark <= 0 || !Number.isFinite(liqPx)) return null;
  return ((liqPx - mark) / mark) * 100;
}

/**
 * His heat buckets: liq prices grouped into zones half a per cent of the mark wide, summed by
 * notional, densest first - "the brightest bands on a heatmap", in his words.
 *
 * Ours arrive already bucketed by the sweep, at a step the server chose, so this re-buckets onto
 * HIS width rather than trusting whatever the server picked. Otherwise the cards would describe a
 * different band on every coin, which is exactly the sort of drift that makes a page feel loose.
 */
export function heatBuckets(levels, mark, bucketFrac = 0.005) {
  if (!Number.isFinite(mark) || mark <= 0 || !levels || !levels.length) return [];
  const width = mark * bucketFrac;
  const byIdx = new Map();
  for (const l of levels) {
    if (!Number.isFinite(l.liqPx) || l.liqPx <= 0) continue;
    const idx = Math.floor(l.liqPx / width);
    const cur = byIdx.get(idx) || { idx, notional: 0, count: 0, longNotional: 0, shortNotional: 0 };
    cur.notional += l.notional;
    cur.count += 1;
    if (l.isLong) cur.longNotional += l.notional;
    else cur.shortNotional += l.notional;
    byIdx.set(idx, cur);
  }
  return [...byIdx.values()]
    .map((b) => ({
      priceLo: b.idx * width,
      priceHi: (b.idx + 1) * width,
      notional: b.notional,
      count: b.count,
      longNotional: b.longNotional,
      shortNotional: b.shortNotional,
    }))
    .sort((a, b) => b.notional - a.notional);
}

/* A liquidation price this far from the mark is not a liquidation price.
 *
 * Hyperliquid reports some of these as nonsense - an account whose position reads a liquidation at
 * $4,240 against a $77,301 mark, or at 163 billion. His page never had to care: its universe was a
 * couple of dozen wallets somebody had chosen. Ours is every whale on the venue, so the first
 * screen of a price-sorted board was the ten most absurd numbers in the dataset, which is a bad
 * enough first impression to explain a lot of "it looks sloppy" on its own. */
const SANE_MULT = 20;

/**
 * The sweep's topLong/topShort rows, in the shape his page reads.
 *
 * `fallbackMark` is the last traded price, and it is not a nicety: with no mark at all the sanity
 * filter cannot run, the distance column has nothing to measure against and the sort falls back to
 * price ascending - so a single refused mark turns the first screen into the ten most absurd
 * numbers in the dataset. Hyperliquid's refusals are bursty and global, so that is not rare.
 */
export function levelsOf(map, fallbackMark) {
  if (!map) return [];
  const mark = Number(map.mark) || Number(fallbackMark) || 0;
  const rows = [];
  for (const [list, isLong] of [[map.topLong, true], [map.topShort, false]]) {
    for (const r of list || []) {
      const liqPx = Number(r.liqPx);
      const notional = Number(r.notional);
      if (!Number.isFinite(liqPx) || liqPx <= 0 || !Number.isFinite(notional)) continue;
      if (mark && (liqPx < mark / SANE_MULT || liqPx > mark * SANE_MULT)) continue;
      rows.push({
        address: r.address,
        label: null,
        isLong,
        liqPx,
        notional,
        size: notional / liqPx,
        leverage: Number(r.leverage) || 0,
      });
    }
  }
  /* NEAREST THE MARK FIRST, which is the one place this departs from his sort.
   *
   * He sorted by liquidation price ascending, and on a hand-picked set of wallets that reads as an
   * ordered ladder. On the whole venue it puts the furthest, least relevant levels at the top of
   * the page - the question a liquidation map is opened to answer is "what is CLOSE", and the
   * answer should not be forty rows down. */
  if (!mark) return rows.sort((a, b) => a.liqPx - b.liqPx);
  return rows.sort((a, b) => Math.abs(a.liqPx - mark) - Math.abs(b.liqPx - mark));
}

/* How many rows the board shows before the button. His page listed everything because his universe
   was a couple of dozen wallets; ours is a couple of hundred, and a page you have to scroll for a
   minute to reach the end of is its own kind of sloppy. */
const PAGE = 40;

/**
 * Build the page into `host`.
 *
 * @param host   the element to fill
 * @param opts   { coin, map, onCoin }  map is a /api/liqmap payload
 */
export function renderLiqPage(host, opts = {}) {
  const { coin, map } = opts;
  host.textContent = '';
  const root = el('div', 'lp-root');
  const wrap = el('div', 'lp-wrap');
  root.appendChild(wrap);
  host.appendChild(root);

  /* What the venue says, or the last price the chart has, or nothing. The page prints an em dash
     for a mark it does not have; what it must not do is rank and filter as though every level were
     as plausible as every other. */
  const mark = Number(map?.mark) || Number(opts.mark) || null;

  /* ---- header: icon, title, coin, and the mark on the right ---- */
  const head = el('div', 'lp-head');
  const icon = el('span', 'lp-icon');
  icon.appendChild(lucide('zap', 15));
  head.appendChild(icon);
  head.appendChild(el('h1', 'lp-title', 'Liquidation map'));
  head.appendChild(el('span', 'lp-coin', ticker(coin)));
  const markWrap = el('span', 'lp-mark');
  markWrap.appendChild(el('span', null, 'Mark '));
  markWrap.appendChild(el('span', 'lp-markval', fmtPx(mark)));
  head.appendChild(markWrap);
  wrap.appendChild(head);

  wrap.appendChild(el('p', 'lp-lede',
    'Where the largest Hyperliquid accounts get liquidated, from live on-chain positions. '
    + 'Longs liquidate below price and their exit is forced selling; shorts liquidate above and '
    + 'theirs is forced buying. Click a level to open the wallet behind it.'));

  if (!map) {
    wrap.appendChild(listState({ icon: 'clock', message: `Reading positions for ${ticker(coin)}…` }));
    return root;
  }

  const levels = levelsOf(map, mark);
  if (!levels.length) {
    wrap.appendChild(listState({
      icon: 'search',
      message: `No tracked account holds an open ${ticker(coin)} position with a liquidation price right now.`,
    }));
    return root;
  }

  /* ---- cluster summary: the three densest zones ---- */
  /* THE CARDS DESCRIBE WALLS WITHIN REACH, not the biggest number in the dataset.
   *
   * Ranked by notional alone, "Largest cluster" came out as a band sixty-two per cent below price:
   * true, and useless - nobody trades against a wall the market would need a year to reach, and a
   * summary whose headline is irrelevant is worse than no summary. Within a quarter either way is
   * the range a cascade can actually cover, and the distance is printed so the reader never has to
   * work it out from two prices. */
  const REACH = 0.25;
  const buckets = heatBuckets(levels, mark)
    .filter((b) => !mark || Math.abs((b.priceLo + b.priceHi) / 2 - mark) <= mark * REACH)
    .slice(0, 3);
  if (buckets.length) {
    const cards = el('div', 'lp-cards');
    buckets.forEach((b, i) => {
      const longHeavy = b.longNotional >= b.shortNotional;
      const card = el('div', 'lp-card');
      card.appendChild(el('div', 'lp-cardlbl', i === 0 ? 'Largest cluster' : 'Cluster'));
      const px = el('div', 'lp-cardpx');
      px.appendChild(el('span', null, `${fmtPx(b.priceLo)} – ${fmtPx(b.priceHi)}`));
      const d = distancePct((b.priceLo + b.priceHi) / 2, mark);
      if (d != null) px.appendChild(el('span', 'lp-carddist', `${d >= 0 ? '+' : ''}${d.toFixed(1)}%`));
      card.appendChild(px);
      card.appendChild(el('div', `lp-cardsub ${longHeavy ? 'long' : 'short'}`,
        `${fmtUsd(b.notional)} · ${b.count} ${b.count === 1 ? 'position' : 'positions'}`));
      cards.appendChild(card);
    });
    wrap.appendChild(cards);
  }

  /* ---- levels board ---- */
  const board = el('div', 'lp-board');
  const hdr = el('div', 'lp-row lp-hdr');
  /* A HEADER CELL CARRIES ITS COLUMN'S CLASS. Under 720px the board drops to three columns and
     hides .lp-size and .lp-not - the header did not name its columns, so its five labels stayed
     while the rows had three, and the header wrapped onto a second line. Naming them means the
     one media query governs both, and a fourth column added later cannot desynchronise them. */
  for (const [t, cls] of [['Wallet', ''], ['Liq. price', 'r'], ['Distance', 'r'], ['Size', 'lp-size r'], ['Notional', 'lp-not r']]) {
    hdr.appendChild(el('span', cls, t));
  }
  board.appendChild(hdr);

  const maxNotional = levels.reduce((m, l) => Math.max(m, l.notional), 0);
  let shown = 0;
  const body = el('div', 'lp-body');
  board.appendChild(body);

  const more = el('button', 'lp-more');
  more.type = 'button';

  const addRows = () => {
    const slice = levels.slice(shown, shown + PAGE);
    for (const l of slice) {
      const dist = distancePct(l.liqPx, mark);
      const pct = maxNotional > 0 ? Math.min(100, (l.notional / maxNotional) * 100) : 0;
      const row = el('button', `lp-row lp-lrow ${l.isLong ? 'long' : 'short'}`);
      row.type = 'button';
      row.title = 'Open the wallet';
      /* THE SIZE BAR IS BEHIND THE ROW, at seven per cent. Loud enough to rank the list at a
         glance, quiet enough that it is never mistaken for a control. */
      const fill = el('span', 'lp-fill');
      fill.style.width = `${pct}%`;
      row.appendChild(fill);

      const who = el('span', 'lp-who');
      who.appendChild(el('span', `lp-badge ${l.isLong ? 'long' : 'short'}`, l.isLong ? 'LONG' : 'SHORT'));
      who.appendChild(el('span', 'lp-addr', l.label || shortAddr(l.address)));
      if (l.leverage) who.appendChild(el('span', 'lp-lev', `${l.leverage}x`));
      row.appendChild(who);

      row.appendChild(el('span', 'lp-liq r', fmtPx(l.liqPx)));
      const near = dist != null && Math.abs(dist) < 5;
      row.appendChild(el('span', `lp-dist r${near ? ' near' : ''}`,
        dist == null ? '—' : `${dist >= 0 ? '+' : ''}${dist.toFixed(1)}%`));
      row.appendChild(el('span', 'lp-size r', l.size.toLocaleString('en-US', { maximumFractionDigits: 4 })));
      row.appendChild(el('span', 'lp-not r', fmtUsd(l.notional)));

      /* A row opens the WALLET, which is his page's own behaviour. The level drill-in - everyone
         sitting at that price - is what the price cell opens, because those are two different
         questions and his page only had room for one of them. */
      row.addEventListener('click', (e) => {
        if (e.target && e.target.classList.contains('lp-liq')) {
          const step = Number(map.bucketSize) || 1;
          openLiqLevel({
            price: Math.round(l.liqPx / step) * step,
            longNotional: l.isLong ? l.notional : 0,
            shortNotional: l.isLong ? 0 : l.notional,
          }, map);
          return;
        }
        if (l.address) openWallet(l.address);
      });
      body.appendChild(row);
    }
    shown += slice.length;
    const left = levels.length - shown;
    more.hidden = left <= 0;
    more.textContent = `Show ${Math.min(PAGE, left)} more`;
  };
  addRows();
  more.addEventListener('click', addRows);
  wrap.appendChild(board);
  wrap.appendChild(more);

  wrap.appendChild(el('p', 'lp-foot',
    `${levels.length} open positions across ${map.whaleCount || 0} Hyperliquid accounts, `
    + 'refreshed as the sweep reads them. Every level is a real account’s liquidation price, '
    + 'not a leverage model.'));
  return root;
}
