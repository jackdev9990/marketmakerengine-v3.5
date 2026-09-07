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

import { openWindow } from './window.js';import { listState } from './list-states.js';
import { summary, currentError, positionsAt, markPrice, mapData } from './liqmap.js';
import { openWallet } from './wallet-window.js';

const WIN_ID = 'liqmap-panel';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* THE REFERENCE'S OWN PANEL, ROW FOR ROW.
 *
 * "Can you make them look the same, one to one? I really want one to one. Nothing else. And also
 * one to one text." He forwarded two screenshots of it - Total Liquidations and Total Stop Orders -
 * and every decision below is read off them rather than invented:
 *
 *   Total Liquidations                        <- the head is the noun, no coin, no venue line
 *   / Longs                    17,725 BTC     <- the SIZE leads; the arrow carries the side
 *   9826 liquidations                 $1.4B   <- the count and the dollars, both muted
 *   [=========== bar ==========      ]        <- one bar per side, shares of the larger
 *
 *   Top Long Liquidations
 *   0x92ea                            $36.7M
 *   1268 BTC @ $28,933          -63.3% away
 *
 * TWO THINGS IN IT ARE NOT COSMETIC. The side colours are the POSITION's - longs green, shorts
 * red - while a row's numbers take the colour of its DIRECTION from price, which is why a long
 * liquidation reads red in the list under a green total. And a row's dollars are the position
 * priced at its LIQUIDATION price (1268 BTC x $28,933 = $36.7M), where the totals are priced at
 * the mark ($1.4B / 17,725 BTC = the mark). We printed every row at the mark, so the same wallet
 * that reads $36.7M there read $100.1M here - the same position, a different question.
 */
const ARROW = { long: '↗', short: '↘' };

/** "17,725 BTC" - grouped, and only as many figures as a size needs. */
const fmtSz = (n) => (Number.isFinite(n)
  ? n.toLocaleString(undefined, { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 4 })
  : '--');

/** "1268 BTC", "814 BTC", "56 BTC" - ungrouped and WHOLE, the way every row of theirs prints it.
   Decimals only where a size that small would otherwise read as nothing. */
const fmtSzPlain = (n) => (Number.isFinite(n)
  ? (n >= 10 ? Math.round(n).toString() : n.toFixed(n >= 1 ? 2 : 4))
  : '--');

/** "$28,933" / "$1.5000" - a price carries figures in proportion to its size. */
const fmtPx = (n) => (Number.isFinite(n)
  ? `$${n.toLocaleString(undefined, { minimumFractionDigits: n >= 1000 ? 0 : 4, maximumFractionDigits: n >= 1000 ? 0 : 4 })}`
  : '--');

/** One side of the totals block: arrow, name, size; count and dollars; the bar. */
function sideBlock(side, name, unit, sz, count, usd, share, countWord) {
  const wrap = el('div', 'lm-side-block');
  const top = el('div', 'lm-side-top');
  const label = el('span', `lm-side ${side}`);
  label.append(el('i', 'lm-arrow', ARROW[side]), document.createTextNode(name));
  top.append(label, el('span', 'lm-side-sz', `${fmtSz(sz)} ${unit}`));
  const sub = el('div', 'lm-side-sub');
  sub.append(
    el('span', null, `${count.toLocaleString()} ${countWord}`),
    el('span', null, usd),
  );
  const track = el('div', 'lm-sbar');
  const fill = el('i', side);
  fill.style.width = `${Math.max(2, Math.round(share * 100))}%`;
  track.appendChild(fill);
  wrap.append(top, sub, track);
  return wrap;
}

/** Their list row: address over size-at-price, notional over distance, both tinted to direction. */
function liqRows(rows, unit) {
  const wrap = el('div', 'lm-rows');
  if (!rows.length) {
    wrap.appendChild(listState({ icon: 'search', message: 'none' }));
    return wrap;
  }
  for (const r of rows) {
    const row = el('button', 'lm-lrow');
    row.type = 'button';
    /* Coloured by DIRECTION from price, which is what their two lists show: everything under the
       mark reads red and everything over it green, whichever side put it there. */
    const has = Number.isFinite(r.awayPct);
    const dir = !has ? 'none' : r.awayPct >= 0 ? 'up' : 'down';
    const left = el('div', 'lm-lleft');
    /* THE VENUE'S OWN SIZE, never the notional divided by a price: the two differ by exactly the
       distance this row is reporting, because the notional is the position at the MARK and the
       price beside it is where it gets closed. The division is the fallback for a row that
       arrived without one. */
    const sz = Number.isFinite(r.sz) ? r.sz : (r.liqPx > 0 ? r.notional / r.liqPx : NaN);
    left.append(
      el('span', 'lm-addr', r.short),
      el('span', 'lm-lsz', `${fmtSzPlain(sz)} ${unit} @ ${fmtPx(r.liqPx)}`),
    );
    const right = el('div', 'lm-lright');
    right.append(
      el('span', `lm-lusd ${dir}`, r.atLiqLabel),
      el('span', `lm-laway ${dir}`, has ? `${r.awayPct >= 0 ? '+' : ''}${r.awayPct.toFixed(1)}% away` : '--'),
    );
    row.append(left, right);
    row.addEventListener('click', () => openWallet(r.address));
    wrap.appendChild(row);
  }
  return wrap;
}

/* THE LEVEL WINDOW IS GONE. A click on a bar used to open a panel listing the accounts at that
   price, with a paragraph under it explaining which way a long liquidates - and his read was that
   it was a stop on the way to the only thing the click was ever asking for: "it should only take
   you directly to the wallet tracker so you see its position". The click opens the largest account
   at the level now; see the liqmap branch of the pointer handler in app.js. */

function panelBody(opts = {}) {
  const body = el('div', 'lm-root');
  const s = summary(5, Number(opts.mark));
  if (!s) {
    body.appendChild(listState({
      kind: 'error',
      icon: 'x',
      message: currentError() || 'No liquidation map loaded yet. Turn on Liq Map and give the sweep a moment.',
    }));
    return { body, ok: false, coin: '' };
  }
  const unit = s.coin;
  const peak = Math.max(s.longUsd, s.shortUsd) || 1;
  body.appendChild(el('div', 'lm-hlabel', 'Total Liquidations'));
  body.appendChild(sideBlock('long', 'Longs', unit, s.longSz, s.longCount, s.longLabel, s.longUsd / peak, 'liquidations'));
  body.appendChild(sideBlock('short', 'Shorts', unit, s.shortSz, s.shortCount, s.shortLabel, s.shortUsd / peak, 'liquidations'));
  body.appendChild(el('div', 'lm-sect', 'Top Long Liquidations'));
  body.appendChild(liqRows(s.topLong, unit));
  body.appendChild(el('div', 'lm-sect', 'Top Short Liquidations'));
  body.appendChild(liqRows(s.topShort, unit));
  return { body, ok: true, coin: s.coin };
}

/* THE PANEL AS A COLUMN, docked to the right of the chart the way the order book docks.
 *
 * A floating window was wrong for this one: the ladder is drawn flush to the right edge of the
 * plot, so a window opening over that edge covered exactly the thing it was summarising. A dock
 * takes its width OFF the plot instead, which is what the map view used to do and what he asked
 * to keep - "the right side thingy you can keep". Same aside, same grip, same grammar as the
 * book column beside it.
 */
let dock = null;

export function openLiqDock(opts = {}) {
  const stage = document.querySelector('.stage');
  if (!stage) return;
  if (!dock) {
    const aside = document.createElement('aside');
    aside.className = 'liqpanel';
    aside.id = 'liqpanel';
    const grip = document.createElement('div');
    grip.className = 'liqpanel-grip';
    grip.title = 'Drag to resize the liquidation column';
    const body = document.createElement('div');
    body.className = 'liqpanel-body';
    aside.append(grip, body);
    /* Before the book column and the tape when either is up, so the right-hand columns keep one
       order however they were switched on. */
    const first = document.getElementById('dompanel') || document.getElementById('tape');
    if (first) stage.insertBefore(aside, first);
    else stage.appendChild(aside);
    dock = { aside, body, grip };

    let stored = NaN;
    try { stored = Number(localStorage.getItem(DOCK_W_KEY)); } catch { /* default */ }
    setDockWidth(Number.isFinite(stored) && stored > 0 ? stored : 340);

    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startW = aside.getBoundingClientRect().width;
      document.body.classList.add('resizing-col');
      const move = (ev) => setDockWidth(startW + (startX - ev.clientX));
      const up = () => {
        grip.removeEventListener('pointermove', move);
        grip.removeEventListener('pointerup', up);
        grip.removeEventListener('pointercancel', up);
        document.body.classList.remove('resizing-col');
        try { localStorage.setItem(DOCK_W_KEY, String(Math.round(aside.getBoundingClientRect().width))); } catch { /* ok */ }
        if (dock && dock.onResize) dock.onResize();
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
      grip.addEventListener('pointercancel', up);
    });
  }
  dock.onResize = opts.onResize || dock.onResize;
  paintLiqDock(opts);
  if (opts.onResize) opts.onResize();
}

const DOCK_W_KEY = 'orderflow.liqdock.width';

function setDockWidth(px) {
  if (!dock) return;
  const w = Math.max(240, Math.min(Math.round(innerWidth * 0.5), Math.round(px)));
  dock.aside.style.width = `${w}px`;
  if (dock.onResize) dock.onResize();
}

/** Rebuild the column's contents in place - called when a fresh map lands. */
export function paintLiqDock(opts = {}) {
  if (!dock) return;
  const { body } = panelBody(opts);
  dock.body.textContent = '';
  dock.body.appendChild(body);
}

/** Take the column down. Safe when nothing is docked. */
export function closeLiqDock() {
  if (!dock) return;
  const onResize = dock.onResize;
  dock.aside.remove();
  dock = null;
  if (onResize) onResize();
}

export const liqDockOpen = () => !!dock;

/** The same panel as a floating window - the door the legend opens when nothing is docked. */
export function openLiqmapPanel(opts = {}) {
  const { body, ok, coin } = panelBody(opts);
  openWindow({
    id: WIN_ID,
    title: ok ? `Liquidations - ${coin}` : 'Liquidations',
    body,
    w: ok ? 400 : 380,
    h: ok ? 560 : 260,
    side: 'right',
  });
}
