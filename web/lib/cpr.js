/* CPR - the composite profile on the right.
 *
 * Where the footprint asks "what happened in each bar", the CPR asks "where did the volume sit
 * over a whole period", and it keeps asking it in the same column no matter how far you zoom the
 * bars. That is why it is a separate indicator with its own data source, session and tick, rather
 * than a wider version of the bar profile.
 *
 * Periods over traded volume - visible range, session, day, week, month - are computed from the
 * same cells the footprint draws. Live DOM is a different source entirely: the resting order book
 * rather than the tape. This project does not subscribe to an order book yet, so those rows are
 * disabled in the panel with that reason on them, and this renderer draws the traded-volume
 * periods it genuinely has.
 */

import { PALETTE, short, full, dimmed, deviceRatio, snapTo, crispStroke, crispFont } from './draw.js';
import { maxOf, minOf } from './extent.js';
import { PHONE } from './device.js';
import { volumeProfile, sessionKeyOf } from './profile.js';
import { withAlpha } from './tpo-render.js';

/** Bars belonging to the selected period, counting back from the newest bar. */
export function barsForPeriod(bars, period, session) {
  if (!bars.length || period === 'Visible range' || period === 'Live DOM') return bars;
  const keyOf = (ts) => sessionKeyOf(ts, period, session);
  const want = keyOf(bars[bars.length - 1].timeStart);
  return bars.filter((b) => keyOf(b.timeStart) === want);
}

/**
 * @param {object} profile  volumeProfile() output
 * @param {object} geom     { yOf, tick, clipTop, clipBottom, gutterX, gutterW }
 * @param {object} cfg      flattened CPR settings
 */
/* THE MOUNTAIN CAP (owner: the bars were "maxed" and he "can't tell how big they are" - he wants
 * to read them "like a mountain"). The longest row used to take the WHOLE bar span, so every
 * other row was judged against a full-length ruler and the profile's shape was invisible: one
 * dominant row and the rest were slivers. The tallest bar now tops out at 76% of the span, which
 * leaves headroom for the numbers and makes the relative sizes - the mountain itself - legible.
 * Both columns (CPR and CPL) are drawn by this one function, so the cap is symmetric. */
const PROFILE_HEADROOM = 0.76;

/* THE DOM SIZE CURVE (owner, 2026-10-03: "almost every bar hits the maximum length... I cannot
 * tell 4 million from 18 million"). A resting-order bar's width used to be LINEAR against the
 * 90th-percentile size on screen, clamped at the top - so every level at or above ordinary depth
 * drew the same full-length bar and the ladder read as identical horizontal lines.
 *
 * Width is now a fixed function of ABSOLUTE size (USD of resting orders), so a given size always
 * draws at the same fraction of the column whatever else is on screen, and scrolling or new data
 * cannot make other bars grow or shrink:
 *
 *     frac(size) = DOM_BAR_CAP * (1 - exp(-(size / DOM_BAR_REF) ** DOM_BAR_POWER))
 *
 * The cap is an asymptote rather than a clamp: bars keep growing slightly forever but flatten
 * out approaching it and never reach it, so no bar ever spans the column or touches the far
 * edge. POWER < 1 spreads the range a trader actually compares instead of a straight line.
 * Anchors, as a fraction of the maximum bar span: 100K -> 2% (a visible stub), 500K -> 8%,
 * 1M -> 13%, 4M -> 37%, 10M -> 63%, 18M -> 80%, 30M -> 90%, 100M -> 97%. Tune here, nowhere
 * else; the column's width setting still scales the whole span proportionally. */
const DOM_BAR_CAP = 0.97;    // asymptote: the widest bar approaches but never reaches this
const DOM_BAR_REF = 9.5e6;   // the resting size that draws at ~61% of the maximum span
const DOM_BAR_POWER = 0.85;  // < 1 spreads the 0.1M-20M comparison range

/** The fraction (0..DOM_BAR_CAP) of the maximum bar span a resting size draws at. */
const domBarFrac = (size) => {
  const s = Number(size) > 0 ? Number(size) : 0;
  return DOM_BAR_CAP * (1 - Math.exp(-((s / DOM_BAR_REF) ** DOM_BAR_POWER)));
};

export function drawCpr(ctx, profile, geom, cfg) {
  if (!cfg.show || !profile || !profile.rows.length) return;
  const { yOf, gutterX, gutterW } = geom;
  /* THE COMPOSITE PROFILE IS A COLUMN OF BARS IN A GUTTER, which is the same shape as the side
     profile beside it and had the same fault: rows rounded to whole CSS pixels, lengths rounded
     to whole CSS pixels, and a "+0.5" gutter edge that is a hairline only at a ratio of exactly
     one. All three are exact at a given device ratio, and this column is on screen permanently. */
  const cdpr = deviceRatio(geom);
  const cOne = 1 / cdpr;
  const cSnap = (v) => (geom.crisp === false ? v : snapTo(v, cdpr));
  /* THE ROW IS A PRICE SPAN: the chart's tick COUNT x the venue's price per tick. This used to
     read the tick count as DOLLARS - his "80" became $80, ten times the true $8 - so every $1
     row drew $80 tall, overprinting its 79 neighbours bar-for-bar and number-for-number. That
     overlap was both the unreadable column and the FPS hole. */
  const tickPrice = Number(geom.tickPrice) > 0 ? Number(geom.tickPrice) : 1;
  const rowTick = Math.max(tickPrice, geom.tick * tickPrice * Math.max(1, cfg.tickSync ? 1 : cfg.tickMultiplier));
  const font = cfg.font || PALETTE.mono;

  if (cfg.background && !cfg.themeOverride) {
    ctx.fillStyle = cfg.backgroundColor;
    ctx.fillRect(cSnap(gutterX), cSnap(geom.clipTop), cSnap(gutterX + gutterW) - cSnap(gutterX),
      cSnap(geom.clipBottom) - cSnap(geom.clipTop));
  }

  if (cfg.showEdgeLine) {
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const ge = crispStroke(cfg.flipSide ? gutterX + gutterW : gutterX, cdpr, 1);
    ctx.lineWidth = ge.width;
    ctx.moveTo(ge.pos, geom.clipTop);
    ctx.lineTo(ge.pos, geom.clipBottom);
    ctx.stroke();
  }

  const margin = cfg.removeClusterMargin ? 0 : 1;
  const inVa = (p) => Number.isFinite(profile.vah) && p <= profile.vah && p >= profile.val;
  const threshold = cfg.clusterFilter ? cfg.filterThreshold : 0;
  const valueOf = (r) => (cfg.filterBy === 'Delta' ? Math.abs(r.delta) : cfg.filterBy === 'Trades' ? r.trades : r.total);
  const labelOf = (r) => {
    const val = cfg.textType === 'Text Split' ? r.delta : r.total;
    return cfg.domShortNumbers ? short(val) : full(val, 0);
  };

  /* THE NUMBERS GET THEIR OWN COLUMN, and the bars get what is left.
   *
   * Both used to be measured from the same edge: a bar grew out of the gutter's origin and the
   * row's value was printed AT that origin, which is the one x every single bar covers. So the
   * longest rows - the ones worth reading - drew straight through their own digits, and the
   * column read as a rendering fault rather than as a profile. The label strip is reserved out of
   * the gutter first, once, at the end away from the bars; nothing overlaps and the values line up
   * as a column of right-aligned numbers.
   *
   * ONE SIZE for the whole column. The size was derived per row from that row's height, so a
   * clipped row at either edge printed a size or two smaller than its neighbours - a ragged column
   * of numbers, which is the same fault the cluster grid was fixed for. */
  const gauge = profile.rows.find((r) => {
    const y = yOf(r.price + rowTick);
    return y >= geom.clipTop && y <= geom.clipBottom;
  }) || profile.rows[0];
  const rowSpan = Math.abs(yOf(gauge.price) - yOf(gauge.price + rowTick));
  /* READABLE AT ARM'S LENGTH. The 10px cap was a desktop monitor's answer; a phone is read
       at half that distance and through a fingertip's shadow, so it earns two more points.
       The 8px row floor also loosens there - zoomed in, the numbers arrive one row sooner. */
  const textOn = cfg.textType !== 'None' && rowSpan >= (PHONE ? 7 : 8);
  const textPx = Math.max(7, Math.min(PHONE ? 12 : 10, Math.floor(rowSpan) - 2));
  let labelW = 0;
  if (textOn) {
    ctx.font = `500 ${crispFont(textPx)}px ${font}`;
    for (const r of profile.rows) {
      if (threshold && valueOf(r) < threshold) continue;
      const y = yOf(r.price + rowTick);
      if (y + rowSpan < geom.clipTop || y > geom.clipBottom) continue;
      labelW = Math.max(labelW, ctx.measureText(labelOf(r)).width);
    }
    /* Never more than half the gutter: a wide number must not squeeze the bars out of existence,
       and past that point the profile has stopped being a profile. */
    labelW = Math.min(gutterW * 0.5, Math.ceil(labelW) + 6);
  }
  /* Which END the numbers stand at: the one the bars grow AWAY from. */
  /* FLUSH TO THE CANDLES (owner: the bars sat "inside of it, not on the edge"): the gutter's
     inner edge IS the boundary with the chart's own candles, so the rows run all the way to it.
     The old 2px holdback left a hairline of empty gutter between every row and the chart, and
     read as a column that had been placed wrong rather than padded on purpose. */
  const barSpan = Math.max(2, gutterW - labelW);
  /* The strip the numbers reserved is taken from the side the bars grow AWAY from, for both
     orientations - it has to, because that is where the numbers actually stand. Reserving it on
     the origin side instead (the old flipSide:false branch) pushed every row labelW pixels off
     the candle boundary: the column floated in its own gutter with a dead strip between it and
     the chart, exactly the "placed wrong" look the FLUSH note above was written against. */
  const barOrigin = cfg.flipSide ? gutterX + gutterW : gutterX;
  const textX = cfg.flipSide ? gutterX + labelW - 4 : gutterX + gutterW - 2;

  /* ROWS AGGREGATE INTO BANDS of rowTick. The profile's own rows sit on the recorded cell grid
     ($1 here), while the row the settings describe is rowTick - so drawing the raw rows meant
     drawing every cell of a band stacked to the band's full height, 80 deep in the worst case.
     One band, one bar, one number: the tallest row wins the length, deltas and trades sum, and
     the band holds the POC if any row inside it was the busiest. */
  /* BANDS ARE GRID LINES, NOT A WALK. Grouping by break-on-distance chains: a ladder that
     descends gradually is always within one rowTick of its own running low, so one band swallowed
     the whole descent and painted the column one solid colour - the cheapest thing a profile can
     look like. Each row is quantised to its absolute band on the price grid instead, so a band
     is a fixed $rowTick slice of the ladder and the shape is the ladder's real shape. */
  const bands = new Map();
  for (const r of profile.rows) {
    const key = Math.floor(r.price / rowTick);
    let band = bands.get(key);
    if (!band) {
      band = { hi: (key + 1) * rowTick, lo: key * rowTick, total: 0, delta: 0, trades: 0 };
      bands.set(key, band);
    }
    band.total += r.total;
    band.delta += r.delta;
    band.trades += r.trades || 0;
  }

  for (const r of bands.values()) {
    if (threshold && valueOf(r) < threshold) continue;
    const rMid = (r.lo + r.hi) / 2;
    const yTop = yOf(r.lo);
    const h = Math.max(1, yOf(r.hi) - yTop);
    /* Skip what is fully outside, CLAMP what straddles the edge.
     *
     * Skipping alone let a row that begins just above the bottom draw its full height past it -
     * three pixels of order book over the time axis, repainted on every book update, which is
     * exactly the flicker along the bottom edge that reads as the column being buggy. A row is
     * clipped to its own pane like everything else that lives in one. */
    if (yTop + h < geom.clipTop || yTop > geom.clipBottom) continue;
    const yClipped = Math.max(geom.clipTop, yTop);
    const hClipped = Math.min(geom.clipBottom, yTop + h) - yClipped;
    if (hClipped <= 0) continue;

    const w = Math.max(cOne, cSnap((r.total / profile.maxTotal) * barSpan * PROFILE_HEADROOM));
    const x = cSnap(cfg.flipSide ? barOrigin - w : barOrigin);
    /* THE POC IS ONE PRICE, NOT ONE PER BAND. The band loop used to record every band's own
       busiest row as a POC, so isPoc held for EVERY band and the POC styling - a yellow fill and
       a yellow border, both on for the CPL - painted the whole column yellow and swallowed
       whatever colour the bars themselves carried (owner, 2026-10-03: "why is the CPL yellow").
       The POC is the profile's busiest price; only the band containing it wears the marking. */
    const isPoc = Number.isFinite(profile.poc) && profile.poc >= r.lo && profile.poc < r.hi;

    /* THE SAME LATTICE the cluster grid uses, and the same opaque fill.
     *
     * This column stands right beside the footprint, and it was drawing every row half a pixel
     * short of its own boundary - an antialiased edge under all of them - and quieting the rows
     * outside the value area with globalAlpha, which drains a colour toward the ground instead of
     * lowering its contrast. Two renderers with two different answers to the same question read
     * as two different products in one window. */
    const ry = cSnap(yClipped);
    const rowH = Math.max(cOne, cSnap(yClipped + hClipped) - ry);
    /* The row margin in DEVICE pixels: subtracting a CSS one from a snapped height puts the
       bottom edge back between pixels, which is the fault the snap was for. */
    const rh = Math.max(cOne, rowH - (margin && rowH >= 4 * cOne ? cOne : 0));
    const quiet = inVa(rMid) ? 1 : cfg.outsideVaOpacity / 100;
    ctx.fillStyle = dimmed(cfg.textType === 'Text Split' && r.delta !== 0
      ? (r.delta > 0 ? cfg.colorDeltaPos : cfg.colorDeltaNeg)
      : cfg.colorVolume, quiet);
    ctx.fillRect(x, ry, w, rh);
    ctx.globalAlpha = quiet;

    if (cfg.showVa && inVa(rMid)) {
      ctx.strokeStyle = withAlpha(cfg.vaLineColor, 0.6);
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, ry + 0.5, Math.max(1, w - 1), Math.max(1, rh - 1));
    }

    if (isPoc) {
      if (cfg.pocFill) {
        ctx.fillStyle = withAlpha(cfg.pocBorderColor, 0.35);
        ctx.fillRect(x, ry, w, rh);
      }
      if (cfg.pocBorder) {
        ctx.strokeStyle = cfg.pocBorderColor;
        ctx.lineWidth = cfg.pocBorderWidth;
        ctx.strokeRect(x + 0.5, ry + 0.5, Math.max(1, w - 1), Math.max(1, rh - 1));
      }
    }
    ctx.globalAlpha = 1;

    if (textOn) {
      ctx.font = `500 ${crispFont(textPx)}px ${font}`;
      ctx.fillStyle = !cfg.filterTextColor ? PALETTE.inkDim
        : cfg.textType === 'Text Split'
          ? (r.delta >= 0 ? cfg.textColorDeltaPos : cfg.textColorDeltaNeg)
          : cfg.textColorVolume;
      if (cfg.overrideTextColor) ctx.fillStyle = cfg.textColorVolume;
      ctx.textAlign = 'right';
      ctx.fillText(labelOf(r), cSnap(textX), cSnap(yTop + h - Math.max(0, (h - 8) / 2)));
      ctx.textAlign = 'left';
    }
  }

  if (cfg.vaLine && Number.isFinite(profile.vah)) {
    for (const p of [profile.vah + rowTick, profile.val]) {
      ctx.strokeStyle = cfg.vaLineColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      const vl = crispStroke(yOf(p), cdpr, 1);
      ctx.lineWidth = vl.width;
      ctx.moveTo(gutterX, vl.pos);
      ctx.lineTo(gutterX + gutterW, vl.pos);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (cfg.showOhlcCandle && profile.ohlc) {
    /* THE PERIOD CANDLE STANDS AT THE END THE BARS GROW TOWARD - the tip end, next to the
       numbers, where the mountain cap leaves a clear lane. It used to sit wherever flipSide
       parked it, then was pinned to gutterX + gutterW for both columns: correct while the CPR
       parked edgePad short of the wall, silently wrong once 21k.22 sat the column flush - the
       candle ended up six pixels from the frame, a column width away from the chart, lying on
       the bars' bases (the owner's old "inside of it, not on the edge"). The tip end is the
       honest spot for both columns: clear of every row by the cap's headroom. */
    const cx = cfg.flipSide ? gutterX + labelW + 6 : gutterX + gutterW - 6;
    const o = profile.ohlc;
    ctx.strokeStyle = PALETTE.inkDim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const wk = crispStroke(cx, cdpr, 1);
    ctx.lineWidth = wk.width;
    ctx.moveTo(wk.pos, cSnap(yOf(o.high)));
    ctx.lineTo(wk.pos, cSnap(yOf(o.low)));
    ctx.stroke();
    ctx.fillStyle = withAlpha(o.close >= o.open ? PALETTE.candleUp : PALETTE.candleDown, 0.7);
    const cbx = cSnap(cx - 2);
    const cby = cSnap(Math.min(yOf(o.open), yOf(o.close)));
    ctx.fillRect(cbx, cby, Math.max(cOne, cSnap(cx + 3) - cbx),
      Math.max(cOne, cSnap(Math.max(yOf(o.open), yOf(o.close))) - cby));
  }
}

/** Period profile plus the period's own OHLC, which the display panel can draw beside it. */
export function cprProfile(bars, cfg, session) {
  const set = barsForPeriod(bars, cfg.period, session);
  if (!set.length) return null;
  const p = volumeProfile(set, { valueAreaPct: cfg.vaPerc / 100 });
  if (cfg.rawPoc) {
    let best = p.rows[0];
    for (const r of p.rows) if (r.total > best.total) best = r;
    p.poc = best.price;
  }
  p.ohlc = {
    open: set[0].open,
    close: set[set.length - 1].close,
    high: maxOf(set, (b) => b.high),
    low: minOf(set, (b) => b.low),
  };
  p.barCount = set.length;
  return p;
}

/* -------------------------------------------------------------- settings map */

export function buildCprConfig(cfg, font) {
  return {
    font,
    show: cfg('cprSettings.show'),
    period: cfg('cprSettings.period'),
    textType: cfg('cprSettings.textType'),
    overrideTextColor: cfg('cprSettings.overrideTextColor'),
    clusterFilter: cfg('cprSettings.clusterFilter'),
    filterBy: cfg('cprSettings.filterBy'),
    filterThreshold: cfg('cprSettings.filterThreshold'),
    colorVolume: cfg('cprSettings.colorVolume'),
    colorDeltaPos: cfg('cprSettings.colorDeltaPos'),
    colorDeltaNeg: cfg('cprSettings.colorDeltaNeg'),
    filterTextColor: cfg('cprSettings.filterTextColor'),
    textColorVolume: cfg('cprSettings.textColorVolume'),
    textColorDeltaPos: cfg('cprSettings.textColorDeltaPos'),
    textColorDeltaNeg: cfg('cprSettings.textColorDeltaNeg'),
    domShortNumbers: cfg('cprSettings.domShortNumbers'),
    domBarType: cfg('cprSettings.domBarType'),
    domAccumulate: cfg('cprSettings.domAccumulate'),
    domBid: cfg('cprSettings.domBid'),
    domBidColor: cfg('cprSettings.domBidColor'),
    domBidGradient: cfg('cprSettings.domBidGradient'),
    domAsk: cfg('cprSettings.domAsk'),
    domAskColor: cfg('cprSettings.domAskColor'),
    domAskGradient: cfg('cprSettings.domAskGradient'),
    domRotateGradient: cfg('cprSettings.domRotateGradient'),
    domTipGradient: cfg('cprSettings.domTipGradient'),
    domRangeTicks: cfg('cprSettings.domRangeTicks'),
    /* Never forwarded until now, so `cfg.domOwnScale` was undefined at the one place that reads
       it - and `undefined !== false` meant the column has been on its own scale since the option
       existed, whatever the setting said. Changing the default and migrating installs both did
       nothing without this line. */
    domOwnScale: cfg('cprSettings.domOwnScale'),
    tickSync: cfg('cprSettings.tickSync'),
    tickMultiplier: cfg('cprSettings.tickMultiplier'),
    removeClusterMargin: cfg('cprSettings.removeClusterMargin'),

    pocFill: cfg('cprVaPoc.pocFill'),
    pocBorder: cfg('cprVaPoc.pocBorder'),
    pocBorderColor: cfg('cprVaPoc.pocBorderColor'),
    pocBorderWidth: cfg('cprVaPoc.pocBorderWidth'),
    rawPoc: cfg('cprVaPoc.rawPoc'),
    pocTextCustomColor: cfg('cprVaPoc.pocTextCustomColor'),
    pocTextColor: cfg('cprVaPoc.pocTextColor'),
    showVa: cfg('cprVaPoc.showVa'),
    vaLine: cfg('cprVaPoc.vaLine'),
    vaLineColor: cfg('cprVaPoc.vaLineColor'),
    outsideVaOpacity: cfg('cprVaPoc.outsideVaOpacity'),
    vaPerc: cfg('cprVaPoc.vaPerc'),

    showOhlcCandle: cfg('cprDisplay.showOhlcCandle'),
    showEdgeLine: cfg('cprDisplay.showEdgeLine'),
    background: cfg('cprDisplay.background'),
    backgroundColor: cfg('cprDisplay.backgroundColor'),
    themeOverride: cfg('cprDisplay.themeOverride'),
    flipSide: cfg('cprDisplay.flipSide'),
    width: cfg('cprDisplay.width'),

    /* Data-source panel. Filters and reconstruction change how the tape is BINNED, so they can
       only apply where the CPR is rebuilt from trades; on precomputed cells they are inert and the
       panel says so. */
    useChartDataSource: cfg('cprSrc.useChartDataSource'),
    filterSmall: cfg('cprSrc.filterSmall'),
    filterLarge: cfg('cprSrc.filterLarge'),
    syntheticVolume: cfg('cprSrc.syntheticVolume'),
    reconstructMarketOrders: cfg('cprSrc.reconstructMarketOrders'),
    useChartAggrPairs: cfg('cprSrc.useChartAggrPairs'),
    useChartSession: cfg('cprSrc.useChartSession'),
    onlySession: cfg('cprSrc.onlySession'),
  };
}

/* ------------------------------------------------------------------- DOM */

/**
 * Live DOM: the resting order book as a profile, instead of traded volume.
 *
 * It answers a different question to everything else on the chart. Traded volume is what DID
 * happen; the book is what someone is CURRENTLY willing to do, and unlike a print it can be
 * cancelled a millisecond later. Drawing them in the same column with the same grammar is the
 * point - you watch size stack up ahead of price and then either hold or vanish.
 *
 * Levels are binned to the CPR's own tick, so a $0.10-tick book on a $10-tick chart reads as a
 * ladder rather than a hairline comb.
 *
 * The wire shape is pairs - `b: [[price, size], ...]` - because this ships several hundred levels
 * five times a second to every viewer and object keys are most of the bytes.
 *
 * @param {{b:[number,number][], a:[number,number][], ts:number}} book
 */
/* THE COLUMN'S OWN MEMORY.
 *
 * A live book is redrawn several times a second, and everything a DOM derives per frame from the
 * CURRENT snapshot becomes motion: the outermost level appears and disappears constantly, so a
 * scale fitted to it rescaled on every tick and the whole ladder shifted under the eye. The
 * largest order does the same to bar widths - one whale quote blinks and every bar in the column
 * jumps. Neither is data changing; both are the drawing changing its mind about how to draw
 * unchanged data, which is exactly what "glitchy" describes and what separates this from a
 * professional ladder that sits still while its rows breathe.
 *
 * Keyed per symbol and per side of the flip, so switching instruments starts clean. */
const domMemory = new Map();

function domView(key, rawLo, rawHi, rowTick) {
  const span = Math.max(rowTick, rawHi - rawLo);
  /* Quantised to a coarse grid, so a level appearing at the edge cannot nudge the axis by a
     fraction of a tick and move every row with it. */
  const step = Math.max(rowTick, span / 24);
  let lo = Math.floor(rawLo / step) * step;
  let hi = Math.ceil(rawHi / step) * step;
  const prev = domMemory.get(key)?.view;
  /* HYSTERESIS: keep the window we already have while it still contains the book with room to
     spare. It only changes when the book genuinely leaves it, or when it has become so much
     larger than the book that the ladder is wasting half the column. */
  if (prev && prev.lo <= rawLo && prev.hi >= rawHi
      && (hi - lo) > (prev.hi - prev.lo) * 0.7) {
    lo = prev.lo;
    hi = prev.hi;
  }
  return { lo, hi };
}

export function drawDom(ctx, book, geom, cfg) {
  if (!cfg.show || !book) return;
  const bidRows = book.b ?? [];
  const askRows = book.a ?? [];
  if (!bidRows.length && !askRows.length) return;
  const { gutterX, gutterW } = geom;

  /* Two ways to place a row vertically, and the default matters more than it looks.
   *
   * CHART SCALE puts every level at the price the chart puts it, which is correct and, on a view
   * spanning four thousand dollars, squeezes the entire book into eight pixels - a coloured smear
   * that never appears to move. That is the state the owner described as "stationary, looks like
   * a volume profile".
   *
   * OWN SCALE gives the column its own zoom: the loaded depth spreads over the full height, so
   * the ladder fills the column and every requote is visible. It stops being aligned with the
   * price axis, which is the honest trade and is what a DOM panel is for - so it labels its top
   * and bottom price, because a column off the chart's axis has to admit it. */
  /* THE SAME UNIT RULE the traded column got: the tick COUNT times the venue's price per tick.
     The count alone read 80 as eighty DOLLARS - eight hundred venue ticks - and the ladder drew
     every $0.10 level eighty dollars tall. */
  const dvTick = Number(cfg.domVenueTick) > 0 ? Number(cfg.domVenueTick) : 1;
  const rowTick = Math.max(dvTick, geom.tick * dvTick * Math.max(1, cfg.tickSync ? 1 : cfg.tickMultiplier));
  const memKey = `${book.symbol || '?'}|${cfg.domBarType}|${rowTick}`;
  const ownScale = cfg.domOwnScale !== false;
  let yOf = geom.yOf;
  let scaleSpan = null;
  if (ownScale) {
    /* NOT min and max. A book's outermost quote is its least committed one - it appears,
       disappears and moves constantly - so fitting the column to it handed the axis to the least
       meaningful level on screen: one far order arrives and every row in the ladder jumps to make
       room for it. The window is taken from the bulk of the depth instead, trimming a slice off
       each tail, and anything beyond simply is not drawn. Same reasoning the liquidation map uses
       for its own price range, and the reason a real ladder sits still while its rows breathe. */
    const prices = [];
    for (const [p] of bidRows) prices.push(p);
    for (const [p] of askRows) prices.push(p);
    prices.sort((x, y) => x - y);
    const cut = Math.floor(prices.length * 0.04);
    let lo = prices[cut] ?? prices[0];
    let hi = prices[prices.length - 1 - cut] ?? prices[prices.length - 1];
    if (hi > lo) {
      const top = geom.clipTop + 14;
      const bottom = geom.clipBottom - 12;
      const pad = (hi - lo) * 0.04;
      const view = domView(memKey, lo - pad, hi + pad, rowTick);
      scaleSpan = { lo: view.lo, hi: view.hi };
      const denom = view.hi - view.lo || 1;
      yOf = (price) => bottom - ((price - view.lo) / denom) * (bottom - top);
    }
  }
  const font = cfg.font || PALETTE.mono;

  if (cfg.background && !cfg.themeOverride) {
    ctx.fillStyle = cfg.backgroundColor;
    ctx.fillRect(gutterX, geom.clipTop, gutterW, geom.clipBottom - geom.clipTop);
  }

  const mid = bidRows.length && askRows.length
    ? (bidRows[0][0] + askRows[0][0]) / 2
    : (bidRows[0]?.[0] ?? askRows[0]?.[0] ?? 0);

  /* Bin to the CPR tick and clip to the requested range, both sides measured from the spread. */
  const bin = (levels, sign) => {
    const rows = new Map();
    for (const [p, size] of levels) {
      if (cfg.domRangeTicks && Math.abs(p - mid) > cfg.domRangeTicks * rowTick) continue;
      const price = Math.floor(p / rowTick) * rowTick;
      rows.set(price, (rows.get(price) ?? 0) + size);
    }
    return [...rows.entries()].map(([price, size]) => ({ price, size, sign }));
  };

  const bids = bin(bidRows, 1);
  const asks = bin(askRows, -1);
  const all = [...bids, ...asks];
  if (!all.length) return;

  /* Accumulate turns each row into the depth up to that price - the cumulative curve a taker
     actually eats through, rather than the size sitting at one level. */
  if (cfg.domAccumulate) {
    let run = 0;
    for (const r of bids.sort((a, b) => b.price - a.price)) { run += r.size; r.size = run; }
    run = 0;
    for (const r of asks.sort((a, b) => a.price - b.price)) { run += r.size; r.size = run; }
  }

  /* ONE BAR PER PIXEL ROW, CARRYING EVERYTHING IN IT.
   *
   * Rows are binned to the CPR tick, which is a PRICE step - and on the chart's own scale a pixel
   * row can hold many of them. Drawn one at a time they land on the same rounded y and overwrite
   * each other, so the surviving bar is whichever happened to draw last: the ladder shows one
   * arbitrary level's size and reports a fraction of the depth actually sitting there. Zoomed out
   * far enough that the whole book is a band, that is most of the column.
   *
   * So levels that share a pixel row are folded into one bar before anything is measured. SUM is
   * right for resting size - the depth in that row is the sum of what rests in it - and MAX is
   * right when accumulating, because those values are already running totals and adding them
   * would count the same orders once per level. Bids and asks never fold together.
   *
   * Measuring AFTER the fold matters as much as drawing after it: the quantile below sets bar
   * width from the sizes it is given, and mixing per-level sizes with per-row sums would scale
   * the column against a reference that no longer describes it. */
  const folded = new Map();
  for (const r of all) {
    const py = Math.round(yOf(r.price + rowTick));
    const key = `${r.sign}|${py}`;
    const prev = folded.get(key);
    if (!prev) folded.set(key, r);
    else if (cfg.domAccumulate) prev.size = Math.max(prev.size, r.size);
    else prev.size += r.size;
  }
  const drawRows = [...folded.values()];

  /* Widths come from the absolute size curve at the top of this file - nothing is measured
     against the rows on screen anymore, so the peak-decay that steadied a screen-relative
     reference has nothing to steady and is retired with it. The view memory above still holds
     the price axis steady, which is the half of the memory that was about position, not width. */
  domMemory.set(memKey, { view: scaleSpan ? { lo: scaleSpan.lo, hi: scaleSpan.hi } : undefined });
  const half = cfg.domBarType === 'DOM Split bid/ask' ? gutterW / 2 : gutterW;

  for (const r of drawRows) {
    const yTop = yOf(r.price + rowTick);
    const h = Math.max(1, yOf(r.price) - yTop);
    /* Skip what is fully outside, CLAMP what straddles the edge. Skipping alone let a row
       beginning a pixel above the bottom draw its full height past it - order book over the time
       axis, repainted on every book update, which is the flicker that reads as a broken column. */
    if (yTop + h < geom.clipTop || yTop > geom.clipBottom) continue;
    const yClipped = Math.max(geom.clipTop, yTop);
    const hClipped = Math.min(geom.clipBottom, yTop + h) - yClipped;
    if (hClipped <= 0) continue;

    const isBid = r.sign > 0;
    if (isBid ? !cfg.domBid : !cfg.domAsk) continue;

    /* Whole pixels. A hairline ladder is the one place a fractional width shows: at 1-2px a
       half-pixel spreads the row over two columns at partial alpha, so a hundred rows of book
       read as a grey wash rather than as a hundred rows. */
    const w = Math.max(1, Math.min(half - 2, Math.round(domBarFrac(r.size) * (half - 2))));
    let x;
    if (cfg.domBarType === 'DOM Split bid/ask') {
      /* Mirrored at the spine - the owner's "one pointing left, one pointing right". Both
         halves used to grow rightward from their own edge, which read as two ladders glued
         together rather than one book folded at the spread. */
      const spine = gutterX + gutterW / 2;
      x = isBid ? spine - w : spine;
    } else if (cfg.flipSide) x = gutterX + gutterW - w;
    else x = gutterX;

    const from = isBid ? cfg.domBidColor : cfg.domAskColor;
    const to = isBid ? cfg.domBidGradient : cfg.domAskGradient;
    // Check the RESULT, not just the method: a context can expose createLinearGradient and hand
    // back something without addColorStop, and a gradient is not worth crashing a live book over.
    let paint = from;
    const g = ctx.createLinearGradient
      ? (cfg.domRotateGradient
        ? ctx.createLinearGradient(x, yTop, x, yTop + h)
        : ctx.createLinearGradient(x, yTop, x + w, yTop))
      : null;
    if (g && typeof g.addColorStop === 'function') {
      g.addColorStop(0, withAlpha(from, 0.95));
      g.addColorStop(1, withAlpha(to, cfg.domTipGradient ? 0.15 : 0.55));
      paint = g;
    }
    /* Hairlines, not blocks. Measured off the reference's own DOM column: one 1px row per book
       level with a 1px gap, flat fill, right-anchored. Rendering them as tall filled blocks with
       a gradient is what turns a book into a bar chart - the whole point of a DOM is that you can
       see a hundred levels at once and watch one of them thicken. */
    /* Clipped, like everything else that lives in a pane. A hairline that begins a pixel above
       the bottom edge would otherwise draw its full height past it, repainted on every book
       update - which is the flicker along the bottom that reads as the column being broken. */
    const rowTopPx = Math.round(yClipped);
    const rowH = Math.max(1, cfg.removeClusterMargin
      ? Math.round(yClipped + hClipped) - rowTopPx
      : Math.round(yClipped + hClipped) - rowTopPx - 1);
    ctx.fillStyle = h <= 3 ? from : paint;
    ctx.fillRect(Math.round(x), rowTopPx, w, rowH);

    if (cfg.textType !== 'None' && h >= 8) {
      ctx.font = `500 ${crispFont(Math.max(7, Math.min(PHONE ? 12 : 10, h - 2)))}px ${font}`;
      ctx.fillStyle = cfg.overrideTextColor ? cfg.textColorVolume
        : isBid ? cfg.textColorDeltaPos : cfg.textColorDeltaNeg;
      /* BIDS READ FROM THE LEFT EDGE, ASKS FROM THE RIGHT.
       *
       * Both sides used to print at their own bar's left edge, which is the same place for both
       * of them at the touch - so at the spread, where the two sides are a row apart and the rows
       * are only a few pixels tall, the sell number was drawn straight over the buy number. Red
       * on top of green, unreadable, at exactly the price anyone is looking at.
       *
       * Anchoring each side to its own edge of the column means the two can never occupy the same
       * pixels however close their rows get, and it is the ladder's own convention besides: bid
       * size down one side, ask size down the other. */
      const tx = isBid ? gutterX + 3 : gutterX + gutterW - 3;
      ctx.textAlign = isBid ? 'left' : 'right';
      ctx.fillText(cfg.domShortNumbers ? short(r.size) : full(r.size, 0), tx, yTop + h - Math.max(0, (h - 8) / 2));
      ctx.textAlign = 'left';
    }
  }

  /* The column is no longer on the chart's price axis, so it prints the range it IS on. A scale
     that differs from the axis beside it and does not say so is a trap. */
  if (scaleSpan) {
    ctx.font = `${crispFont(9)}px ${font}`;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.textAlign = 'left';
    ctx.fillText(full(scaleSpan.hi, 0), gutterX + 3, geom.clipTop + 10);
    ctx.fillText(full(scaleSpan.lo, 0), gutterX + 3, geom.clipBottom - 3);
  }

  if (cfg.showEdgeLine) {
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(gutterX) + 0.5, geom.clipTop);
    ctx.lineTo(Math.round(gutterX) + 0.5, geom.clipBottom);
    ctx.stroke();
  }

  /* The spread itself, which is the one line in a DOM that is never noise. */
  if (bidRows.length && askRows.length) {
    ctx.strokeStyle = withAlpha(PALETTE.ink, 0.5);
    ctx.setLineDash([2, 2]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gutterX, Math.round(yOf(mid)) + 0.5);
    ctx.lineTo(gutterX + gutterW, Math.round(yOf(mid)) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/* ------------------------------------------------------------------- CPL */

/**
 * CPL - the composite profile on the LEFT.
 *
 * Same engine as the CPR, opposite anchor, and a different question. The CPR is usually pointed at
 * what is happening now - the live book, or the session in progress. The CPL is where you park a
 * FINISHED period to trade against: yesterday's profile, last week's, the one from the day the
 * range broke. Hence `periodsBack`: 1 is the period before this one, not this one.
 *
 * It draws in the left gutter with the same grammar as the CPR so the two read as a pair.
 */
export function cplBars(bars, period, periodsBack, session) {
  if (!bars.length) return [];
  if (period === 'Visible range') return bars;
  const keyOf = (ts) => sessionKeyOf(ts, period, session);
  const keys = [...new Set(bars.map((b) => keyOf(b.timeStart)))].sort((a, b) => a - b);
  const want = keys[Math.max(0, keys.length - 1 - Math.max(0, periodsBack))];
  if (want === undefined) return [];
  return bars.filter((b) => keyOf(b.timeStart) === want);
}

/** Build the CPL profile. Returns null when the requested period is not in the loaded window. */
export function cplProfile(bars, cfg, session) {
  const set = cplBars(bars, cfg.period, cfg.periodsBack, session);
  if (!set.length) return null;
  const p = volumeProfile(set, { valueAreaPct: cfg.vaPerc / 100 });
  if (cfg.rawPoc) {
    let best = p.rows[0];
    for (const r of p.rows) if (r.total > best.total) best = r;
    p.poc = best.price;
  }
  p.ohlc = {
    open: set[0].open,
    close: set[set.length - 1].close,
    high: maxOf(set, (b) => b.high),
    low: minOf(set, (b) => b.low),
  };
  p.barCount = set.length;
  p.periodStart = set[0].timeStart;
  return p;
}

export function buildCplConfig(cfg, font) {
  return {
    font,
    show: cfg('cpl.show'),
    period: cfg('cpl.period'),
    periodsBack: cfg('cpl.periodsBack'),
    width: cfg('cpl.width'),
    textType: cfg('cpl.textType'),
    domShortNumbers: cfg('cpl.shortNumbers'),
    colorVolume: cfg('cpl.color'),
    colorDeltaPos: cfg('cpl.colorDeltaPos'),
    colorDeltaNeg: cfg('cpl.colorDeltaNeg'),
    filterTextColor: true,
    textColorVolume: cfg('cpl.textColor'),
    textColorDeltaPos: cfg('cpl.colorDeltaPos'),
    textColorDeltaNeg: cfg('cpl.colorDeltaNeg'),
    pocFill: cfg('cpl.pocFill'),
    pocBorder: cfg('cpl.pocBorder'),
    pocBorderColor: cfg('cpl.pocColor'),
    pocBorderWidth: 1,
    rawPoc: cfg('cpl.rawPoc'),
    showVa: cfg('cpl.showVa'),
    vaLine: cfg('cpl.vaLine'),
    vaLineColor: cfg('cpl.vaLineColor'),
    outsideVaOpacity: cfg('cpl.outsideVaOpacity'),
    vaPerc: cfg('cpl.vaPerc'),
    showOhlcCandle: cfg('cpl.showOhlcCandle'),
    showEdgeLine: cfg('cpl.showEdgeLine'),
    background: false,
    themeOverride: true,
    /* the left profile grows to the RIGHT from the left edge, which is the mirror of the CPR */
    flipSide: false,
    tickSync: true,
    tickMultiplier: 1,
    removeClusterMargin: cfg('cpl.removeClusterMargin'),
    clusterFilter: false,
    filterBy: 'Volume',
    filterThreshold: 0,
    overrideTextColor: false,
  };
}
