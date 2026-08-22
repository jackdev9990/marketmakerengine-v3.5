/* THE LADDER: a resting order book, drawn the way a scalper reads one.
 *
 * This is the engine. It knows nothing about where it lives - the docked column on the right of
 * the chart and the floating DOM window both mount the same thing into a host element, so there
 * is one implementation of the book and two places to put it.
 *
 * WHAT A DOM HAS TO DO THAT A PROFILE DOES NOT
 *
 * A volume profile is a picture of the past and it is allowed to sit still. A book is a picture
 * of intent and it is allowed to lie: every level can be pulled a millisecond after it appears.
 * So the three things this has to get right are not the three things a profile gets right.
 *
 *   1. IT MUST NOT MOVE WHEN THE DATA DOES NOT.  Anything derived per frame from the current
 *      snapshot - the price window, the bar scale - becomes motion. Both are held: the window
 *      recentres only when price leaves a dead zone, and the width reference decays rather than
 *      tracking the instant maximum.
 *   2. IT MUST SHOW CHANGE, NOT JUST STATE.  Size arriving at a level and size being pulled from
 *      it are the whole signal, and a ladder that only paints the current number throws it away.
 *      Every level carries a short flash: brighter when it grows, washed when it is cut.
 *   3. IT MUST REACH.  The owner's complaint, verbatim: "I can only see one percent down, one
 *      percent up." That was ours, not the exchange's - the old ladder drew a fixed 24 rows at up
 *      to x50 grouping, which on a half-dollar tick is +/- $600. The grouping ladder now runs to
 *      x10000 and Fit sizes it so the entire loaded book lands in the column at once.
 *
 * WHAT THE FEED ACTUALLY CONTAINS - and this is a real ceiling, not a setting.
 *
 * Bybit publishes AGGREGATED depth: size per price level, no order ids, no queue. There is no
 * public order-by-order ("level 3") feed for these contracts anywhere, so the deepest honest
 * thing that can be drawn is every level the venue publishes, which is what this draws. The REST
 * book stops at 1000 levels a side. Measured 2026-08-22 with BTC at 77.3k: inverse BTCUSD covers
 * -3.0% / +3.4%, linear BTCUSDT only -0.30% / +0.28%, because a 0.1 tick spends its thousand
 * levels inside a hundred dollars. The header prints the range it actually has, so the column can
 * never imply depth it was not given.
 */
import { PALETTE, short, full } from './draw.js';
import { acquireStream } from './live-streams.js';
import { withAlpha } from './tpo-render.js';

/* THE CONTROL IS HOW FAR THE COLUMN REACHES, not how many ticks are in a row.
 *
 * It used to read "Auto x1500", and the owner's verdict on that was exact: "I don't even know how
 * to operate that thing." He is right, and the reason is that a tick multiple is an implementation
 * detail wearing the clothes of a control. Nobody looks at a book wanting fifteen hundred ticks a
 * row; they want to see one per cent either side, or five, or everything there is. So the setting
 * is the REACH, in the unit the question is asked in, and the row size is derived from it and the
 * height available - which is the arithmetic the reader should never have had to do.
 *
 * `Fit` is the whole loaded book, however far the venue publishes. */
export const RANGES = [0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 25];
export const RANGE_OPTIONS = ['Fit', ...RANGES.map((r) => `${r}%`)];

/* AUTO is not restricted to the stepper's rungs, and it matters more than it sounds. Snapping to
   the manual list meant a book that wanted x1128 got x2000, so the column drew twice the price
   range it needed and half of it was empty shadow. A 1-2-5 decade ladder with the halves in it
   lands within about a tenth of what was asked for, which is the difference between a full column
   and a column with the book squeezed into the middle of it. */
const NICE = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
function niceStep(want) {
  if (!(want > 0)) return 1;
  const decade = 10 ** Math.floor(Math.log10(want));
  for (const n of NICE) if (n * decade >= want) return n * decade;
  return 10 * decade;
}

const TAPE_KEEP = 200;
const FLASH_MS = 420;
const HEAD_H = 46;
const COLHEAD_H = 15;
const FOOT_H = 16;
const TAPE_ROW_H = 15;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lsGet = (k, d) => {
  try {
    const v = Number(localStorage.getItem(k));
    return Number.isFinite(v) && v !== 0 ? v : d;
  } catch { return d; }
};
const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* private mode */ } };

/**
 * Mount a ladder into `host`. Returns the handle its panel or window drives it with.
 *
 * @param {HTMLElement} host   filled edge to edge; gets a controls strip and a canvas
 * @param {{symbol:Function, venue:Function, tick:Function, get:Function, set:Function, time:Function}} api
 */
export function createLadder(host, api) {
  const st = {
    book: null,
    tape: [],
    lastPrice: null,
    prevPrice: null,
    venueWrong: false,
    raf: 0,
    relDom: null,
    relTape: null,
    /* The held view. `center` is the price in the middle of the column; `follow` re-arms it. */
    center: null,
    follow: true,
    peak: 0,
    prevSizes: new Map(),
    flash: new Map(),
    flashDir: new Map(),
    hoverY: null,
    hoverX: null,
    autoGroup: 1,
    tick: api.tick(),
    groupKey: 0,
    split: clamp(lsGet('orderflow.domSplit.v2', 0.34), 0.15, 0.6),
    dead: false,
    layout: null,
    dragSplit: false,
    panFrom: null,
    centerAtGrab: null,
  };

  /* ---------------------------------------------------------------- markup */
  host.classList.add('ladder-host');
  const bar = document.createElement('div');
  bar.className = 'ladder-bar';
  const cv = document.createElement('canvas');
  cv.className = 'ladder-cv';
  host.append(bar, cv);
  const ctx = cv.getContext('2d');

  const mkBtn = (label, title, onClick) => {
    const b = document.createElement('button');
    b.className = 'ctl';
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
  };
  const spacer = () => {
    const s = document.createElement('span');
    s.className = 'ladder-sp';
    return s;
  };

  const groupLabel = document.createElement('span');
  groupLabel.className = 'ladder-group';

  /* Minus reaches LESS far, plus reaches further, and Fit sits past the widest rung - so the
     stepper runs in one direction from "close in" to "everything", which is the order the reach
     itself runs in. */
  const stepRange = (delta) => {
    const cur = rangePct();
    const i = cur == null ? RANGES.length : RANGES.indexOf(cur);
    const next = clamp(i + delta, 0, RANGES.length);
    api.set('domWin.range', next === RANGES.length ? 'Fit' : `${RANGES[next]}%`);
    st.follow = true;
    sync();
  };

  const btnMinus = mkBtn('\u2212', 'Zoom in - a narrower slice of price, in finer rows', () => stepRange(-1));
  const btnPlus = mkBtn('+', 'Zoom out - a wider slice of price, in coarser rows', () => stepRange(+1));
  const btnFit = mkBtn('Fit', 'Show the whole book the venue publishes, however far that reaches', () => {
    api.set('domWin.range', 'Fit');
    st.follow = true;
    sync();
  });
  const btnCentre = mkBtn('Centre', 'Recentre on price and follow it again', () => {
    st.follow = true;
    st.center = null;
    schedulePaint();
  });
  /* The filter cycles rather than opening anything: four useful values, and a control you can
     hold down beats a control you have to go and find. */
  const FILTERS = [0, 2, 5, 10];
  const btnFilter = mkBtn('Filter', 'Hide levels below a share of the biggest one on screen - press to cycle off / 2% / 5% / 10%',
    () => {
      const cur = Number(api.get('domWin.hideBelow')) || 0;
      const i = FILTERS.indexOf(cur);
      api.set('domWin.hideBelow', FILTERS[(i < 0 ? 0 : i + 1) % FILTERS.length]);
      sync();
    });
  const btnCum = mkBtn('Cum', 'Cumulative depth - the size a taker eats through to reach each level',
    () => { api.set('domWin.cumulative', !api.get('domWin.cumulative')); sync(); });
  const btnTape = mkBtn('Tape', 'Show the tape beside the ladder',
    () => { api.set('domWin.showTape', !api.get('domWin.showTape')); sync(); });

  /* GROUPED INTO CLUSTERS, not strung across the strip.
   *
   * Six bare words spaced apart by flex is a row of links, and on a wide panel the gaps grew
   * until the controls had no relationship to each other at all. Three groups instead, each a
   * thing: the row size is a stepper on its own track with the value between its arrows, the two
   * view actions sit together, and the two toggles hold the right edge. That is the arrangement
   * every real ladder uses, and it is readable at a glance because the grouping carries the
   * meaning rather than the labels having to. */
  const stepper = document.createElement('div');
  stepper.className = 'ladder-step';
  stepper.append(btnMinus, groupLabel, btnPlus);

  const actions = document.createElement('div');
  actions.className = 'ladder-grp';
  actions.append(btnFit, btnCentre);

  const toggles = document.createElement('div');
  toggles.className = 'ladder-grp';
  toggles.append(btnFilter, btnCum, btnTape);

  bar.append(stepper, actions, spacer(), toggles);

  /* ------------------------------------------------------------ book maths */

  /** The chosen reach as a percent, or null for Fit. */
  function rangePct() {
    const raw = String(api.get('domWin.range') || 'Fit');
    if (raw === 'Fit') return null;
    const n = parseFloat(raw);
    return RANGES.includes(n) ? n : null;
  }
  const isFit = () => rangePct() == null;
  /* The row size the current reach works out to. Derived every frame rather than stored, because
     it depends on the panel's height as much as on the setting - a taller column at the same
     reach is a finer ladder, which is exactly what someone dragging it taller is asking for. */
  const groupMult = () => st.autoGroup;
  const step = () => (st.tick || 0.5) * groupMult();
  const rowHeight = () => clamp(Number(api.get('domWin.rowHeight')) || 18, 10, 40);

  /* Decimals for a price printed at this row size. A $25 row wants no decimal point; a 0.0001
     row wants four. */
  const decimals = (s) => (s >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(s))));

  /* SIZE IS NOT ALWAYS A BIG NUMBER, and the shared short-number formatter assumes it is: it
     rounds anything under a thousand to a whole figure, so a Hyperliquid book quoted in BTC
     printed every ordinary level as "0". A tape of zeroes next to a live chart is the most
     obviously broken a panel can look, and the data was fine. Below one, the decimals are what
     the number IS. */
  function sizeFormatter() {
    const shortN = api.get('domWin.shortNumbers') !== false;
    return (v) => {
      const a = Math.abs(v);
      if (a > 0 && a < 1) return a < 0.001 ? v.toExponential(1) : String(Number(v.toFixed(4)));
      if (a < 1000) return String(Number(v.toFixed(a < 10 ? 2 : 1)));
      return shortN ? short(v) : full(v, 0);
    };
  }

  /** Bucket one side. BOTH sides floor to the bucket's base price, and the row is labelled with
   *  that base - which is what "rows are 1,250 wide" already means.
   *
   *  Asks used to round UP, on the reasoning that a row must never claim liquidity at a better
   *  price than where it rests. That rule is right at the touch and wrong everywhere else, and on
   *  a coarse grouping it was visibly wrong: with $1,250 rows, a best bid of 77,508 floored to
   *  77,500 while a best ask of 77,509 ceiled to 78,750, so the two halves of the same dollar sat
   *  a full row apart with a hole between them. Every ask above it was shifted a bucket too, which
   *  turns "a wall at 80,000" into a wall that actually rests anywhere from 78,751 upward - a
   *  distortion of the one thing the ladder is being read for.
   *
   *  One base per row means the touch bucket holds both sides at once, which is what it is: the
   *  exact spread is printed in the header, where a number that precise belongs. */
  function bucketSide(levels, s) {
    const m = new Map();
    for (let i = 0; i < levels.length; i++) {
      const p = levels[i][0];
      const b = Math.floor(p / s) * s;
      m.set(b, (m.get(b) || 0) + levels[i][1]);
    }
    return m;
  }

  /* --------------------------------------------------------------- painting */

  function schedulePaint() {
    if (st.dead || st.raf) return;
    st.raf = requestAnimationFrame(() => {
      st.raf = 0;
      paint();
    });
  }

  function paint() {
    if (st.dead) return;
    const W = cv.clientWidth;
    const H = cv.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const bw = Math.round(W * dpr);
    const bh = Math.round(H * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PALETTE.panel || PALETTE.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'middle';

    const showTape = !!api.get('domWin.showTape');
    /* The tape has a floor as well as a share, because below about 150px it has to start
       dropping columns and the first one to go is the clock - which is most of what a tape is
       for. The floor yields on a genuinely narrow panel rather than eating the ladder. */
    /* The tape has a floor AND a ceiling. A floor because below about 150px it starts dropping
       columns, and the first to go is the clock, which is most of what a tape is for. A ceiling
       because a share of the width is the wrong rule once the panel is the whole cell: a third of
       1500px is five hundred pixels of three narrow columns and a lot of nothing, next to a
       ladder that could have used it. Both yield to a genuinely narrow panel. */
    const tapeW = showTape
      ? Math.round(clamp(W * st.split, Math.min(152, W * 0.45), Math.min(360, W * 0.6)))
      : 0;
    const ladderW = W - tapeW;
    st.layout = { W, H, ladderW, tapeW };

    if (st.venueWrong) {
      empty(ladderW, H, 'The order book feed is Bybit and Hyperliquid.');
    } else if (!st.book || (!st.book.b?.length && !st.book.a?.length)) {
      empty(ladderW, H, 'Connecting to the book...');
    } else {
      drawLadder(ladderW, H);
    }
    if (showTape) drawTape(ladderW, tapeW, H);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    /* A flash is animation, so it owns the next frame until it has burnt out. */
    if (st.flash.size) {
      const now = performance.now();
      let alive = false;
      for (const [k, t] of st.flash) {
        if (now - t > FLASH_MS) { st.flash.delete(k); st.flashDir.delete(k); } else alive = true;
      }
      if (alive) schedulePaint();
    }
  }

  function empty(w, H, msg) {
    ctx.font = `11px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.textAlign = 'center';
    ctx.fillText(msg, w / 2, H / 2);
    ctx.textAlign = 'left';
  }

  function drawLadder(ladderW, H) {
    const bids = st.book.b || [];
    const asks = st.book.a || [];
    const bb = bids.length ? bids[0][0] : null;
    const ba = asks.length ? asks[0][0] : null;
    const mid = bb != null && ba != null ? (bb + ba) / 2 : (bb ?? ba ?? 0);
    const bookLo = bids.length ? bids[bids.length - 1][0] : mid;
    const bookHi = asks.length ? asks[asks.length - 1][0] : mid;

    const rowH = rowHeight();
    const top = HEAD_H + COLHEAD_H;
    const bodyH = H - top - FOOT_H;
    const rows = Math.max(3, Math.floor(bodyH / rowH));

    /* THE ROW SIZE FALLS OUT OF THE REACH AND THE HEIGHT, every frame.
     *
     * Fit takes the span from what the venue actually published, which is the answer to "show me
     * the orders at 80k" - one screen holding the whole book rather than the touch. Any other
     * setting takes it from the percentage asked for. Either way it is snapped to a nice number
     * of ticks, because a row size of 1,137 ticks prints prices nobody can read down a column. */
    const wantPct = rangePct();
    const span = wantPct == null
      ? Math.max(bookHi - mid, mid - bookLo) * 2
      : mid * (wantPct / 100) * 2;
    st.autoGroup = niceStep(span / rows / (st.tick || 0.5));
    const s = step();
    const dp = decimals(s);
    const tickDp = decimals(st.tick || 0.5);

    /* THE WINDOW HOLDS STILL until price leaves the middle half of it. A ladder that recentres
       on every tick is a ladder nobody can read a level off. */
    const midBucket = Math.floor(mid / s) * s;
    if (st.center == null) st.center = midBucket;
    if (st.follow && Math.abs(midBucket - st.center) > rows * s * 0.25) st.center = midBucket;
    st.center = Math.round(st.center / s) * s;

    const topPrice = st.center + Math.floor(rows / 2) * s;
    const bidMap = bucketSide(bids, s);
    const askMap = bucketSide(asks, s);

    /* Cumulative depth is measured from the TOUCH outward over the whole book, never over what
       happens to be on screen: the number means "size between here and the spread", and a
       version that restarted at the top of the column would be a different, useless number
       wearing the same label. */
    let cumBid = null;
    let cumAsk = null;
    if (api.get('domWin.cumulative')) {
      cumBid = new Map();
      cumAsk = new Map();
      let run = 0;
      for (const p of [...bidMap.keys()].sort((x, y) => y - x)) { run += bidMap.get(p); cumBid.set(p, run); }
      run = 0;
      for (const p of [...askMap.keys()].sort((x, y) => x - y)) { run += askMap.get(p); cumAsk.set(p, run); }
    }

    const nowT = performance.now();
    const doFlash = api.get('domWin.flash') !== false;
    const sameGroup = st.groupKey === s;
    const sizes = [];
    const visible = [];
    for (let i = 0; i < rows; i++) {
      const p = Math.round((topPrice - i * s) / s) * s;
      const key = p.toFixed(8);
      const bSz = bidMap.get(p) || 0;
      const aSz = askMap.get(p) || 0;
      if (bSz > 0) sizes.push(bSz);
      if (aSz > 0) sizes.push(aSz);
      /* Per SIDE, because a row can now carry both and one key for the pair would let a bid
         growing hide an ask being pulled at the same price. Only like is compared with like: a x1
         size against a x100 size would flash the whole column on every group change, which is
         noise wearing the costume of signal. */
      if (doFlash && sameGroup) {
        for (const [k2, v] of [[key, bSz], [`a${key}`, aSz]]) {
          if (!(v > 0)) continue;
          const prev = st.prevSizes.get(k2);
          if (prev != null && Math.abs(v - prev) / Math.max(prev, 1e-9) > 0.02) {
            st.flash.set(k2, nowT);
            st.flashDir.set(k2, v > prev ? 1 : -1);
          }
        }
      }
      visible.push({ i, p, key, bSz, aSz, cum: cumBid ? (cumBid.get(p) ?? cumAsk.get(p) ?? 0) : 0 });
    }
    /* HIDE THE DUST. A book is hundreds of levels and most of them are a lot or two parked for a
       second; at a coarse reach they are a grey fringe along the whole ladder. The threshold is a
       share of the largest level ON SCREEN rather than an absolute size, so one control works on
       a contract quoted in thousands and one quoted in tenths, and it does not need re-setting
       every time the reach changes. */
    const hideBelow = Math.max(0, Number(api.get('domWin.hideBelow')) || 0);
    if (hideBelow > 0) {
      let biggest = 0;
      for (const r of visible) biggest = Math.max(biggest, r.bSz, r.aSz);
      const floor = biggest * (hideBelow / 100);
      for (const r of visible) {
        if (r.bSz < floor) r.bSz = 0;
        if (r.aSz < floor) r.aSz = 0;
      }
    }

    const nextPrev = new Map();
    for (const r of visible) {
      if (r.bSz > 0) nextPrev.set(r.key, r.bSz);
      if (r.aSz > 0) nextPrev.set(`a${r.key}`, r.aSz);
    }
    st.prevSizes = nextPrev;
    st.groupKey = s;

    /* WIDTH REFERENCE: a high quantile of what is on screen, decayed. Scaling to the maximum
       hands the column to one whale quote and turns every ordinary level into a hairline;
       decaying it means a big order arriving or leaving cannot snap every other bar. */
    sizes.sort((x, y) => x - y);
    const q = sizes.length ? sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * 0.92))] : 1;
    st.peak = Math.max(q || 1, st.peak * 0.94);
    const ref = Math.max(st.peak, 1e-9);
    let cumRef = 1e-9;
    if (cumBid) for (const r of visible) if (r.cum > cumRef) cumRef = r.cum;

    const priceW = clamp(Math.round(ladderW * 0.3), 58, 116);
    const px = (ladderW - priceW) / 2;
    const sideW = px;
    const fmtSize = sizeFormatter();
    const fpx = clamp(Math.round(rowH * 0.62), 8, 13);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, ladderW, H);
    ctx.clip();

    /* -------- header: what this column is looking at, and how far it reaches --------
     *
     * THREE LINES, NOT TWO. The reach line and the imbalance bar shared a row and collided the
     * moment the column was narrower than about three hundred pixels - the exact width someone
     * docks a book at. A header that only fits at one width is a header that is wrong at every
     * other one, so each fact gets its own line and the line either fits or is dropped whole. */
    ctx.font = `600 12px ${PALETTE.uiNum}`;
    ctx.textAlign = 'left';
    const up = st.prevPrice == null || st.lastPrice == null || st.lastPrice >= st.prevPrice;
    const shown = st.lastPrice ?? mid;
    ctx.fillStyle = st.lastPrice != null ? (up ? PALETTE.buy : PALETTE.sell) : PALETTE.ink;
    ctx.fillText(full(shown, tickDp), 8, 12);
    ctx.font = `10px ${PALETTE.uiNum}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.textAlign = 'right';
    if (bb != null && ba != null) ctx.fillText(`spread ${full(ba - bb, tickDp)}`, ladderW - 8, 12);

    /* The reach, in the two units that matter: where the book stops, and how far that is from
       price. Anyone asking "why can I not see 80k" reads the answer off this line. */
    const pct = (p) => `${p >= mid ? '+' : ''}${(((p - mid) / (mid || 1)) * 100).toFixed(2)}%`;
    ctx.font = `9px ${PALETTE.uiNum}`;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.textAlign = 'left';
    ctx.fillText(`book ${full(bookLo, 0)} - ${full(bookHi, 0)}`, 8, 26);
    ctx.textAlign = 'right';
    ctx.fillText(`${pct(bookLo)} / ${pct(bookHi)}`, ladderW - 8, 26);

    /* Depth imbalance over the loaded book, as one bar on its own line. Not decoration: it is
       the only figure here that says which side is actually carrying size. */
    let sumB = 0;
    let sumA = 0;
    for (const v of bidMap.values()) sumB += v;
    for (const v of askMap.values()) sumA += v;
    const tot = sumB + sumA || 1;
    const ratio = `${Math.round((sumB / tot) * 100)}/${Math.round((sumA / tot) * 100)}`;
    const ratioW = ctx.measureText(ratio).width;
    const barX = 8;
    const barW = ladderW - 8 - barX - ratioW - 6;
    if (barW > 40) {
      ctx.fillStyle = withAlpha(PALETTE.buy, 0.55);
      ctx.fillRect(barX, 34, barW * (sumB / tot), 5);
      ctx.fillStyle = withAlpha(PALETTE.sell, 0.55);
      ctx.fillRect(barX + barW * (sumB / tot), 34, barW * (sumA / tot), 5);
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.textAlign = 'right';
      ctx.fillText(ratio, ladderW - 8, 37);
    }

    /* -------- column heads -------- */
    ctx.fillStyle = withAlpha(PALETTE.ink, 0.04);
    ctx.fillRect(0, HEAD_H, ladderW, COLHEAD_H);
    ctx.font = `600 9px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.textAlign = 'right';
    ctx.fillText('BID', px - 6, HEAD_H + COLHEAD_H / 2);
    ctx.textAlign = 'center';
    ctx.fillText('PRICE', px + priceW / 2, HEAD_H + COLHEAD_H / 2);
    ctx.textAlign = 'left';
    ctx.fillText('ASK', px + priceW + 6, HEAD_H + COLHEAD_H / 2);
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEAD_H + COLHEAD_H + 0.5);
    ctx.lineTo(ladderW, HEAD_H + COLHEAD_H + 0.5);
    ctx.stroke();

    /* -------- the rows -------- */
    ctx.font = `${fpx}px ${PALETTE.uiNum}`;
    let maxRow = 0;
    for (const r of visible) maxRow = Math.max(maxRow, r.bSz, r.aSz);
    const lastRowIdx = st.lastPrice != null
      ? Math.round((topPrice - Math.floor(st.lastPrice / s) * s) / s) : -1;

    for (const r of visible) {
      const y = top + r.i * rowH;
      if (y + rowH < top || y > top + bodyH) continue;
      if (r.i % 2 === 1) {
        ctx.fillStyle = withAlpha(PALETTE.ink, 0.015);
        ctx.fillRect(0, y, ladderW, rowH);
      }
      /* PAST THE EDGE OF WHAT WAS PUBLISHED. An empty row inside the book means nobody is
         bidding there; an empty row outside it means nobody told us. Those are opposite facts
         and a ladder that draws them identically is lying by omission, so everything beyond the
         venue's last level is dropped into shadow. */
      const beyond = r.p > bookHi || r.p < bookLo;
      if (beyond) {
        ctx.fillStyle = withAlpha(PALETTE.bg, 0.8);
        ctx.fillRect(0, y, ladderW, rowH);
      }
      if (r.i === lastRowIdx) {
        ctx.fillStyle = withAlpha(up ? PALETTE.buy : PALETTE.sell, 0.14);
        ctx.fillRect(0, y, ladderW, rowH);
      }
      /* The touch gets a seam, so the eye lands on the spread without hunting for it. */
      if (bb != null && r.p <= bb && r.p + s > bb) {
        ctx.fillStyle = withAlpha(PALETTE.ink, 0.35);
        ctx.fillRect(0, y, ladderW, 1);
      }

      /* BOTH SIDES OF A ROW, not whichever happened to be larger.
       *
       * A row used to draw one side - the bid if it had any, otherwise the ask - which was
       * invisible while the two sides never shared a bucket. They share the touch bucket now, and
       * that is the single most-watched row on the ladder: showing only its bid there would hide
       * the offer being lifted. Each side keeps its own column, so they cannot collide. */
      const drawSide = (sz, isBid) => {
        if (!(sz > 0)) return;
        const col = isBid ? PALETTE.buy : PALETTE.sell;
        const w = Math.max(2, Math.min(sideW - 6, Math.round((sz / ref) * (sideW - 6))));
        const capped = w >= sideW - 6;
        const key = isBid ? r.key : `a${r.key}`;
        const age = st.flash.get(key);
        const k = age != null ? 1 - (nowT - age) / FLASH_MS : 0;
        const grew = (st.flashDir.get(key) ?? 1) > 0;

        if (cumBid) {
          const cw = Math.max(1, Math.round((r.cum / cumRef) * (sideW - 6)));
          ctx.fillStyle = withAlpha(col, 0.1);
          ctx.fillRect(isBid ? px - cw : px + priceW, y + 1, cw, rowH - 2);
        }
        ctx.fillStyle = k > 0 && !grew
          ? withAlpha(PALETTE.ink, 0.14 + 0.22 * k)
          : withAlpha(col, 0.34 + (k > 0 ? 0.44 * k : 0));
        ctx.fillRect(isBid ? px - w : px + priceW, y + 1, w, rowH - 2);
        /* The biggest resting level in the column is outlined rather than recoloured: it is the
           one row being watched for a pull, and it has to stay findable at a glance. */
        if (sz === maxRow && maxRow > 0) {
          ctx.strokeStyle = withAlpha(col, 0.95);
          ctx.lineWidth = 1;
          ctx.strokeRect((isBid ? px - w : px + priceW) + 0.5, y + 1.5, Math.max(1, w - 1), Math.max(1, rowH - 3));
        }
        if (rowH >= 12) {
          ctx.fillStyle = capped || sz === maxRow ? PALETTE.ink : PALETTE.inkDim;
          ctx.textAlign = isBid ? 'right' : 'left';
          ctx.fillText(fmtSize(sz), isBid ? px - 5 : px + priceW + 5, y + rowH / 2);
        }
      };
      drawSide(r.bSz, true);
      drawSide(r.aSz, false);

      ctx.fillStyle = beyond ? withAlpha(PALETTE.inkFaint, 0.5)
        : r.i === lastRowIdx ? PALETTE.ink : PALETTE.inkDim;
      ctx.textAlign = 'center';
      ctx.fillText(full(r.p, dp), px + priceW / 2, y + rowH / 2);
    }

    /* Column rules over the rows, so the ladder reads as three columns rather than as a
       gradient somebody spilled. */
    ctx.strokeStyle = withAlpha(PALETTE.line, 0.9);
    ctx.beginPath();
    ctx.moveTo(Math.round(px) + 0.5, top);
    ctx.lineTo(Math.round(px) + 0.5, top + bodyH);
    ctx.moveTo(Math.round(px + priceW) + 0.5, top);
    ctx.lineTo(Math.round(px + priceW) + 0.5, top + bodyH);
    ctx.stroke();

    /* -------- footer: the hovered row, in full -------- */
    ctx.fillStyle = withAlpha(PALETTE.ink, 0.04);
    ctx.fillRect(0, H - FOOT_H, ladderW, FOOT_H);
    ctx.font = `9px ${PALETTE.uiNum}`;
    ctx.textAlign = 'left';
    const idx = st.hoverY != null && st.hoverX != null && st.hoverX < ladderW
      ? Math.floor((st.hoverY - top) / rowH) : -1;
    const hovered = idx >= 0 && idx < visible.length ? visible[idx] : null;
    if (hovered) {
      const dist = ((hovered.p - mid) / (mid || 1)) * 100;
      /* A row that carries both sides has to name them, or the number is ambiguous at exactly
         the row where it matters most. */
      const parts = [];
      if (hovered.bSz > 0) parts.push(`bid ${fmtSize(hovered.bSz)}`);
      if (hovered.aSz > 0) parts.push(`ask ${fmtSize(hovered.aSz)}`);
      ctx.fillStyle = PALETTE.inkDim;
      ctx.fillText(
        `${full(hovered.p, dp)}  ${dist >= 0 ? '+' : ''}${dist.toFixed(3)}%  ${parts.join('  ') || '-'}`
        + (cumBid && hovered.cum ? `  cum ${fmtSize(hovered.cum)}` : ''),
        8, H - FOOT_H / 2,
      );
      const hy = top + idx * rowH;
      ctx.strokeStyle = withAlpha(PALETTE.ink, 0.28);
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, hy + 0.5, ladderW - 1, rowH - 1);
    } else {
      /* THE FOOTER IS THE MANUAL. Nobody reads a help page for a ladder, and the two gestures
         that make this thing usable - the wheel moves through price, a modifier stretches the
         rows - are invisible until someone tries them. Stating them where the eye already goes
         for the row size costs a line and removes the whole "I do not know how to operate that"
         problem. It gives way to the hovered row's numbers, which are worth more once the
         pointer is actually in the ladder. */
      ctx.fillStyle = PALETTE.inkFaint;
      const covered = ((rows * s) / 2 / (mid || 1)) * 100;
      const bits = [
        /* "covers", because this number is what the column ACTUALLY shows while the control above
           says what was asked for. Row sizes snap to a readable step, so the two differ by a
           fraction - and two bare percentages that disagree read as a bug rather than as the
           difference between a request and a result. */
        `covers ${'\u00b1'}${covered.toFixed(covered < 1 ? 2 : 1)}%`,
        `${full(s, dp)} ${api.quote ? api.quote() : ''}`.trim() + ' per row',
      ];
      if (!st.follow) bits.push('held - press Follow');
      else bits.push('scroll to move, ctrl+scroll to stretch');
      ctx.fillText(bits.join('  \u00b7  '), 8, H - FOOT_H / 2);
    }
    ctx.restore();

    /* The control says how far the column reaches, because that is the question. On Fit the
       reach is whatever the venue published, so it reports the number rather than promising
       one. */
    const covered = ((rows * s) / 2 / (mid || 1)) * 100;
    groupLabel.textContent = isFit()
      ? `Fit ${'\u00b1'}${covered.toFixed(covered < 1 ? 2 : 1)}%`
      : `${'\u00b1'}${rangePct()}%`;
    btnCum.classList.toggle('on', !!api.get('domWin.cumulative'));
    btnTape.classList.toggle('on', !!api.get('domWin.showTape'));
    btnFit.classList.toggle('on', isFit());
    btnCentre.classList.toggle('on', !st.follow);
    btnFilter.classList.toggle('on', (Number(api.get('domWin.hideBelow')) || 0) > 0);
    btnFilter.textContent = (Number(api.get('domWin.hideBelow')) || 0) > 0
      ? `Filter ${api.get('domWin.hideBelow')}%` : 'Filter';
  }

  function drawTape(x0, tapeW, H) {
    const dpT = clamp(decimals(st.tick || 0.5), 1, 4);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, tapeW, H);
    ctx.clip();
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0 + 0.5, 0);
    ctx.lineTo(x0 + 0.5, H);
    ctx.stroke();

    /* THREE COLUMNS SIZED FROM THE COLUMN, not from three fixed offsets. The old geometry put
       price at a constant 52px from the right edge and time at a constant 8px from the left, so
       below about 170px of tape the timestamp ran straight through the price - the two most
       important numbers on the strip, overlapping. Widths come out of the width available, and
       the clock is the first thing dropped when there is not enough of it: a time you cannot
       read is worth less than a price you can. */
    const padX = 6;
    const inner = tapeW - padX * 2;
    /* MEASURED, not guessed. Percentage splits are a guess about how wide "18:48:08" and
       "77,174.0" render, and the guess was wrong by a few pixels at exactly the width someone
       docks this at - which is how the clock ended up touching the price. The three columns are
       sized from what the strings actually measure in this font, and the clock is dropped whole
       when the sum stops fitting: a time you cannot read is worth less than a price you can. */
    ctx.font = `10px ${PALETTE.uiNum}`;
    const sizeW = Math.max(34, Math.ceil(ctx.measureText('888.8k').width) + 6);
    const priceProbe = Math.ceil(ctx.measureText(full(st.lastPrice ?? 88888.8, dpT)).width) + 8;
    const room = inner - sizeW - priceProbe;
    /* Three tiers rather than two. When the full clock will not fit, the hour is the part worth
       losing - anyone reading a tape knows what hour it is, and mm:ss is what they are actually
       comparing between prints. Dropping the column entirely is the last resort, not the first. */
    const clock = room >= Math.ceil(ctx.measureText('00:00:00').width) + 8 ? 'full'
      : room >= Math.ceil(ctx.measureText('00:00').width) + 8 ? 'short' : 'none';
    const sizeX = x0 + tapeW - padX;
    const priceX = sizeX - sizeW;
    const timeX = clock === 'none' ? null : x0 + padX;
    const showTime = clock !== 'none';
    const stamp = (ts) => {
      const t = api.time(ts);
      return clock === 'full' ? t : t.slice(-5);
    };

    ctx.fillStyle = withAlpha(PALETTE.ink, 0.04);
    ctx.fillRect(x0 + 1, HEAD_H, tapeW, COLHEAD_H);
    ctx.font = `600 9px ${PALETTE.ui}`;
    ctx.fillStyle = PALETTE.inkDim;
    if (timeX != null) {
      ctx.textAlign = 'left';
      ctx.fillText('TIME', timeX, HEAD_H + COLHEAD_H / 2);
    }
    ctx.textAlign = 'right';
    ctx.fillText('PRICE', priceX, HEAD_H + COLHEAD_H / 2);
    ctx.fillText('SIZE', sizeX, HEAD_H + COLHEAD_H / 2);

    const top = HEAD_H + COLHEAD_H;
    const n = Math.floor((H - top - 2) / TAPE_ROW_H);
    /* A BLANK COLUMN IS AMBIGUOUS. An empty tape means either "this market has not traded yet"
       or "this panel is broken", and for the first few seconds after opening it is always the
       first - so it says so instead of leaving a third of the panel to be interpreted. */
    if (!st.tape.length) {
      ctx.font = `11px ${PALETTE.ui}`;
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.textAlign = 'center';
      ctx.fillText('Waiting for prints\u2026', x0 + tapeW / 2, top + 26);
      ctx.textAlign = 'left';
    }
    /* Prints are scaled against the recent tape rather than an absolute number, so the same
       column reads on a contract that trades in thousands and one that trades in tenths. */
    const recent = st.tape.slice(-Math.max(n, 40)).map((t) => t.size).sort((a, b) => a - b);
    const ref = recent.length ? recent[Math.floor(recent.length * 0.9)] || 1 : 1;
    const fmtSz = sizeFormatter();
    ctx.font = `10px ${PALETTE.uiNum}`;
    for (let i = 0; i < n && i < st.tape.length; i++) {
      const t = st.tape[st.tape.length - 1 - i];
      const y = top + i * TAPE_ROW_H;
      const col = t.side === 'buy' ? PALETTE.buy : PALETTE.sell;
      const w = Math.min(tapeW - 2, Math.round((t.size / ref) * (tapeW - 2)));
      ctx.fillStyle = withAlpha(col, t.size >= ref ? 0.22 : 0.1);
      ctx.fillRect(x0 + 1, y, Math.max(1, w), TAPE_ROW_H - 1);
      if (timeX != null) {
        ctx.fillStyle = PALETTE.inkFaint;
        ctx.textAlign = 'left';
        ctx.fillText(stamp(t.ts), timeX, y + TAPE_ROW_H / 2);
      }
      ctx.fillStyle = col;
      ctx.textAlign = 'right';
      ctx.fillText(full(t.price, dpT), priceX, y + TAPE_ROW_H / 2);
      ctx.fillStyle = t.size >= ref ? PALETTE.ink : PALETTE.inkDim;
      ctx.fillText(fmtSz(t.size), sizeX, y + TAPE_ROW_H / 2);
    }
    ctx.restore();
  }

  /* ----------------------------------------------------------- interaction */

  const seamHit = (x) => !!st.layout && st.layout.tapeW > 0 && Math.abs(x - st.layout.ladderW) <= 4;

  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (st.dragSplit) {
      st.split = clamp((r.width - x) / r.width, 0.15, 0.6);
      schedulePaint();
      return;
    }
    if (st.panFrom != null) {
      const moved = Math.round((y - st.panFrom) / rowHeight());
      if (moved !== 0) {
        st.center = (st.centerAtGrab ?? st.center) + moved * step();
        st.follow = false;
        schedulePaint();
      }
      return;
    }
    st.hoverX = x;
    st.hoverY = y;
    cv.style.cursor = seamHit(x) ? 'ew-resize' : 'crosshair';
    schedulePaint();
  });

  cv.addEventListener('pointerleave', () => {
    st.hoverX = null;
    st.hoverY = null;
    schedulePaint();
  });

  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    if (seamHit(x)) {
      st.dragSplit = true;
      cv.setPointerCapture(e.pointerId);
      return;
    }
    if (st.layout && x < st.layout.ladderW) {
      st.panFrom = e.clientY - r.top;
      st.centerAtGrab = st.center;
      cv.setPointerCapture(e.pointerId);
    }
  });

  const endDrag = () => {
    if (st.dragSplit) lsSet('orderflow.domSplit.v2', st.split);
    st.dragSplit = false;
    st.panFrom = null;
  };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);

  /* Double-click anywhere in the ladder is the universal "put it back": recentre and follow. */
  cv.addEventListener('dblclick', () => {
    st.follow = true;
    st.center = null;
    schedulePaint();
  });

  /* WHEEL IS SCROLL, MODIFIER IS ZOOM. The vertical axis of a DOM is price, and the reflex over
     a price ladder is to move through price - so the plain wheel does that and stops following,
     the way scrolling a chart stops it auto-panning. Ctrl, shift or cmd stretches the rows. */
  cv.addEventListener('wheel', (e) => {
    const r = cv.getBoundingClientRect();
    if (!st.layout || e.clientX - r.left > st.layout.ladderW) return;  // the tape keeps native feel
    e.preventDefault();
    if (e.ctrlKey || e.shiftKey || e.metaKey) {
      api.set('domWin.rowHeight', clamp(Math.round(rowHeight() + (e.deltaY < 0 ? 1 : -1)), 10, 40));
      schedulePaint();
      return;
    }
    const rowsMoved = Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / 40));
    st.center = (st.center ?? 0) - rowsMoved * step();
    st.follow = false;
    schedulePaint();
  }, { passive: false });

  /* -------------------------------------------------------------- streams */

  function stopStreams() {
    if (st.relDom) st.relDom();
    if (st.relTape) st.relTape();
    st.relDom = null;
    st.relTape = null;
  }

  function startStreams() {
    stopStreams();
    /* Two venues publish a book here and they publish very different ones - see the server's
       own note. Anything else says so plainly rather than showing an empty ladder. */
    st.venueWrong = api.venue() !== 'bybit' && api.venue() !== 'hyperliquid';
    if (st.venueWrong) { schedulePaint(); return; }

    /* ASK FOR EVERYTHING THE SERVER HAS. The old rule scaled depth to the row count, which was
       backwards twice over: rows are a display choice, and grouping multiplies how many raw
       levels one row consumes. 1000 is the REST book's own ceiling and reaching it is the
       entire point of this column. */
    st.relDom = acquireStream('/api/dom?' + new URLSearchParams({
      symbol: api.symbol(), venue: api.venue(), levels: 1000,
    }), (ev) => {
      let next;
      try { next = JSON.parse(ev.data); } catch { return; }
      /* THE BOOK ARRIVES IN TWO CADENCES and the fast one is not the whole book: the server
         sends the near 150 levels ten times a second and the full ladder once, because the far
         levels are re-seeded from REST every thirty seconds and retransmitting them is waste.
         Replacing state with a fast frame therefore threw the deep tail away nine frames out of
         ten - which is most of why this only ever showed a percent either side. The tail already
         held is kept beyond the fresh frame's own edge. */
      if (next.full === false && st.book) {
        const keepTail = (held, fresh, dir) => {
          if (!held || !held.length) return fresh;
          const edge = fresh.length ? fresh[fresh.length - 1][0] : null;
          if (edge == null) return held;
          return fresh.concat(held.filter(([p]) => (dir < 0 ? p < edge : p > edge)));
        };
        next = {
          ...next,
          b: keepTail(st.book.b, next.b, -1),
          a: keepTail(st.book.a, next.a, +1),
        };
      }
      st.book = next;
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

  /* --------------------------------------------------------------- handle */

  function sync() {
    st.tick = api.tick();
    schedulePaint();
  }

  const ro = new ResizeObserver(() => schedulePaint());
  ro.observe(cv);
  startStreams();
  schedulePaint();

  return {
    /** Point at a different instrument. Everything held is per-instrument, so all of it goes. */
    repoint() {
      st.book = null;
      st.tape = [];
      st.lastPrice = null;
      st.prevPrice = null;
      st.center = null;
      st.follow = true;
      st.peak = 0;
      st.prevSizes = new Map();
      st.flash.clear();
      st.flashDir.clear();
      st.tick = api.tick();
      startStreams();
      schedulePaint();
    },
    sync,
    destroy() {
      st.dead = true;
      stopStreams();
      ro.disconnect();
      if (st.raf) cancelAnimationFrame(st.raf);
      host.classList.remove('ladder-host');
      bar.remove();
      cv.remove();
    },
  };
}
