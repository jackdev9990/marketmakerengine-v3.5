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
import { summary, currentError, positionsAt, markPrice, mapData } from './liqmap.js';
import { openWallet } from './wallet-window.js';
import { cfont } from './draw.js';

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
    const has = Number.isFinite(r.awayPct);
    const away = el('span', `lm-away ${!has ? 'none' : r.awayPct >= 0 ? 'up' : 'down'}`,
      has ? `${r.awayPct >= 0 ? '+' : ''}${r.awayPct.toFixed(1)}%` : '--');
    if (!has) away.title = 'No mark price from the venue right now';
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
/* `opts.kind` names WHICH dataset the click landed in. The stops tab reuses this window because the
   act is identical - "whose is this level" - but every sentence in it would otherwise say
   "liquidating" over a list of resting stop orders, which is the one place the two are confusable.
   The rows arrive already normalised onto liqPx by the caller, so only the words differ. */
export function openLiqLevel(bucket, mapObj, opts = {}) {
  const stops = opts.kind === 'stops';
  /* With an explicit map (the standalone view's own fetch) the positions come from IT; without
     one, from the chart overlay's singleton - the two callers can watch different coins. */
  const half = mapObj ? (mapObj.bucketSize || 1) / 2 : null;
  const near = (p) => Math.abs(p.liqPx - bucket.price) <= half;
  const rows = mapObj
    ? [...(mapObj.topLong || []).filter(near), ...(mapObj.topShort || []).filter(near)]
        .sort((a, b) => b.notional - a.notional)
    : positionsAt(bucket.price);
  const mark = mapObj ? mapObj.mark : markPrice();
  const body = el('div', 'lm-root');

  const head = el('div', 'lm-head');
  head.append(
    el('span', 'lm-coin', `@ ${bucket.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`),
    el('span', 'lm-meta', `${rows.length} ${stops ? (rows.length === 1 ? 'order' : 'orders') : (rows.length === 1 ? 'account' : 'accounts')} - Hyperliquid`),
  );
  body.appendChild(head);

  const totalL = bucket.longNotional;
  const totalS = bucket.shortNotional;
  const fmt = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}k`);
  const lName = stops ? 'sell stops' : 'long';
  const sName = stops ? 'buy stops' : 'short';
  body.appendChild(el('div', 'lm-title',
    `${fmt(totalL + totalS)} at this level` +
    (totalL && totalS ? ` - ${fmt(totalL)} ${lName}, ${fmt(totalS)} ${sName}`
      : totalL ? ` - ${stops ? 'sell stops' : 'longs'}` : ` - ${stops ? 'buy stops' : 'shorts'}`)));

  const wrap = el('div', 'lm-rows');
  if (!rows.length) {
    wrap.appendChild(el('div', 'lm-empty', stops
      ? 'No single order here is large enough for the top lists - this bar is many small stops.'
      : 'No single account here is large enough for the top lists - this bar is many small positions.'));
  }
  /* THE WHOLE ROW IS THE BUTTON.
   *
   * Only the six-character address was clickable before, which is a target about forty pixels
   * wide in a row four hundred wide - so "click a level to see whose it is" ended at a row that
   * looked inert. Whose wall it is IS the question, and our own tracker answers it; the public
   * trackers are links inside the wallet window, not the destination.
   *
   * The layout follows the one this is a port of: what they hold and where it goes on the left,
   * what it is worth and how far away on the right, with the distance carried as a tinted chip so
   * a column of them can be read down. */
  /* The ticker, not the dex that lists it: "xyz:SP500" reads as SP500 in a size like
     "12.4 SP500". The namespace belongs to the id, not to the sentence. */
  const rawCoin = (mapObj && mapObj.coin) || '';
  const coinName = rawCoin.includes(':') ? rawCoin.split(':').slice(1).join(':') : rawCoin;
  const szText = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US')
    : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
  for (const r of rows) {
    const row = el('button', 'lm-drow');
    row.type = 'button';
    row.title = 'Open wallet inspector';
    row.addEventListener('click', () => openWallet(r.address));

    const left = el('span', 'lm-rleft');
    /* The venue states the size; see the note in liqmap-view.js. Dividing the notional by the
       liquidation price inflates every long row and shrinks every short one. */
    const size = Number.isFinite(r.sz) && r.sz > 0
      ? r.sz
      : (r.liqPx ? r.notional / r.liqPx : null);
    const lead = el('span', 'lm-rsize');
    lead.appendChild(el('span', null, size != null ? `${szText(size)}${coinName ? ' ' + coinName : ''}` : '--'));
    lead.appendChild(el('span', 'lm-rat', ` @ ${r.liqPx.toLocaleString('en-US', { maximumFractionDigits: 2 })}`));
    left.appendChild(lead);
    left.appendChild(el('span', 'lm-addr', `${r.address.slice(0, 6)}…${r.address.slice(-4)}`));
    row.appendChild(left);

    const right = el('span', 'lm-rright');
    right.appendChild(el('span', 'lm-usd', fmt(r.notional)));
    if (mark) {
      const away = ((r.liqPx - mark) / mark) * 100;
      right.appendChild(el('span', `lm-away ${r.side}`,
        `${away >= 0 ? '+' : ''}${away.toFixed(1)}%`));
    } else if (r.leverage) {
      right.appendChild(el('span', `lm-away ${r.side}`, `${r.leverage}x`));
    }
    row.appendChild(right);
    wrap.appendChild(row);
  }
  body.appendChild(wrap);

  body.appendChild(el('div', 'lm-note', stops
    ? 'The largest resting stop orders at this price. A sell stop here fires as forced selling, a '
      + 'buy stop as forced buying. Reduce-only stops are capped at the position they close, so a '
      + 'laddered account counts once. Distances are from the Hyperliquid mark.'
    : 'The largest accounts liquidating at this price. Longs here exit as forced selling, shorts '
      + 'as forced buying. Distances are from the Hyperliquid mark.'));

  /* WHEN "NOW" IS NOT WHEN YOU CLICKED.
   *
   * Opened from the heatmap, the click lands on a band that may be twenty hours old - but the
   * accounts listed here are the ones at that price ON THIS SWEEP, because the archive stores
   * levels and deliberately not per-account rows (a series of those is a position-history dataset
   * for named wallets, which is a much larger claim about what this is for). Without a line saying
   * so, the window silently answers a different question from the one that was asked. */
  if (opts.asOf === 'now') {
    body.appendChild(el('div', 'lm-note',
      'You clicked a level in the archive; these are the accounts sitting on it right now. The '
      + 'archive keeps the levels, not who was behind them at the time.'));
  }

  /* AS TALL AS ITS LIST, no taller.
   *
   * It was a fixed 540x640, which is right for a wall carrying a dozen accounts and absurd for the
   * common case - one account, one row, and five hundred pixels of empty panel under it. A window
   * mostly full of nothing reads as a thing that failed to load. The floor still leaves room for
   * the heading, the total and the note; the ceiling is the old height, because past that the list
   * should scroll rather than the window grow off the screen.
   *
   * Bigger than the 400x480 it started at either way: that was the "little window I can't see". */
  const h = Math.max(280, Math.min(640, 236 + Math.max(1, rows.length) * 46));
  openWindow({ id: 'liqmap-level', title: stops ? 'Stop level' : 'Liquidation level', body, w: 540, h });
}

/**
 * The mirrored liquidation profile - the reference terminal's own widget form. Price runs along
 * the x-axis with the mark at the centre line; every bar is CUMULATIVE liquidation notional
 * from the mark outward, longs to the left in the sell colour (price falling reaches them,
 * forcing sells), shorts to the right in the buy colour. Cumulative is the whole point: "how
 * much has to liquidate for price to REACH here" is the question, and per-level bars cannot
 * answer it.
 */
export function profileCanvas(m, width) {
  const W = width || 368;
  const H = 132;
  const cv = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.width = W + 'px';
  cv.style.height = H + 'px';
  cv.className = 'lm-profile';
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);

  const css = (name, fall) => (getComputedStyle(document.documentElement).getPropertyValue(name) || fall).trim() || fall;
  const sell = css('--sell-hi', '#f2635c');
  const buy = css('--buy-hi', '#2fd39b');
  const faint = css('--ink-faint', '#6a6d78');
  const line = css('--line', '#2a2e39');

  const mark = m.mark;
  if (!mark || !m.buckets.length) return cv;

  /* The window is +/-25% around the mark: past that a level is a different market regime, and
     one far whale would crush the readable middle into a sliver. */
  const span = mark * 0.25;
  const lo = mark - span;
  const hi = mark + span;
  const xOf = (p) => ((p - lo) / (hi - lo)) * W;

  const longs = m.buckets.filter((b) => b.price < mark && b.price >= lo && b.longNotional > 0)
    .sort((a, b) => b.price - a.price); // outward: mark -> down
  const shorts = m.buckets.filter((b) => b.price > mark && b.price <= hi && b.shortNotional > 0)
    .sort((a, b) => a.price - b.price); // outward: mark -> up

  let acc = 0;
  const longPts = longs.map((b) => ({ x: xOf(b.price), v: (acc += b.longNotional) }));
  acc = 0;
  const shortPts = shorts.map((b) => ({ x: xOf(b.price), v: (acc += b.shortNotional) }));
  const peak = Math.max(1, longPts.at(-1)?.v ?? 0, shortPts.at(-1)?.v ?? 0);

  const barW = Math.max(2, (W / (2 * span / m.bucketSize)) - 1);
  ctx.fillStyle = sell;
  for (const p of longPts) {
    const h = Math.max(1, (p.v / peak) * (H - 18));
    ctx.fillRect(p.x - barW / 2, H - 14 - h, barW, h);
  }
  ctx.fillStyle = buy;
  for (const p of shortPts) {
    const h = Math.max(1, (p.v / peak) * (H - 18));
    ctx.fillRect(p.x - barW / 2, H - 14 - h, barW, h);
  }

  /* the mark, dashed down the centre */
  ctx.strokeStyle = faint;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(Math.round(xOf(mark)) + 0.5, 2);
  ctx.lineTo(Math.round(xOf(mark)) + 0.5, H - 14);
  ctx.stroke();
  ctx.setLineDash([]);

  /* baseline and the three prices that anchor the axis */
  ctx.strokeStyle = line;
  ctx.beginPath();
  ctx.moveTo(0, H - 13.5);
  ctx.lineTo(W, H - 13.5);
  ctx.stroke();
  ctx.fillStyle = faint;
  ctx.font = cfont(9);
  ctx.textAlign = 'left';
  ctx.fillText(Math.round(lo).toLocaleString(), 2, H - 3);
  ctx.textAlign = 'center';
  ctx.fillText(Math.round(mark).toLocaleString(), xOf(mark), H - 3);
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(hi).toLocaleString(), W - 2, H - 3);
  return cv;
}

/** The panel's contents, built once and used by both the floating window and the docked column. */
function panelBody(opts = {}) {
  const body = el('div', 'lm-root');
  const s = summary(5, Number(opts.mark));
  if (!s) {
    body.appendChild(el('div', 'lm-empty',
      currentError() || 'No liquidation map loaded yet. Turn on Liq Map and give the sweep a moment.'));
    return { body, ok: false, coin: '' };
  }
  const head = el('div', 'lm-head');
  head.append(
    el('span', 'lm-coin', s.coin),
    el('span', 'lm-meta', `Hyperliquid - ${s.whaleCount} accounts`),
  );
  body.appendChild(head);
  const m = mapData();
  if (m && m.mark) {
    body.appendChild(el('div', 'lm-title', 'Cumulative to reach price - 25% each way'));
    body.appendChild(profileCanvas(m));
  }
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
