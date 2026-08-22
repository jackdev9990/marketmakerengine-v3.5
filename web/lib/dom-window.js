/* DOM & Tape: the reference's standalone window, as a window here.
 *
 * LEFT: the ladder. Ask rows stack upward from the centre, bid rows downward, each row a price
 * bucket (exchange tick times the grouping) with its resting size as a bar scaled against the
 * largest level on screen. The centre strip carries the last traded price and the spread.
 * RIGHT: the tape, newest first.
 *
 * One canvas for the ladder and the tape both: the book is conflated server-side to a few
 * frames a second, but eighty DOM nodes churning at that rate is how a window starts feeling
 * like a web page. The canvas repaints as one object, DPR-aware, rows on integer y.
 */
import { PALETTE, short, full } from './draw.js';
import { acquireStream } from './live-streams.js';
import { withAlpha } from './tpo-render.js';
import { openWindow, closeWindow } from './window.js';

const WIN_ID = 'domtape';
const GROUPS = [1, 2, 5, 10, 25, 50];
const TAPE_KEEP = 120;

let st = null; // { api, cv, ctx, book, tape:[], lastPrice, prevPrice, raf, ro, relDom, relTape, footSync }

function stopStreams() {
  if (!st) return;
  st.relDom?.();
  st.relTape?.();
  st.relDom = st.relTape = null;
}

export function closeDomTape() {
  if (!st) return;
  stopStreams();
  st.ro?.disconnect();
  if (st.raf) cancelAnimationFrame(st.raf);
  const s = st;
  st = null;                    // before closeWindow: its onClose must not re-enter
  closeWindow(WIN_ID);
  s.closed = true;
}

function schedulePaint() {
  if (!st || st.raf) return;
  st.raf = requestAnimationFrame(() => {
    if (!st) return;
    st.raf = 0;
    paint();
  });
}

function groupMult(api) {
  const g = parseInt(String(api.get('domWin.grouping') || 'x1').slice(1), 10);
  return GROUPS.includes(g) ? g : 1;
}

/* Aggregate one side into buckets of `step`, bids rounded down and asks up, so a grouped row
 * never claims liquidity at a better price than where it actually rests. */
function bucket(side, levels, step, dir) {
  const m = new Map();
  for (const [p, s] of levels) {
    const b = dir > 0 ? Math.ceil(p / step) * step : Math.floor(p / step) * step;
    m.set(b, (m.get(b) || 0) + s);
  }
  return [...m.entries()].sort((x, y) => dir > 0 ? x[0] - y[0] : y[0] - x[0]);
}

function paint() {
  if (!st) return;
  const { cv, ctx, api } = st;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (!W || !H) return;
  const bw = Math.round(W * dpr);
  const bh = Math.round(H * dpr);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PALETTE.panel || PALETTE.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';

  const showTape = !!api.get('domWin.showTape');
  /* Wide enough for hh:mm:ss + a five-figure price + a size without the columns touching -
     unless the hand has dragged the divider, which wins within sane bounds. */
  const tapeW = showTape
    ? Math.round(Math.min(W * 0.55, Math.max(140, st.split ? W * st.split : Math.min(200, Math.max(168, W * 0.3)))))
    : 0;
  const ladderW = W - tapeW;
  const priceW = Math.min(92, Math.max(64, ladderW * 0.26));
  const sideW = (ladderW - priceW) / 2;
  const headH = 20;
  const midH = 30;
  /* The ladder stretches under the wheel: rows and their type grow together. */
  const zoom = st.zoom || 1;
  const rowH = Math.round(19 * zoom);
  const fpx = Math.max(9, Math.min(16, Math.round(11 * zoom ** 0.75)));
  st.lastLayout = { tapeW, ladderW, W, H };
  const fit = Math.max(3, Math.floor((H - headH - midH) / 2 / rowH));
  const rows = Math.min(Math.max(3, api.get('domWin.rows') || 24), fit);

  /* ---- header ---- */
  ctx.font = `600 10px ${PALETTE.ui}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.textAlign = 'right';
  ctx.fillText('BID SIZE', sideW - 8, headH / 2);
  ctx.textAlign = 'center';
  ctx.fillText('PRICE', sideW + priceW / 2, headH / 2);
  ctx.textAlign = 'left';
  ctx.fillText('ASK SIZE', sideW + priceW + 8, headH / 2);
  /* What the venue actually publishes, said plainly: the book's own edges. Orders beyond
     them exist on the exchange but no public feed carries them - that is the liquidation
     map's question, not the DOM's. */
  if (st.book && st.book.b?.length && st.book.a?.length) {
    const lo = st.book.b[st.book.b.length - 1][0];
    const hi = st.book.a[st.book.a.length - 1][0];
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.font = `10px ${PALETTE.uiNum}`;
    ctx.textAlign = 'right';
    ctx.fillText(`book ${Math.round(lo).toLocaleString('en-US')} - ${Math.round(hi).toLocaleString('en-US')}`, ladderW - 8, headH / 2);
    ctx.textAlign = 'left';
    ctx.font = `600 10px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
  }
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, headH + 0.5);
  ctx.lineTo(W, headH + 0.5);
  ctx.stroke();

  const midY = headH + rows * rowH;

  /* Everything the ladder prints stays INSIDE the ladder: at high zoom the size column's
     type grew past the seam and landed on the tape - red text over blue rows, unreadable.
     Same clip for the tape zone below. */
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, ladderW - 1, H);
  ctx.clip();
  if (!st.book || st.venueWrong) {
    ctx.font = `11px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.textAlign = 'center';
    ctx.fillText(st.venueWrong ? 'The order book feed is Bybit only.' : 'Connecting to the book...',
      ladderW / 2, midY + midH / 2);
  } else {
    const step = (st.tick || 0.5) * groupMult(api);
    const asks = bucket('a', st.book.a, step, +1).slice(0, rows);
    const bids = bucket('b', st.book.b, step, -1).slice(0, rows);
    let maxSz = 1;
    for (const [, s] of asks) if (s > maxSz) maxSz = s;
    for (const [, s] of bids) if (s > maxSz) maxSz = s;

    const dp = step >= 1 ? (Number.isInteger(step) ? 0 : 1) : Math.min(6, Math.ceil(-Math.log10(step)));
    ctx.font = `${fpx}px ${PALETTE.uiNum}`;

    /* asks stack UP from the centre: best ask on the row just above the mid strip */
    for (let i = 0; i < asks.length; i++) {
      const [p, s] = asks[i];
      const y = midY - (i + 1) * rowH;
      const w = Math.max(1, Math.round((s / maxSz) * (sideW - 12)));
      ctx.fillStyle = withAlpha(PALETTE.sell, 0.16);
      ctx.fillRect(sideW + priceW, y + 2, w, rowH - 4);
      ctx.fillStyle = PALETTE.inkDim;
      ctx.textAlign = 'center';
      ctx.fillText(full(p, dp), sideW + priceW / 2, y + rowH / 2);
      ctx.fillStyle = PALETTE.ink;
      ctx.textAlign = 'left';
      ctx.fillText(short(s), sideW + priceW + 6, y + rowH / 2);
    }
    /* bids stack DOWN from the centre */
    for (let i = 0; i < bids.length; i++) {
      const [p, s] = bids[i];
      const y = midY + midH + i * rowH;
      const w = Math.max(1, Math.round((s / maxSz) * (sideW - 12)));
      ctx.fillStyle = withAlpha(PALETTE.buy, 0.16);
      ctx.fillRect(sideW - w, y + 2, w, rowH - 4);
      ctx.fillStyle = PALETTE.inkDim;
      ctx.textAlign = 'center';
      ctx.fillText(full(p, dp), sideW + priceW / 2, y + rowH / 2);
      ctx.fillStyle = PALETTE.ink;
      ctx.textAlign = 'right';
      ctx.fillText(short(s), sideW - 6, y + rowH / 2);
    }

    /* ---- centre strip: last price and the spread ---- */
    const bb = st.book.b[0]?.[0];
    const ba = st.book.a[0]?.[0];
    ctx.fillStyle = PALETTE.panel2 || withAlpha(PALETTE.ink, 0.06);
    ctx.fillRect(0, midY, ladderW, midH);
    /* THE CENTRE ALWAYS CARRIES A PRICE.
     *
     * It only ever showed the last TRADE, so on a quiet instrument - and an inverse contract can
     * go a minute between prints - the middle of the ladder was blank while a live book sat
     * either side of it. That reads as a broken window rather than a quiet tape. The traded price
     * is still the answer whenever there is one, coloured by its direction; until then the strip
     * shows the book's own mid in neutral ink, which is the honest stand-in and is never mistaken
     * for a print because it does not carry a side's colour. */
    const mid = bb != null && ba != null ? (bb + ba) / 2 : null;
    const shownPx = st.lastPrice != null ? st.lastPrice : mid;
    if (shownPx != null) {
      const traded = st.lastPrice != null;
      const up = st.prevPrice == null || st.lastPrice >= st.prevPrice;
      ctx.fillStyle = traded ? (up ? PALETTE.buy : PALETTE.sell) : PALETTE.inkDim;
      ctx.font = `600 14px ${PALETTE.uiNum}`;
      ctx.textAlign = 'center';
      ctx.fillText(full(shownPx, dp), sideW + priceW / 2, midY + midH / 2);
    }
    if (bb != null && ba != null) {
      ctx.font = `10px ${PALETTE.uiNum}`;
      ctx.fillStyle = PALETTE.inkDim;
      ctx.textAlign = 'right';
      ctx.fillText(`spread ${full(ba - bb, dp)}`, ladderW - 10, midY + midH / 2);
    }
  }

  /* ---- tape column ---- */
  if (showTape) {
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(ladderW, 0, W - ladderW, H);
    ctx.clip();
    const x0 = ladderW;
    ctx.strokeStyle = PALETTE.line;
    ctx.beginPath();
    ctx.moveTo(x0 + 0.5, 0);
    ctx.lineTo(x0 + 0.5, H);
    ctx.stroke();
    ctx.font = `600 10px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.textAlign = 'left';
    ctx.fillText('TIME', x0 + 8, headH / 2);
    ctx.textAlign = 'right';
    ctx.fillText('PRICE', x0 + tapeW - 48, headH / 2);
    ctx.fillText('SIZE', x0 + tapeW - 8, headH / 2);
    ctx.font = `11px ${PALETTE.uiNum}`;
    const n = Math.floor((H - headH - 4) / 16);
    for (let i = 0; i < n && i < st.tape.length; i++) {
      const t = st.tape[st.tape.length - 1 - i];
      const y = headH + 4 + i * 16 + 8;
      ctx.fillStyle = PALETTE.inkDim;
      ctx.textAlign = 'left';
      ctx.fillText(st.api.time(t.ts), x0 + 8, y);
      ctx.fillStyle = t.side === 'buy' ? PALETTE.buy : PALETTE.sell;
      ctx.textAlign = 'right';
      ctx.fillText(full(t.price, 1), x0 + tapeW - 48, y);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText(short(t.size), x0 + tapeW - 8, y);
    }
  }
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
}

function startStreams() {
  if (!st) return;
  stopStreams();
  const { api } = st;
  st.venueWrong = api.venue() !== 'bybit';
  if (st.venueWrong) { schedulePaint(); return; }

  /* Ask deep: the server's REST-seeded merge holds up to a thousand levels, and grouping
     eats raw levels fast - a x10 group over 40 rows wants 400 of them. */
  const levels = Math.min(1000, Math.max(200, (api.get('domWin.rows') || 24) * groupMult(api) * 4));
  /* Through the broker: when the chart's column already holds this exact book stream, the
     window listens to the same socket instead of doubling it. The tape url matches the
     chart's whenever the symbol does, so that one is shared almost always. */
  st.relDom = acquireStream('/api/dom?' + new URLSearchParams({
    symbol: api.symbol(), venue: api.venue(), levels,
  }), (ev) => {
    try { st.book = JSON.parse(ev.data); } catch { return; }
    schedulePaint();
  });

  st.relTape = acquireStream('/api/tape?' + new URLSearchParams({
    symbol: api.symbol(), venue: api.venue(),
  }), (ev) => {
    let batch;
    try { batch = JSON.parse(ev.data); } catch { return; }
    if (!Array.isArray(batch) || !batch.length) return;
    for (const t of batch) st.tape.push(t);
    if (st.tape.length > TAPE_KEEP) st.tape.splice(0, st.tape.length - TAPE_KEEP);
    st.prevPrice = st.lastPrice;
    st.lastPrice = batch[batch.length - 1].price;
    schedulePaint();
  });
}

/** Open (or re-point) the DOM & Tape window. Safe to call again on symbol change. */
export function openDomTape(api) {
  if (st) {
    st.api = api;
    st.tick = api.tick();
    st.book = null;
    st.tape = [];
    st.lastPrice = st.prevPrice = null;
    startStreams();
    st.win?.setTitle?.(winTitle(api));
    return;
  }

  const body = document.createElement('div');
  body.style.cssText = 'display:flex;flex-direction:column;height:100%;min-height:0;';
  const cv = document.createElement('canvas');
  cv.style.cssText = 'flex:1 1 auto;min-height:0;width:100%;display:block;';
  body.appendChild(cv);

  /* Footer: the grouping stepper, the reference's own +/- control. Buttons, not a native
     select, per the chrome rule. */
  const foot = document.createElement('div');
  foot.style.cssText = 'display:flex;align-items:center;gap:8px;';
  const label = document.createElement('span');
  label.style.cssText = 'font-size:11px;opacity:.75;';
  const mk = (txt, delta) => {
    const b = document.createElement('button');
    b.className = 'ctl';
    b.textContent = txt;
    b.addEventListener('click', () => {
      const cur = groupMult(api);
      const next = GROUPS[Math.max(0, Math.min(GROUPS.length - 1, GROUPS.indexOf(cur) + delta))];
      api.set('domWin.grouping', 'x' + next);
      syncFootLabel();
      startStreams();   // grouping changes how many raw levels are worth asking for
      schedulePaint();
    });
    return b;
  };
  const syncFootLabel = () => { label.textContent = `Group x${groupMult(api)} · ${full(api.tick() * groupMult(api), api.tick() * groupMult(api) >= 1 ? 1 : 4)} per row`; };
  foot.append(mk('−', -1), label, mk('+', +1));

  st = { api, cv, ctx: cv.getContext('2d'), tick: api.tick(), book: null, tape: [], lastPrice: null, prevPrice: null, raf: 0, footSync: syncFootLabel };
  try {
    st.zoom = Math.max(0.7, Math.min(2, Number(localStorage.getItem('orderflow.domZoom.v1')) || 1));
    const sp = Number(localStorage.getItem('orderflow.domSplit.v1'));
    if (Number.isFinite(sp) && sp > 0) st.split = Math.max(0.15, Math.min(0.55, sp));
  } catch { /* defaults stand */ }
  syncFootLabel();

  /* The divider is a HANDLE and the ladder is a dial: drag the grey seam to reapportion
     ladder and tape, wheel anywhere over the ladder to stretch the rows and their type -
     his ask verbatim: "stretch the candles and everything else, make them bigger and
     smaller". Both survive the session. */
  cv.addEventListener('pointermove', (e) => {
    if (!st || !st.lastLayout) return;
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    if (st.dragSplit) {
      st.split = Math.max(0.15, Math.min(0.55, (r.width - x) / r.width));
      schedulePaint();
      return;
    }
    const seam = st.lastLayout.ladderW;
    cv.style.cursor = st.lastLayout.tapeW > 0 && Math.abs(x - seam) <= 4 ? 'ew-resize' : '';
  });
  cv.addEventListener('pointerdown', (e) => {
    if (!st || !st.lastLayout || !(st.lastLayout.tapeW > 0)) return;
    const r = cv.getBoundingClientRect();
    if (Math.abs((e.clientX - r.left) - st.lastLayout.ladderW) <= 4) {
      st.dragSplit = true;
      cv.setPointerCapture(e.pointerId);
    }
  });
  cv.addEventListener('pointerup', () => {
    if (st && st.dragSplit) {
      st.dragSplit = false;
      try { localStorage.setItem('orderflow.domSplit.v1', String(st.split || 0.3)); } catch { /* session only */ }
    }
  });
  cv.addEventListener('wheel', (e) => {
    if (!st || !st.lastLayout) return;
    const r = cv.getBoundingClientRect();
    if (e.clientX - r.left > st.lastLayout.ladderW) return; // the tape keeps native scroll feel
    e.preventDefault();
    st.zoom = Math.max(0.7, Math.min(2, (st.zoom || 1) * (e.deltaY < 0 ? 1.08 : 1 / 1.08)));
    try { localStorage.setItem('orderflow.domZoom.v1', String(st.zoom)); } catch { /* session only */ }
    schedulePaint();
  }, { passive: false });

  st.win = openWindow({
    id: WIN_ID,
    title: winTitle(api),
    body,
    foot,
    w: 560,
    h: 640,
    onClose: () => {
      if (!st) return;         // closed programmatically; nothing to unwind
      stopStreams();
      st.ro?.disconnect();
      if (st.raf) cancelAnimationFrame(st.raf);
      st = null;
      api.closed();
    },
  });

  st.ro = new ResizeObserver(() => schedulePaint());
  st.ro.observe(cv);
  startStreams();
  schedulePaint();
}

const winTitle = (api) => `DOM & Tape - ${api.symbol()} ${api.venue()}`;
