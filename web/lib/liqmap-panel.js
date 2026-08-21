/* The liquidation map's summary panel.
 *
 * The overlay answers "where are the levels". This answers "how big, whose, and how far" - which
 * a bar drawn against a price axis genuinely cannot, because the one column that decides whether a
 * level matters is its DISTANCE from here. A $71M long liquidation is interesting; a $71M long
 * liquidation three per cent below price is a different fact, and the difference between them is
 * whether it can be reached today.
 *
 * A window rather than a docked side panel: the chart's width is the product, and a permanent
 * column stealing two hundred pixels of it to show six rows is a bad trade for anyone not
 * currently asking this question.
 */

import { openWindow } from './window.js';
import { summary, currentError, positionsAt, markPrice } from './liqmap.js';
import { openWallet } from './wallet-window.js';

const WIN_ID = 'liqmap-panel';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** One side's total, with a share bar under it. */
function totalRow(label, usd, share, cls) {
  const row = el('div', 'lm-total');
  const head = el('div', 'lm-total-head');
  head.append(el('span', `lm-side ${cls}`, label), el('span', 'lm-total-usd', usd));
  row.appendChild(head);
  const track = el('div', 'lm-share');
  const fill = el('i', cls);
  /* Share of the COMBINED total, so the two bars are comparable. Two bars each scaled to their
     own maximum both run full width and say nothing about which side is heavier. */
  fill.style.width = `${Math.round(share * 100)}%`;
  track.appendChild(fill);
  row.appendChild(track);
  return row;
}

function liqRows(rows, cls) {
  const wrap = el('div', 'lm-rows');
  if (!rows.length) {
    wrap.appendChild(el('div', 'lm-empty', 'none'));
    return wrap;
  }
  for (const r of rows) {
    const row = el('div', 'lm-row');
    row.appendChild(el('span', 'lm-addr', r.short));
    row.appendChild(el('span', 'lm-px', `@ ${r.liqPx.toLocaleString(undefined, { maximumFractionDigits: 2 })}`));
    /* Signed, and coloured by DIRECTION rather than by side: what matters at a glance is whether
       this level sits above you or below you. */
    const away = el('span', `lm-away ${r.awayPct >= 0 ? 'up' : 'down'}`,
      `${r.awayPct >= 0 ? '+' : ''}${r.awayPct.toFixed(1)}%`);
    row.appendChild(away);
    row.appendChild(el('span', `lm-usd ${cls}`, r.usd));
    wrap.appendChild(row);
  }
  return wrap;
}

/**
 * One LEVEL's accounts - the window a click on a bar opens. The reference's grammar: address,
 * side, leverage, size, liquidation price, distance from mark; the address links out to the
 * public trackers, because "whose is it" is exactly the question a wall raises.
 */
export function openLiqLevel(bucket) {
  const rows = positionsAt(bucket.price);
  const mark = markPrice();
  const body = el('div', 'lm-root');

  const head = el('div', 'lm-head');
  head.append(
    el('span', 'lm-coin', `@ ${bucket.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`),
    el('span', 'lm-meta', `${rows.length} account${rows.length === 1 ? '' : 's'} - Hyperliquid`),
  );
  body.appendChild(head);

  const totalL = bucket.longNotional;
  const totalS = bucket.shortNotional;
  const fmt = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}k`);
  body.appendChild(el('div', 'lm-title',
    `${fmt(totalL + totalS)} at this level` +
    (totalL && totalS ? ` - ${fmt(totalL)} long, ${fmt(totalS)} short` : totalL ? ' - longs' : ' - shorts')));

  const wrap = el('div', 'lm-rows');
  if (!rows.length) {
    wrap.appendChild(el('div', 'lm-empty',
      'No single account here is large enough for the top lists - this bar is many small positions.'));
  }
  for (const r of rows) {
    const row = el('div', 'lm-row');
    /* Whose wall it is IS the question - and OUR tracker answers it now. The public trackers
       are links inside the wallet window, not the destination. */
    const a = el('button', 'lm-addr');
    a.type = 'button';
    a.textContent = `${r.address.slice(0, 6)}…${r.address.slice(-4)}`;
    a.title = 'Open wallet inspector';
    a.addEventListener('click', () => openWallet(r.address));
    row.appendChild(a);
    row.appendChild(el('span', `lm-side ${r.side}`, `${r.side} ${r.leverage ? r.leverage + 'x' : ''}`));
    if (mark) {
      const away = ((r.liqPx - mark) / mark) * 100;
      row.appendChild(el('span', `lm-away ${away >= 0 ? 'up' : 'down'}`,
        `${away >= 0 ? '+' : ''}${away.toFixed(1)}%`));
    }
    row.appendChild(el('span', `lm-usd ${r.side}`, fmt(r.notional)));
    wrap.appendChild(row);
  }
  body.appendChild(wrap);

  body.appendChild(el('div', 'lm-note',
    'The largest accounts liquidating at this price. Longs here exit as forced selling, shorts '
    + 'as forced buying. Distances are from the Hyperliquid mark.'));

  openWindow({ id: 'liqmap-level', title: 'Liquidation level', body, w: 400, h: 480 });
}

export function openLiqmapPanel() {
  const body = el('div', 'lm-root');
  const s = summary();

  if (!s) {
    body.appendChild(el('div', 'lm-empty',
      currentError() || 'No liquidation map loaded yet. Turn on Liq Map and give the sweep a moment.'));
    openWindow({ id: WIN_ID, title: 'Liquidations', body, w: 380, h: 260 });
    return;
  }

  const head = el('div', 'lm-head');
  head.append(
    el('span', 'lm-coin', s.coin),
    el('span', 'lm-meta', `Hyperliquid - ${s.whaleCount} accounts`),
  );
  body.appendChild(head);

  body.appendChild(el('div', 'lm-title', 'Total liquidations'));
  body.appendChild(totalRow('Longs', s.longLabel, s.longShare, 'long'));
  body.appendChild(totalRow('Shorts', s.shortLabel, 1 - s.longShare, 'short'));

  body.appendChild(el('div', 'lm-title', 'Top long liquidations'));
  body.appendChild(liqRows(s.topLong, 'long'));

  body.appendChild(el('div', 'lm-title', 'Top short liquidations'));
  body.appendChild(liqRows(s.topShort, 'short'));

  body.appendChild(el('div', 'lm-note',
    'Longs liquidate below price and their exit is forced selling; shorts liquidate above and '
    + 'theirs is forced buying. Distances are from the Hyperliquid mark.'));

  openWindow({ id: WIN_ID, title: `Liquidations - ${s.coin}`, body, w: 400, h: 560 });
}
