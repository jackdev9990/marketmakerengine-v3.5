/* TPO renderer.
 *
 * One draw call per session, honouring the twelve TPO panels: blocks and letters with five colour
 * modes and volume fading, session split colours, value area, time and volume POC rays, single
 * prints, buy and sell tails, poor highs and lows, initial balance, an inline volume profile, and
 * two independent statistics strips.
 *
 * The rule the whole file obeys: a setting that is on must change pixels. If a control here is
 * checked and nothing moves on the chart, that is a bug, not a preference.
 *
 * Drawing order is deliberate - blocks, then areas, then lines, then text - because market profile
 * is read as a shape first and a set of levels second.
 */

import { PALETTE, short, full, rampColor, crispStroke } from './draw.js';

/** #rrggbb + alpha -> rgba(), so one colour control can serve a line and a wash. */
export function withAlpha(hex, alpha) {
  const h = (hex || '#000000').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** Blend two colours in the requested space. hsl travels round the wheel, rgb goes straight. */
function mix(a, b, t, space) {
  const parse = (hex) => {
    const h = (hex || '#000000').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  if (space === 'rgb' || space === 'lab') {
    // lab is approximated in gamma-corrected space: closer to perceptual than raw rgb, no tables
    const p = space === 'lab' ? 2.2 : 1;
    const ch = (x, y) => Math.round((((x / 255) ** p) * (1 - t) + ((y / 255) ** p) * t) ** (1 / p) * 255);
    return `rgb(${ch(r1, r2)}, ${ch(g1, g2)}, ${ch(b1, b2)})`;
  }
  const toH = (r, g, bb) => {
    const mx = Math.max(r, g, bb) / 255;
    const mn = Math.min(r, g, bb) / 255;
    const l = (mx + mn) / 2;
    const d = mx - mn;
    if (!d) return [0, 0, l];
    const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    const rr = r / 255; const gg = g / 255; const bl = bb / 255;
    let h = 0;
    if (mx === rr) h = ((gg - bl) / d) % 6;
    else if (mx === gg) h = (bl - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    return [h * 60, s, l];
  };
  const [h1, s1, l1] = toH(r1, g1, b1);
  const [h2, s2, l2] = toH(r2, g2, b2);
  let dh = h2 - h1;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  /* Legacy comma syntax on purpose. The space-separated `hsl(H deg S% L%)` form is valid CSS and
     browsers take it, but stricter canvas colour parsers reject it - and a rejected fillStyle does
     not error, it silently keeps the previous colour, which is how a heat map turns into a grey
     block and nothing tells you. */
  const hue = ((h1 + dh * t) % 360 + 360) % 360;
  return `hsl(${hue.toFixed(1)}, ${((s1 + (s2 - s1) * t) * 100).toFixed(1)}%, ${((l1 + (l2 - l1) * t) * 100).toFixed(1)}%)`;
}

/** Four-stop heat ramp across 0..1. */
function heatColor(t, cfg) {
  const stops = cfg.heat34 ? [cfg.heat1, cfg.heat2, cfg.heat3, cfg.heat4] : [cfg.heat1, cfg.heat2];
  const seg = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1)));
  const local = t * (stops.length - 1) - seg;
  return mix(stops[seg], stops[seg + 1], local, cfg.heatInterpolation);
}

/**
 * Which period a letter stands for, inverting letterFor: A-Z then a-z.
 *
 * Time fading needs to know WHEN a block happened, and the letter is the only record of that on
 * the row - the rows carry letters, not indices.
 */
function periodOfLetter(ch) {
  const c = String(ch || '').charCodeAt(0);
  if (c >= 65 && c <= 90) return c - 65;
  if (c >= 97 && c <= 122) return 26 + (c - 97);
  return 0;
}

/** Fading turns a weight into an alpha, by the chosen algorithm. */
function fadeAlpha(weight, cfg) {
  if (!cfg.clusterFading) return 1;
  const t = Math.max(0, Math.min(1, weight));
  const shaped = cfg.fadingAlgo === 'Exponential' ? t * t
    : cfg.fadingAlgo === 'Logarithmic' ? Math.log1p(t * (Math.E - 1))
      : t;
  return cfg.fadingMax + (1 - cfg.fadingMax) * shaped;
}

/** Labels the reference draws at the right edge of a range, e.g. "PH 64,120 - 64,180". */
/* Labels dodge: a session's structure bands (poor highs, single prints, tails) cluster around the
   same few prices, and printing every caption at its own y stacked five of them into an unreadable
   smear at the bottom of the pane. A label keeps quiet when another already owns that line - the
   band itself still draws, so nothing is hidden, only the caption pile-up. */
let labelYs = [];
export function resetLabelDodge() { labelYs = []; }
function rangeLabel(ctx, x, y, textStr, color, size, font) {
  if (labelYs.some((ly) => Math.abs(ly - y) < size + 2)) return;
  labelYs.push(y);
  ctx.font = `${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.fillText(textStr, x, y);
}

/**
 * Where a level stops being naked, in pixels.
 *
 * "Naked, Extend to Price" is one rule and it applies to lines, rays and washes alike, so it is
 * one function. The model answers where price came back; this turns that into an x, and floors it
 * at the profile's own left edge so a level revisited inside its own session still draws.
 */
function nakedX(s, price, geom, x0) {
  const i = s.touchAfter ? s.touchAfter(price) : -1;
  return i < 0 ? geom.barsW : Math.max(x0, geom.barX(i));
}

/** Dashed or solid horizontal line, clipped to the plot. */
function hline(ctx, x0, x1, y, color, width, dash) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x0, Math.round(y) + 0.5);
  ctx.lineTo(x1, Math.round(y) + 0.5);
  ctx.stroke();
  if (dash) ctx.setLineDash([]);
}

/** One statistics strip - MP statistics and MP statistics 2 share this. */
function statValue(type, s, cfg) {
  const n = (x) => (cfg.shortNumbers ? short(x) : full(x, 0));
  switch (type) {
    case 'Total Volume': return n(s.stats.volume);
    case 'Total Delta': return (s.stats.delta >= 0 ? '+' : '') + n(s.stats.delta);
    case 'Rotation Factor': return (s.stats.rotation >= 0 ? '+' : '') + s.stats.rotation;
    case 'Avg. Candle Range': return full(s.stats.acr, s.stats.acr >= 100 ? 0 : 2);
    case 'TPO tPOC': return full(s.poc, s.poc >= 1000 ? 0 : 2);
    case 'TPO vPOC': return full(s.vpoc, s.vpoc >= 1000 ? 0 : 2);
    case 'TPOs Above/Below tPOC': return `${s.stats.tposAbove}/${s.stats.tposBelow}`;
    case 'VA High': return full(s.vah, s.vah >= 1000 ? 0 : 2);
    case 'VA Low': return full(s.val, s.val >= 1000 ? 0 : 2);
    case 'VA Range': return full(s.stats.vaRange, s.stats.vaRange >= 100 ? 0 : 2);
    case 'IB Range': return full(s.stats.ibRange, s.stats.ibRange >= 100 ? 0 : 2);
    case 'Session Range': return full(s.stats.range, s.stats.range >= 100 ? 0 : 2);
    case 'Session Time': return `${Math.round(s.stats.minutes)}m`;
    case 'Trades': return n(s.stats.trades);
    default: return null;
  }
}

/**
 * One statistics strip.
 *
 * @param {number} x      anchor; the left edge, or the centre when `align` is 'center'
 * @param {number} y      anchor; the FIRST baseline, or the last one when `up` is true
 * @param {object} opts   { align: 'left'|'center', up: grow upward from y }
 */
function drawStats(ctx, s, x, y, cfg, font, opts = {}) {
  if (!cfg.show) return 0;
  const blocks = [
    [cfg.b1Prefix, cfg.b1Type, cfg.b1Override && cfg.b1Color],
    [cfg.b2Prefix, cfg.b2Type, cfg.b2Override && cfg.b2Color],
    [cfg.b3Prefix, cfg.b3Type, cfg.b3Override && cfg.b3Color],
    [cfg.b4Prefix, cfg.b4Type, cfg.b4Override && cfg.b4Color],
  ];
  const lines = [];
  for (const [prefix, type, override] of blocks) {
    const val = statValue(type, s, cfg);
    if (val == null) continue;
    lines.push([`${prefix || ''}${prefix ? ' ' : ''}${val}`, override]);
  }
  if (!lines.length) return 0;
  ctx.font = `${cfg.fontSize}px ${font}`;
  /* IT PRINTS WHEN THERE IS ROOM FOR IT, and not otherwise.
   *
   * A three-line caption per profile reads beautifully on the three sessions the reference shows
   * and turns into a wall at twenty-five: the captions are wider than the profiles they name, so
   * they overlap each other and every profile behind them. The rule is the one the open-interest
   * readings use - a label earns its place by fitting the thing it describes - and it is applied
   * to the block as a whole, because half a caption is not a shorter caption. */
  if (Number.isFinite(opts.maxWidth)) {
    for (const [text] of lines) {
      if (ctx.measureText(text).width > opts.maxWidth) return 0;
    }
  }
  ctx.textAlign = opts.align === 'center' ? 'center' : 'left';
  ctx.globalAlpha = cfg.opacity / 100;
  const step = cfg.fontSize + 2;
  /* Growing UP means the block ends where it was asked to end, which is what an above-the-profile
     caption needs: its bottom line must sit just clear of the session high however many lines the
     four blocks happen to produce.
     `minY` is then a floor on the FIRST baseline, not on the anchor - clamping the anchor is what
     printed the caption's top line straight through the legend, because the block grows upward
     from the anchor and the clamp had no idea how tall it was. */
  let cursor = opts.up ? y - step * (lines.length - 1) : y;
  if (Number.isFinite(opts.minY) && cursor < opts.minY) cursor = opts.minY;
  for (const [text, override] of lines) {
    ctx.fillStyle = override || PALETTE.inkDim;
    ctx.fillText(text, x, cursor);
    cursor += step;
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
  return step * lines.length;
}

/**
 * One session's profile.
 *
 * @param {object} s     analysed session from profile.js
 * @param {object} geom  { yOf, barX, barW, barsW, tick, clipTop, clipBottom }
 * @param {object} cfg   flattened TPO settings
 */
function drawSession(ctx, s, geom, cfg, font, sessionColor, nextX, colX, frameCellW) {
  const { yOf } = geom;
  const rowTick = s.rowTick;
  const x0 = colX + cfg.leftPadding;
  const room = Math.max(20, (nextX ?? geom.barsW) - x0 - 4);

  const rowH = Math.max(1, yOf(s.rows[0].price) - yOf(s.rows[0].price + rowTick));
  /* THE LETTER FILLS ITS ROW, which is the convention every market-profile tool documents: with
   * auto sizing "the font size is scaled to fit within the available spacing between the TPO
   * rows" (Sierra Chart's words for the same rule Exocharts' width/height ratios describe).
   *
   * Ours capped it at sixteen points. Below about a nineteen-pixel row that never bites; above it
   * the letter stops growing while its block keeps going, so a coarse row tick - a fifty-multiple
   * on an instrument already on a wide tick - drew small characters marooned in tall empty
   * rectangles. That is not a profile, it is a table, and it was the clearest single thing making
   * a zoomed-out TPO look unfinished.
   *
   * Bounded by BOTH dimensions rather than by a constant: a glyph may not be taller than its row
   * nor wider than its column, and the column budget is known here - the frame's cell if the
   * caller fixed one, otherwise the slot divided by the widest row. Sizing against the width up
   * front is also why letters now shrink to fit instead of disappearing when a slot gets tight. */
  const cellBudget = frameCellW > 0 ? frameCellW : Math.max(2, room / Math.max(1, s.maxCount));
  const widthCap = cellBudget / Math.max(0.35, cfg.letterWidthRatio * cfg.widthMultiplier);
  const fontSize = Math.max(3, Math.min(40, rowH / cfg.letterHeightRatio, widthCap));

  /* THE PROFILE FITS ITS SLOT, AND THE SHAPE IS WHAT SURVIVES.
   *
   * The cell was sized from the letter alone and every row was then CLIPPED to whatever fitted -
   * `cols = min(count, floor(room / cellW))`. On a chart holding twenty-five sessions a slot is
   * about forty-five pixels and the cell was ten, so four columns fitted and a session of
   * forty-eight half-hours drew four. Every row was clipped to the same four, which is why the
   * thing on screen was a RECTANGLE: the busiest price and the thinnest tail came out the same
   * length, and a market profile whose rows are all equal has had the one fact it exists to show
   * erased. It is also the whole of "the TPO is not nice" - the reference draws a silhouette.
   *
   * So the letter still SETS the cell, and the slot CAPS it: if the widest row would overflow,
   * every cell shrinks by the same factor until it fits. Widths stay comparable between sessions
   * (one cell size across the frame is what makes "Monday was busier" readable), no row is ever
   * truncated, and at the floor a cell is a sub-pixel sliver - which is exactly what the
   * reference's own profiles are at this zoom. */
  const wantW = Math.max(2, fontSize * cfg.letterWidthRatio * cfg.widthMultiplier);
  /* The caller may have decided one cell for the whole frame - see drawTpoSessions, which is what
     puts every profile on one scale and stops a wheel notch resizing half of them. Alone (the
     harnesses, and any future single-profile caller) a session fits its own slot. */
  const cellW = frameCellW > 0
    ? frameCellW
    : (s.maxCount * wantW > room ? Math.max(0.35, room / s.maxCount) : wantW);
  /* Letters need the CELL as well as the row: a glyph in a two-pixel column is a smear whatever
     the point size says, and that smear over every block is the "static" look.
     AND THE ROW HAS A FLOOR OF ITS OWN, which is the reference install's `minHeightForTPOText` -
     six, and the one TPO setting that is identical across all twenty-five of his chart tabs. The
     minimum FONT size is a different question and he runs it as low as one; a one-point letter
     is not a letter, and the row height is what actually decides whether a character can be a
     character. Four let a five-pixel row print ink nobody can read as a letter. */
  const showLetters = cfg.showLetters && fontSize >= cfg.minFontForLetters && rowH >= 6
    && cellW >= fontSize * 0.7;
  const maxCols = Math.max(1, Math.ceil(room / cellW));
  const profileW = Math.min(room, s.maxCount * cellW);

  const inVa = (p) => Number.isFinite(s.vah) && p <= s.vah && p >= s.val;
  const heatT = (r) => (cfg.continuousHeatMap ? r.count / s.maxCount : r.total / s.maxTotal);

  /* Which period each letter belongs to, so a colouring can ask a question about the PERIOD
     rather than about the price row. Built once per session; a lookup per block would be a map
     rebuild inside the row loop. */
  const dirOf = new Map();
  for (const p of s.periods || []) dirOf.set(p.letter, p.close >= p.open ? 1 : -1);

  /* The colour modes, in the reference's own words.
   *
   * ONE of them colours each BLOCK rather than each row: Candle Up/Down, whose question is
   * per-column - "did the period that put a letter here close up" - and which is therefore the
   * only reason a row cannot go down as a single rectangle.
   *
   * Delta Per Price used to be in this list and did not belong: it answers a question about the
   * PRICE, so every block on a row takes the same colour, and drawing each of them separately
   * bought nothing but a hairline seam between neighbours. */
  const perBlock = cfg.colorMode === 'TPO Candle Up/Down';

  const blockColor = (r, letter) => {
    switch (cfg.colorMode) {
      case 'None':
        return null;                       // no fill; letters, levels and structure still draw
      case 'TPO HeatMap':
        return heatColor(heatT(r), cfg);
      case 'TPO Candle Up/Down':
        return (dirOf.get(letter) ?? 1) > 0 ? PALETTE.candleUp : PALETTE.candleDown;
      case 'TPO Delta Per Price':
        /* The row's own delta, which is a property of the PRICE and not of the period - every
           block on a row therefore takes the same colour, and that is the point: it reads as a
           horizontal band of who was in control at that level. */
        return r.delta === 0 ? PALETTE.inkFaint : r.delta > 0 ? PALETTE.buy : PALETTE.sell;
      case 'Use Chart Cluster Mode':
        /* The footprint's own ramp, on the profile's rows. Not a copy of it - the same function
           the clusters call, handed the same cluster settings - so the two are shaded alike by
           construction and a change to the cluster colours moves both. */
        return rampColor(0.08 + 0.92 * Math.min(1, r.total / s.maxTotal),
          cfg.clusterSteps, cfg.clusterStop, cfg.cluster, r.delta);
      default:
        if (!cfg.useMonoColor) return inVa(r.price) ? PALETTE.inkDim : PALETTE.inkFaint;
        return inVa(r.price) ? cfg.monoColor : cfg.outsideVaColor;
    }
  };
  const letterColor = (r) => {
    if (cfg.letterColorMode === 'TPO Letters HeatMap') return heatColor(heatT(r), cfg);
    if (cfg.letterColorMode === 'TPO Letters Session Color') return sessionColor;
    if (cfg.letterColorMode === 'TPO Letters Mono Color') return cfg.letterVaColor;
    return inVa(r.price) ? cfg.letterVaColor : cfg.letterOutsideVaColor;
  };

  /* ---- value area wash, under the blocks ---- */
  if (cfg.showVa && cfg.showVaArea && Number.isFinite(s.vah)) {
    const yTop = yOf(s.vah + rowTick);
    const yBot = yOf(s.val);
    ctx.fillStyle = withAlpha(cfg.vaLineColor, 0.16);
    /* "Naked VA area", item 3 of the reference's POC & VA panel: the WASH runs until price comes
       back too, not only the two lines around it. It stops at whichever edge is reached first,
       because a value area is finished the moment price trades back inside it. */
    const right = cfg.vaNakedExtend
      ? Math.max(x0 + profileW, Math.min(nakedX(s, s.vah, geom, x0), nakedX(s, s.val, geom, x0)))
      : cfg.vaFillUntilNext ? (nextX ?? geom.barsW) : x0 + profileW;
    ctx.fillRect(x0, yTop, right - x0, Math.max(1, yBot - yTop));
  }

  /* ---- initial balance area ---- */
  if (cfg.ibShow && s.ib && cfg.ibArea) {
    const yTop = yOf(s.ib.high);
    const yBot = yOf(s.ib.low);
    ctx.fillStyle = withAlpha(cfg.ibColor, 0.12);
    const right = cfg.ibNakedExtend
      ? Math.max(x0 + profileW,
        Math.min(nakedX(s, s.ib.high, geom, x0), nakedX(s, s.ib.low, geom, x0)))
      : cfg.ibFillUntilNext ? (nextX ?? geom.barsW) : x0 + profileW;
    ctx.fillRect(x0, yTop, right - x0, Math.max(1, yBot - yTop));
  }

  /* ---- the profile itself ---- */
  ctx.textAlign = 'left';
  ctx.font = `${fontSize}px ${font}`;
  const gap = cfg.expandBlocks ? Math.max(0.5, cellW * 0.12) : 0;
  const letterGap = cfg.expandLetters ? Math.max(0.5, cellW * 0.1) : 0;
  /* Centre the glyph in its block rather than butting it against the left edge. Measured once,
     not per row: every letter is from the same monospaced face at the same size, so one
     measureText answers for all of them and the row loop stays a fill loop. */
  const glyphW = showLetters ? (ctx.measureText('M').width || fontSize * 0.6) : 0;
  const letterInset = Math.max(0.5, (cellW - glyphW) / 2);

  /* THE BLOCKS GO ON THE DEVICE GRID, on a still frame.
   *
   * A profile is a few hundred small rectangles and every one of them was laid out in fractional
   * CSS pixels, so each edge was resampled into a two-pixel gradient: at 125% or 150% display
   * scaling the whole distribution reads soft, and while zooming the softness crawls from row to
   * row - which is a real part of "it feels glitchy when I zoom in and out". Same helper and the
   * same still-frame flag the candles and the panes use, so a drag keeps its sub-pixel positions
   * and stays smooth, and the moment the hand stops the profile hardens.
   *
   * A row's bottom is the next row's top, and both snap to the same lattice value, so the rows
   * still tile exactly. Blocks are only snapped INDIVIDUALLY when a cell is at least one device
   * pixel wide: below that, rounding each one out to a whole pixel would draw a profile wider
   * than the count it represents. */
  const dpr = geom.crisp === false ? 0 : (geom.dpr > 0 ? Math.min(2, geom.dpr) : 0);
  const snap = (v) => (dpr ? Math.round(v * dpr) / dpr : v);
  const floorPx = dpr ? 1 / dpr : 0.75;
  const snapCells = dpr > 0 && cellW >= 1 / dpr;

  /* A device pixel of ground between blocks, so a row reads as its own count of squares rather
     than as one continuous bar - the lattice his profiles have and ours did not. Only when a cell
     can afford to lose one: below three device pixels the padding IS the block and the profile
     turns to dots. Computed here rather than with the other widths above because it needs `dpr`,
     which is not known until the lattice is set up. */
  /* A WHOLE CSS PIXEL, not a device one.
     
     One device pixel is 0.67 CSS px at 1.5x and 0.5 at 2x, which on his own screen is a seam you
     have to look for rather than the lattice his profile reads as. Side by side at the same zoom
     that was the difference between a distribution made of blocks and a continuous wall of
     letters: the gap has to survive being drawn, so it is sized in the unit the eye works in and
     then snapped to the device grid like everything else. */
  /* Time fading varies WITHIN a row - one alpha per block - so it cannot be set once per row the
     way the other two modes are. */
  /* The profile's row pitch in pixels, rounded to the device grid ONCE - see the note where it is
     used. Zero when the rows are too short for the difference to matter. */
  const pitchPx = s.rows.length > 1
    ? Math.abs(yOf(s.rows[0].price) - yOf(s.rows[1].price))
    : 0;
  const uniformBh = pitchPx >= 3 ? Math.max(dpr ? 1 / dpr : 1, snap(pitchPx - (pitchPx >= 7 ? 1 : 0))) : 0;
  const timeFade = cfg.clusterFading && cfg.fadingMode === 'Time';
  /* The divisor is the LAST PERIOD ACTUALLY ON THE ROWS, not `s.periods.length`. Those disagree -
     a session here reported eighteen periods while its rows carried letters out to 'v', the
     forty-eighth - so dividing by the count clamped almost every block to full alpha and the fade
     did nothing except at the very start of the session. Read it off the letters, which are the
     only record the rows keep of when a block happened. */
  let lastPeriod = 1;
  if (timeFade) {
    for (const row of s.rows) {
      for (const ch of row.letters) {
        const i = periodOfLetter(ch);
        if (i > lastPeriod) lastPeriod = i;
      }
    }
  }
  const padPx = Math.max(1, dpr ? 1 / dpr : 1);
  /* It comes OUT OF the block, it is not added between them. Adding it would widen every row by
     (cols - 1) pixels, and a TPO row's width IS its count - two profiles are read against each
     other by length, so padding that grows the row is padding that lies about the distribution.
     The pitch stays exactly what it was; each block gives up its last device pixel. */
  const blockShrink = !cfg.expandBlocks && cfg.blockPadding && cellW >= 3 * padPx ? padPx : 0;

  for (const r of s.rows) {
    const yTop = yOf(r.price + rowTick);
    const h = Math.max(1, yOf(r.price) - yTop);
    if (yTop + h < geom.clipTop || yTop > geom.clipBottom) continue;

    const cols = Math.min(r.count, maxCols);
    /* FADING MODE WAS A DEAD CONTROL, AND THE ONE BEHAVIOUR IT HAD WAS THE WRONG ONE.
     *
     * The setting offers Volume, TPO count and Time, defaults to Time, and every value did the
     * same thing: alpha from `r.total / s.maxTotal`. `total` on a TPO row is VOLUME - `count` is
     * the TPO count - so the shipped behaviour was the Volume mode wearing the Time label, and
     * volume swings hard from one price to the next. That is what put a zebra through every
     * profile: alternating light and dark bands that carry no meaning and read as a rendering
     * fault rather than as data.
     *
     * Time is what the reference runs and what a profile wants: the fade says WHEN, so the early
     * periods sit back and the recent ones come forward, and the shape stays one solid object.
     * It varies along the row rather than down the profile, so it is applied per block below. */
    const weight = cfg.fadingMode === 'TPO count' ? r.count / Math.max(1, s.maxCount)
      : r.total / Math.max(1, s.maxTotal);
    const alpha = (cfg.profileOpacity / 100) * (timeFade ? 1 : fadeAlpha(weight, cfg));
    /* THE ROW SEPARATION IS A LUXURY OF TALL ROWS.
     *
     * Every block was drawn a pixel short - `yTop + 0.5, h - 1` - which is right when a row is
     * ten pixels tall and reads as a ladder, and is destruction when it is three: a third of the
     * profile is then gaps, the silhouette breaks into dots, and the whole shape reads as
     * static rather than as a distribution. Below the height where a separation could be seen
     * as a separation, the rows meet. */
    const inset = h >= 7 ? 1 : 0;
    const blockY = yTop + inset / 2;
    const blockH = Math.max(0.75, h - inset);
    const by = snap(blockY);
    /* ONE HEIGHT FOR EVERY ROW IN THE PROFILE.
     *
     * Snapping each row's top AND bottom independently tiles perfectly, but it makes the heights
     * alternate by a device pixel whenever the price-to-pixel pitch is not a whole number - which
     * it almost never is. Empty rectangles would not show that; rectangles with a fixed-size
     * LETTER on them do, because a letter in a ten-pixel block covers more of it than the same
     * letter in an eleven-pixel block. The result was a zebra down every profile: alternating
     * light and dark rows carrying no information, which is exactly the kind of artefact that
     * makes a chart look generated.
     *
     * Every TPO row is the same number of ticks tall, so they should be the same number of pixels
     * tall. The height is taken once, from the profile's own pitch, and every row gets it. */
    const bh = uniformBh > 0 ? uniformBh : Math.max(floorPx, snap(blockY + blockH) - by);

    /* Blocks first, then the letters ON them.
     *
     * These used to be alternatives - letters OR blocks - and that is not what a market profile
     * is. The reference draws the block for every TPO and prints the period letter inside it;
     * "Show TPO Letters" adds the letter, it does not remove the profile. With the old either/or
     * the letters-on default produced a scatter of characters with no silhouette, which is the
     * one thing the chart exists to show. */
    if (cfg.colorMode !== 'None') {
      ctx.globalAlpha = alpha;
      if (perBlock || gap || blockShrink) {
        /* One rectangle per block. Necessary when the colour varies along the row, when the
           blocks are expanded apart, and when each one is padded; otherwise the whole row goes
           down as a single rectangle, which is both faster and free of the hairline seams a run
           of adjacent rects leaves. */
        for (let i = 0; i < cols; i++) {
          const bx0 = x0 + i * (cellW + gap);
          if (timeFade) {
            ctx.globalAlpha = (cfg.profileOpacity / 100)
              * fadeAlpha(periodOfLetter(r.letters[i]) / lastPeriod, cfg);
          }
          ctx.fillStyle = blockColor(r, r.letters[i]);
          if (snapCells) {
            const bx = snap(bx0);
            ctx.fillRect(bx, by, Math.max(floorPx, snap(bx0 + cellW - blockShrink) - bx), bh);
          } else {
            ctx.fillRect(bx0, by, Math.max(0.5, cellW - blockShrink), bh);
          }
        }
      } else {
        ctx.fillStyle = blockColor(r, r.letters[0]);
        const bx = snap(x0);
        ctx.fillRect(bx, by, Math.max(floorPx, snap(x0 + cols * cellW) - bx), bh);
      }
    }

    if (showLetters) {
      ctx.globalAlpha = cfg.letterOpacity / 100;
      ctx.fillStyle = letterColor(r);
      for (let i = 0; i < cols; i++) {
        ctx.fillText(r.letters[i], snap(x0 + i * (cellW + letterGap) + letterInset),
          snap(yTop + h - Math.max(0, (h - fontSize) / 2)));
      }
    }
    ctx.globalAlpha = 1;
  }
  return { x0, profileW, rowH, cellW, fontSize, inVa };
}

/** Levels, rays and their labels: VA, tPOC, vPOC, IB. */
function drawSessionLevels(ctx, s, geom, cfg, font, box, nextX) {
  const { yOf } = geom;
  const { x0, profileW } = box;
  const rowTick = s.rowTick;
  const right = x0 + profileW;
  /* "Naked, Extend to Price" means exactly that: forward until price trades back through the
     level, and no further. A level nothing came back to runs to the right edge, which is what
     makes it worth drawing. "Rays Naked, Extend to Axis" is the separate, louder option that
     ignores the return and runs to the axis regardless. */
  const nakedTo = (price) => (cfg.raysNakedToAxis ? geom.barsW : nakedX(s, price, geom, x0));

  /* ---- value area lines ---- */
  if (cfg.showVa && cfg.showVaLines && Number.isFinite(s.vah)) {
    const toH = cfg.vaNakedExtend ? nakedTo(s.vah) : right;
    const toL = cfg.vaNakedExtend ? nakedTo(s.val) : right;
    hline(ctx, x0, toH, yOf(s.vah + rowTick), cfg.vaLineColor, cfg.vaLineWidth, [4, 3]);
    hline(ctx, x0, toL, yOf(s.val), cfg.vaLineColor, cfg.vaLineWidth, [4, 3]);
    if (cfg.showVaRangeText) {
      rangeLabel(ctx, right + 4, yOf(s.vah + rowTick) + 3,
        `VA ${full(s.stats.vaRange, s.stats.vaRange >= 100 ? 0 : 2)}`, cfg.vaLineColor, cfg.fontRangeText, font);
    }
  }

  /* ---- time POC ---- */
  if (cfg.timePoc || cfg.timePocRay) {
    const y = yOf(s.poc + rowTick / 2);
    const w = cfg.timePocRayAutoWidth ? Math.max(1, Math.round(box.rowH / 3)) : cfg.timePocRayWidth;
    if (cfg.timePocRay) hline(ctx, x0, nakedTo(s.poc), y, cfg.timePocColor, w, null);
    else hline(ctx, x0, right, y, cfg.timePocColor, 1.5, null);
    if (cfg.timePocPrice) {
      rangeLabel(ctx, right + 4, y + 3,
        `${cfg.timePocPrefix}${full(s.poc, s.poc >= 1000 ? 0 : 2)}`, cfg.timePocColor, cfg.fontLabels, font);
    } else if (cfg.timePocPrefix) {
      rangeLabel(ctx, right + 4, y + 3, cfg.timePocPrefix, cfg.timePocColor, cfg.fontLabels, font);
    }
  }

  /* ---- volume POC: a different price to the time POC, and the gap is the point ---- */
  if (cfg.volumePoc || cfg.volumePocRay) {
    const y = yOf(s.vpoc + rowTick / 2);
    const w = cfg.volumePocRayAutoWidth ? Math.max(1, Math.round(box.rowH / 3)) : cfg.volumePocRayWidth;
    if (cfg.volumePocRay) hline(ctx, x0, nakedTo(s.vpoc), y, cfg.volumePocColor, w, null);
    else hline(ctx, x0, right, y, cfg.volumePocColor, 1.5, null);
    if (cfg.volumePocPrice) {
      rangeLabel(ctx, right + 4, y + 3,
        `${cfg.volumePocPrefix}${full(s.vpoc, s.vpoc >= 1000 ? 0 : 2)}`, cfg.volumePocColor, cfg.fontLabels, font);
    } else if (cfg.volumePocPrefix) {
      rangeLabel(ctx, right + 4, y + 3, cfg.volumePocPrefix, cfg.volumePocColor, cfg.fontLabels, font);
    }
  }

  /* ---- initial balance ---- */
  if (cfg.ibShow && s.ib) {
    if (cfg.ibLines) {
      hline(ctx, x0, cfg.ibNakedExtend ? nakedTo(s.ib.high) : right, yOf(s.ib.high), cfg.ibColor, 1, [5, 4]);
      hline(ctx, x0, cfg.ibNakedExtend ? nakedTo(s.ib.low) : right, yOf(s.ib.low), cfg.ibColor, 1, [5, 4]);
    }
    if (cfg.ibRangeText) {
      rangeLabel(ctx, right + 4, yOf(s.ib.high) - 2,
        `IB ${full(s.stats.ibRange, s.stats.ibRange >= 100 ? 0 : 2)}`, cfg.ibColor, cfg.fontRangeText, font);
    }
  }
}

/* THE PRICE STATISTICS COLUMN: one number per profile row, beside the profile.
 *
 * A silhouette says where price spent time. This says how much - and the two disagree often
 * enough that the reference gives the column its own three formats. Printed to the LEFT, where
 * the label says it goes and where the level captions at the profile's right edge are not.
 *
 * Skipped row by row when the row is too short for a digit, and skipped entirely when the widest
 * number will not fit the gap: a column of half-printed figures is not a shorter column. */
function drawPriceStats(ctx, s, geom, cfg, font, box) {
  if (!cfg.priceStats) return;
  const { yOf } = geom;
  const rowTick = s.rowTick;
  const size = Math.max(7, Math.min(11, cfg.fontInfoLabels));
  if (box.rowH < size - 1) return;

  const valueOf = (r) => (cfg.priceStatsFormat === 'TPO (Volume)' ? r.total
    : cfg.priceStatsFormat === 'TPO (Volume, Delta)' ? r.delta
      : r.count);
  const fmt = (v) => (cfg.priceStatsShort ? short(v) : full(v, 0));

  ctx.font = `${size}px ${font}`;
  /* One measurement for the whole column: the widest row decides whether any of it prints. */
  let widest = 0;
  for (const r of s.rows) widest = Math.max(widest, ctx.measureText(fmt(valueOf(r))).width);
  const gap = 5;
  if (box.x0 - widest - gap < (geom.left || 0)) return;

  ctx.textAlign = 'right';
  for (const r of s.rows) {
    const yTop = yOf(r.price + rowTick);
    const h = Math.max(1, yOf(r.price) - yTop);
    if (yTop + h < geom.clipTop || yTop > geom.clipBottom) continue;
    if (h < size - 1) continue;
    const v = valueOf(r);
    ctx.fillStyle = cfg.priceStatsFormat === 'TPO (Volume, Delta)'
      ? (v > 0 ? PALETTE.buy : v < 0 ? PALETTE.sell : cfg.priceStatsColor)
      : cfg.priceStatsColor;
    ctx.fillText(`${v > 0 && cfg.priceStatsFormat === 'TPO (Volume, Delta)' ? '+' : ''}${fmt(v)}`,
      box.x0 - gap, yTop + h - Math.max(0, (h - size) / 2));
  }
  ctx.textAlign = 'left';
}

/** Structure marks: single prints, buy and sell tails, poor highs and lows. */
function drawSessionStructure(ctx, s, geom, cfg, font, box, nextX) {
  /* Same lattice, same conditions as the rows above - see the note there. */
  const dprS = geom.crisp === false ? 0 : (geom.dpr > 0 ? Math.min(2, geom.dpr) : 0);
  const sx = (v) => (dprS ? Math.round(v * dprS) / dprS : v);
  const rule = (y) => (dprS ? crispStroke(y, dprS, 1) : { pos: Math.round(y) + 0.5, width: 1 });
  const { yOf } = geom;
  const { x0, profileW } = box;
  const rowTick = s.rowTick;
  /* The same "until price comes back" rule the levels use. A single print is naked precisely
     until it is filled in, which is the moment it stops being a single print. */
  const nakedTo = (price) => nakedX(s, price, geom, x0);

  const band = (lo, hi, colour, autoWidth, extend, label, textOn, textColor, textSize) => {
    const yTop = yOf(hi + rowTick);
    const yBot = yOf(lo);
    /* A range is filled in from whichever edge price reaches first, so the band stops at the
       nearer of the two - not at the lower edge's, which would leave a band painted over bars
       that had already traded through its top. */
    const w = extend
      ? Math.max(Math.min(nakedTo(lo), nakedTo(hi)) - x0, autoWidth ? profileW : 40)
      : (autoWidth ? profileW : Math.min(profileW, 40));
    /* A wash and two rules, not a boxed-in rectangle. At profile width these bands are large, and
       a hard border on all four sides read as a drawn object someone had placed on the chart
       rather than as "these rows are single-printed". The horizontal edges carry the information -
       where the range starts and stops - so they are the only ones drawn. */
    ctx.fillStyle = withAlpha(colour, 0.16);
    const bw = Math.max(2, w);
    const bh = Math.max(1, yBot - yTop);
    /* On the lattice, on the same terms as the rows: fractional while the view moves, snapped the
       moment it stops. The wash used to be laid out in raw CSS pixels and its two rules used the
       `round(y) + 0.5` trick, which is only correct at a device ratio of one or two - at 1.5 the
       band's edges were resampled across two rows of pixels and the whole thing read soft against
       the profile beside it. */
    const bx = sx(x0);
    const bwS = Math.max(sx(bw), dprS ? 1 / dprS : 1);
    ctx.fillRect(bx, sx(yTop), bwS, Math.max(dprS ? 1 / dprS : 1, sx(yBot) - sx(yTop)));
    ctx.strokeStyle = withAlpha(colour, 0.55);
    const top = rule(yTop);
    const bot = rule(yTop + bh);
    ctx.lineWidth = top.width;
    ctx.beginPath();
    ctx.moveTo(bx, top.pos);
    ctx.lineTo(bx + bwS, top.pos);
    ctx.moveTo(bx, bot.pos);
    ctx.lineTo(bx + bwS, bot.pos);
    ctx.stroke();
    if (textOn && label) {
      rangeLabel(ctx, x0 + Math.max(2, w) + 4, (yTop + yBot) / 2 + 3, label, textColor, textSize, font);
    }
  };

  if (cfg.spShow) {
    const list = cfg.spOnlyFirst ? s.singlePrints.slice(0, 1) : s.singlePrints;
    for (const sp of list) {
      const span = full(sp.high - sp.low + rowTick, (sp.high - sp.low) >= 100 ? 0 : 2);
      band(sp.low, sp.high, cfg.spColor, cfg.spAutoWidth, cfg.spNakedExtend,
        `SP ${span}`, cfg.spRangeText, cfg.spRangeTextColor, cfg.spRangeTextSize);
    }
  }

  if (cfg.sellTail && s.sellTail) {
    const t = s.sellTail;
    band(t.low, t.high, cfg.stColor, cfg.stAutoWidth, cfg.stNakedExtend,
      `${cfg.stPrefix} ${full(t.high - t.low + rowTick, 0)}`, cfg.stRange, cfg.stColor, cfg.stRangeTextSize);
  }

  if (cfg.buyTail && s.buyTail) {
    const t = s.buyTail;
    band(t.low, t.high, cfg.btColor, cfg.btAutoWidth, cfg.btNakedExtend,
      `${cfg.btPrefix} ${full(t.high - t.low + rowTick, 0)}`, cfg.btRange, cfg.btColor, cfg.btRangeTextSize);
  }

  /* A poor high is a level, not a range: several TPOs sitting flat at the extreme. */
  if (cfg.poorHigh && s.poorHigh) {
    const y = yOf(s.poorHigh.price + rowTick);
    const to = cfg.phNakedExtend
      ? Math.max(nakedTo(s.poorHigh.price), x0 + (cfg.phAutoWidth ? profileW : 40))
      : x0 + (cfg.phAutoWidth ? profileW : 40);
    hline(ctx, x0, to, y, cfg.poorHighColor, 2, [2, 2]);
    if (cfg.phRange) {
      rangeLabel(ctx, to + 4, y + 3,
        `${cfg.phPrefix} ${full(s.poorHigh.price + rowTick, s.poorHigh.price >= 1000 ? 0 : 2)}`,
        cfg.phRangeColor, cfg.phRangeTextSize, font);
    }
  }

  if (cfg.poorLow && s.poorLow) {
    const y = yOf(s.poorLow.price);
    const to = cfg.plNakedExtend
      ? Math.max(nakedTo(s.poorLow.price), x0 + (cfg.plAutoWidth ? profileW : 40))
      : x0 + (cfg.plAutoWidth ? profileW : 40);
    hline(ctx, x0, to, y, cfg.poorLowColor, 2, [2, 2]);
    if (cfg.plRange) {
      rangeLabel(ctx, to + 4, y + 3,
        `${cfg.plPrefix} ${full(s.poorLow.price, s.poorLow.price >= 1000 ? 0 : 2)}`,
        cfg.plRangeColor, cfg.plRangeTextSize, font);
    }
  }
}

/** The volume profile the TPO panel can draw alongside or over the letters. */
function drawSessionVolumeProfile(ctx, s, geom, cfg, font, box, nextX) {
  if (!cfg.vpShow) return;
  const { yOf } = geom;
  const rowTick = s.rowTick;
  const room = Math.max(20, (nextX ?? geom.barsW) - box.x0);
  const maxW = Math.min(cfg.vpMaxWidth, cfg.vpOverlay ? room : Math.max(20, room - box.profileW));

  const anchor = cfg.vpStickRight ? geom.barsW - (cfg.vpFlip ? 0 : maxW)
    : cfg.vpOverlay ? box.x0
      : box.x0 + box.profileW;

  const weightOf = (r) =>
    cfg.vpType === 'Delta profile' ? Math.abs(r.delta) / Math.max(1, s.maxTotal)
      : cfg.vpType === 'Trades profile' ? r.trades / Math.max(1, s.rows.reduce((m, x) => Math.max(m, x.trades), 1))
        : r.total / s.maxTotal;

  /* What "Volume %" is a percentage OF, summed once rather than per row. */
  const sessionTotal = s.rows.reduce((n, r) => n + r.total, 0);

  ctx.textAlign = cfg.vpFlip ? 'right' : 'left';
  for (const r of s.rows) {
    const yTop = yOf(r.price + rowTick);
    const h = Math.max(1, yOf(r.price) - yTop);
    if (yTop + h < geom.clipTop || yTop > geom.clipBottom) continue;

    const w = Math.max(1, weightOf(r) * maxW);
    const x = cfg.vpFlip ? anchor - w : anchor;
    const isVa = Number.isFinite(s.vah) && r.price <= s.vah && r.price >= s.val;
    const hollow = isVa ? cfg.vpVaHollow : cfg.vpOutsideVaHollow;
    const colour = isVa ? cfg.vpVaColor : cfg.vpOutsideColor;

    ctx.globalAlpha = cfg.vpOpacity / 100;
    if (hollow) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, yTop + 0.5, w - 1, Math.max(1, h - 1));
    } else {
      ctx.fillStyle = colour;
      ctx.fillRect(x, yTop, w, Math.max(1, h - 0.5));
    }

    /* Delta overlay: a second bar inside the first, so the ratio is readable without a legend. */
    if (cfg.vpDeltaOverlay && r.total > 0) {
      const ratio = cfg.vpDeltaOverlayType === 'Delta absolute'
        ? Math.min(1, Math.abs(r.delta) / s.maxTotal)
        : Math.min(1, Math.abs(r.delta) / r.total);
      const dw = Math.max(1, w * ratio);
      ctx.globalAlpha = (cfg.vpOpacity / 100) * (cfg.vpFadeOverlay ? 0.45 : 0.85);
      ctx.fillStyle = r.delta >= 0 ? cfg.vpDeltaPos : cfg.vpDeltaNeg;
      ctx.fillRect(cfg.vpFlip ? anchor - dw : anchor, yTop, dw, Math.max(1, h - 0.5));
    }
    ctx.globalAlpha = 1;

    if (r.price === s.vpoc && cfg.vpShowPoc) {
      ctx.strokeStyle = cfg.vpPocColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const yy = Math.round(yTop + h / 2) + 0.5;
      ctx.moveTo(cfg.vpFlip ? anchor - maxW : anchor, yy);
      ctx.lineTo(cfg.vpFlip ? anchor : anchor + maxW, yy);
      ctx.stroke();
    }

    if (cfg.vpTextType !== 'None' && h >= 7) {
      /* The reference's eight formats. `sessionTotal` is what the percentages are OF - the whole
         profile, not the row - because "3% of the session traded here" is the question, and a
         percentage of the row itself would be 100 on every line. */
      const t = cfg.vpTextType;
      const num = (v) => (cfg.vpShortNumbers ? short(v) : full(v, 0));
      const signed = (v) => (v >= 0 ? '+' : '') + num(v);
      const pctOfRow = Math.round((r.delta / Math.max(1, r.total)) * 100);
      const pctOfSession = Math.round((r.total / Math.max(1, sessionTotal)) * 100);
      const label = t === 'Delta' ? signed(r.delta)
        : t === 'Delta Colored' ? signed(r.delta)
          : t === 'Volume, Delta' ? `${num(r.total)} ${signed(r.delta)}`
            : t === 'Volume %' ? `${pctOfSession}%`
              : t === 'Delta %' || t === 'Delta % Colored' ? `${pctOfRow}%`
                : t === 'Trades' ? num(r.trades)
                  : num(r.total);
      ctx.font = `${cfg.vpAutoFont ? Math.max(6, Math.min(11, h - 2)) : 10}px ${font}`;
      /* Only the two "Colored" formats take the side colours. The others stay neutral, because a
         column of red and blue numbers beside a red and blue profile is two colour languages
         saying the same thing - and an explicit override still beats both. */
      const coloured = t === 'Delta Colored' || t === 'Delta % Colored';
      ctx.fillStyle = cfg.vpOverrideTextColor ? cfg.vpTextColor
        : coloured ? (r.delta >= 0 ? cfg.vpDeltaPos : cfg.vpDeltaNeg)
          : PALETTE.inkDim;
      const tx = cfg.vpTextOpposite
        ? (cfg.vpFlip ? anchor + 3 : anchor - 3)
        : (cfg.vpFlip ? x - 3 : x + w + 3);
      ctx.fillText(label, tx, yTop + h - Math.max(0, (h - 8) / 2));
    }
  }
  ctx.textAlign = 'left';
}

/** Session open / close arrows and the profile's own candle. */
function drawSessionMarks(ctx, s, geom, cfg, box, nextX) {
  const { yOf } = geom;
  const open = s.bars[0].open;
  const close = s.bars[s.bars.length - 1].close;
  const right = box.x0 + box.profileW;

  /* The same lattice the rows use, on the same terms - fractional while the view moves, on the
     grid the moment it stops. These marks were placed with `Math.round(y) - 0.5` and a height of
     1.5, which is the half-pixel trick this file's own header warns about: it is only correct at a
     device ratio of one or two, and at 1.5 no placement of a 1.5px bar is crisp unless the WIDTH
     is quantised too. That is what crispStroke returns. */
  const dpr = geom.crisp === false ? 0 : (geom.dpr > 0 ? Math.min(2, geom.dpr) : 0);
  const snapX = (v) => (dpr ? Math.round(v * dpr) / dpr : v);
  const bar = (y, wCss) => (dpr
    ? crispStroke(y, dpr, wCss)
    : { pos: Math.round(y) - wCss / 2, width: wCss });

  const arrow = (price, colour, pointRight) => {
    const y = yOf(price);
    const x = pointRight ? box.x0 - 3 : right + 3;
    const d = 5;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x + (pointRight ? -d : d), y - d * 0.7);
    ctx.lineTo(x + (pointRight ? -d : d), y + d * 0.7);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
  };

  if (cfg.openArrow) arrow(open, cfg.openArrowColor, true);
  if (cfg.closeArrow) arrow(close, cfg.closeArrowColor, false);

  /* Cluster arrows sit on the profile itself rather than beside it. */
  if (cfg.openArrowCluster && cfg.openArrow) {
    ctx.fillStyle = withAlpha(cfg.openArrowColor, 0.5);
    const b = bar(yOf(open), 1.5);
    ctx.fillRect(snapX(box.x0), b.pos - b.width / 2, Math.min(box.profileW, 14), b.width);
  }
  if (cfg.closeArrowCluster && cfg.closeArrow) {
    ctx.fillStyle = withAlpha(cfg.closeArrowColor, 0.5);
    const b = bar(yOf(close), 1.5);
    ctx.fillRect(snapX(right - Math.min(box.profileW, 14)), b.pos - b.width / 2,
      Math.min(box.profileW, 14), b.width);
  }

  if (cfg.showProfileCandle) {
    const high = s.stats.high;
    const low = s.stats.low;
    const x = Math.min(right + 8, (nextX ?? geom.barsW) - 4);
    const w = 5;
    ctx.strokeStyle = cfg.profileCandleColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    /* Both edges, not just the position: a body snapped on the left and left fractional on the
       right is exactly as soft as one that was never snapped at all, and it is the WIDTH the
       ratchet caught here. */
    const wick = bar(x, 1);
    ctx.lineWidth = wick.width;
    ctx.moveTo(wick.pos, yOf(high));
    ctx.lineTo(wick.pos, yOf(low));
    ctx.stroke();
    const yo = yOf(open);
    const yc = yOf(close);
    ctx.fillStyle = withAlpha(cfg.profileCandleColor, 0.55);
    const px = dpr ? 1 / dpr : 1;
    const bx = snapX(x - w / 2);
    const by = snapX(Math.min(yo, yc));
    ctx.fillRect(bx, by, Math.max(px, snapX(x + w / 2) - bx),
      Math.max(px, snapX(Math.max(yo, yc)) - by));
  }
}

/**
 * ONE session's profile, drawn into a column the caller chose.
 *
 * This is the seam between the two surfaces that draw market profile here. The chart derives the
 * column from the timeline - a profile sits where its session sits - and the TPO Flow board lays
 * columns out side by side at equal legibility. Both get the same blocks, the same value area,
 * the same rays, the same structure marks, because there is one implementation of them.
 *
 * @param {object} opts { x0, nextX, sessionColor, font, marksCfg }
 * @returns {object} the box: { x0, profileW, rowH, cellW, fontSize, inVa }
 */
export function drawProfile(ctx, s, geom, cfg, opts) {
  const { x0, nextX, sessionColor, font } = opts;
  const box = drawSession(ctx, s, geom, cfg, font, sessionColor, nextX, x0, opts.cellW);
  drawSessionVolumeProfile(ctx, s, geom, cfg, font, box, nextX);
  drawPriceStats(ctx, s, geom, cfg, font, box);
  drawSessionLevels(ctx, s, geom, cfg, font, box, nextX);
  drawSessionStructure(ctx, s, geom, cfg, font, box, nextX);
  /* Arrows and the profile candle read the UNSUPPRESSED config: they are marks on the profile
     itself, never rays across the chart, so the naked-extend clamp does not apply to them. */
  drawSessionMarks(ctx, s, geom, opts.marksCfg || cfg, box, nextX);
  return box;
}

/**
 * Draw every visible session.
 *
 * @param {object} model  profile.js tpo() output
 * @param {object} geom   { yOf, barX, barW, barsW, tick, clipTop, clipBottom }
 * @param {object} cfg    the flattened TPO settings, built in app.js
 */
export function drawTpoSessions(ctx, model, geom, cfg) {
  tpoHits = [];
  if (!model || !model.sessions || !model.sessions.length) return;
  resetLabelDodge();
  const font = cfg.font || PALETTE.mono;
  /* "Look-Back sessions for naked POC / IB / VA": naked levels extend forward from OLD sessions,
     so without a bound every session on screen sprays rays across the chart. Only the most recent
     N sessions keep theirs; older ones still draw their profile. */
  const sessions = model.sessions;
  const nakedFrom = Math.max(0, sessions.length - Math.max(1, cfg.lookBackSessions));

  /* ONE CELL WIDTH FOR THE WHOLE FRAME, decided before anything is drawn.
   *
   * The fit-to-slot rule is per session on its own, and that makes the width of a TPO depend on
   * which session it belongs to: a busy Tuesday shrinks its own cells while a quiet Wednesday
   * beside it keeps the full ten pixels. Two things go wrong. Reading: the profiles are no longer
   * on one scale, so "wider" stops meaning "more time at that price" and starts meaning
   * "different session". And zooming: each profile crosses its own fit threshold at its own
   * moment, so a wheel notch resizes a few of them and not the others - which is exactly the
   * "it glitches when I zoom in and out" report.
   *
   * So the binding session sets the cell and everybody uses it. Only sessions with a slot ON
   * SCREEN are asked: one enormous profile scrolled off to the left must not squeeze the four
   * being looked at. */
  const slotOf = (i) => {
    const next = sessions[i + 1];
    const x0 = geom.barX(sessions[i].firstIndex) - geom.barW / 2 + cfg.leftPadding;
    const nx = next ? geom.barX(next.firstIndex) - geom.barW / 2 : geom.barsW;
    return { x0, nextX: nx, room: Math.max(20, nx - x0 - 4) };
  };
  let frameCellW = 0;
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (!s.rows.length) continue;
    const { x0, room } = slotOf(i);
    if (x0 + room < 0 || x0 > geom.barsW) continue;        // wholly off screen
    const rowTick = s.rowTick;
    const rowH = Math.max(1, geom.yOf(s.rows[0].price) - geom.yOf(s.rows[0].price + rowTick));
    const fontSize = Math.max(3, Math.min(16, rowH / cfg.letterHeightRatio));
    const want = Math.max(2, fontSize * cfg.letterWidthRatio * cfg.widthMultiplier);
    const fits = s.maxCount * want > room ? Math.max(0.35, room / s.maxCount) : want;
    if (!frameCellW || fits < frameCellW) frameCellW = fits;
  }
  /* READABLE OR NOT AT ALL - DOWN TO A SILHOUETTE, THEN NOT AT ALL.
   *
   * The frame cell is a minimum over every session on screen, so on a narrow chart - a phone
   * with a dozen sessions in view - that minimum collapses to a fraction of a pixel, and every
   * profile becomes a sub-pixel sliver: drawn, technically, and indistinguishable from an empty
   * chart. Which is precisely the report that came back - "I can't scroll into history, no
   * historical data" - over a field that was full of it.
   *
   * But the absolute skip this shipped with had a hole the desktop fell into: zoomed out to the
   * whole loaded window, EVERY session failed the floor at once - no letters, no blocks, a dark
   * screen where forty days used to be ("all of the days disappear"). A profile drawn at half a
   * pixel is still not a readable profile, but at that depth the SHAPE is the reading: the cell
   * collapses to whatever the slot honestly allows (never below half a pixel per letter) and the
   * profile draws as the solid sliver it has become. Only below that does a session skip - the
   * newest days are always among them, and the older ones return as the view gives them room. */
  frameCellW = Math.max(frameCellW || 0, 2);
  const cellFor = (i) => {
    const { room } = slotOf(i);
    const mc = Math.max(1, sessions[i].maxCount || 1);
    /* Fits at the readable floor? use it. Otherwise the honest squeeze - half a pixel deep. */
    if (mc * frameCellW <= room + 6) return frameCellW;
    return room / mc >= 0.5 ? Math.max(0.5, room / mc) : 0;
  };

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (!s.rows.length) continue;
    const cellW = cellFor(i);
    if (!cellW) continue;
    const next = sessions[i + 1];
    const nextX = next ? geom.barX(next.firstIndex) - geom.barW / 2 : geom.barsW;

    // session colour: 1 uses the TPO settings colour, 2-4 can override it
    const overrides = [null, cfg.s2Override && cfg.s2Color, cfg.s3Override && cfg.s3Color, cfg.s4Override && cfg.s4Color];
    const sessionColor = overrides[i % 4] || cfg.monoColor;

    const naked = i >= nakedFrom;
    const scfg = naked ? cfg : {
      ...cfg,
      raysNakedToAxis: false, vaNakedExtend: false, ibNakedExtend: false,
      spNakedExtend: false, stNakedExtend: false, btNakedExtend: false,
      phNakedExtend: false, plNakedExtend: false,
    };

    const colX = geom.barX(s.firstIndex) - geom.barW / 2;
    const box = drawProfile(ctx, s, geom, scfg, {
      x0: colX, nextX, sessionColor, font, marksCfg: cfg, cellW,
    });
    /* A profile that has scrolled off does not get to keep its labels.
     *
     * The caption used to be clamped into view for every session, on-screen or not, so three days
     * that had scrolled past the left edge printed three captions on top of each other in the
     * left margin - describing profiles nobody could see, over the one profile they could. */
    const onScreen = box.x0 + box.profileW > 0 && box.x0 < geom.barsW;
    if (!onScreen) continue;

    /* EVERY PROFILE IS A TARGET, published the same way the stepper is.
     *
     * A composite is made by naming two sessions, and on a chart there is no header row to click
     * - the profile itself is the only thing on screen that IS the session. So its own rectangle
     * is the target, and the chart routes a shift-click to it. */
    const yTop = Math.max(geom.clipTop, geom.yOf(s.stats.high));
    const yBot = Math.min(geom.clipBottom, geom.yOf(s.stats.low));
    if (yBot > yTop) {
      tpoHits.push({
        x: box.x0,
        y: yTop,
        w: Math.max(6, box.profileW),
        h: yBot - yTop,
        act: 'session',
        key: s.key,
        keyTo: s.keyTo,
        merged: !!s.keyTo,
        title: s.keyTo ? 'Shift-click to split this composite' : 'Shift-click another profile to merge',
      });
    }

    /* The half-made merge: one profile picked, waiting for its pair. Nothing else on the chart
       says a click landed, and a gesture with no acknowledgement reads as a gesture that failed. */
    if (cfg.pendingKey != null && s.key === cfg.pendingKey) {
      ctx.strokeStyle = PALETTE.poc;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(Math.round(box.x0) - 1.5, Math.round(yTop) - 1.5,
        Math.max(8, box.profileW) + 3, Math.max(4, yBot - yTop) + 3);
      ctx.setLineDash([]);
    }

    if (cfg.showSessionNames) {
      ctx.font = `${cfg.fontInfoLabels}px ${font}`;
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.textAlign = 'left';
      ctx.fillText(new Date(s.key).toISOString().slice(0, 10), box.x0, geom.clipTop + cfg.fontInfoLabels + 2);
    }

    /* The two strips sit in different places, as the reference documents: MP statistics under the
       profile's low, MP statistics 2 at the top on the right-hand side of the TPO. Two strips in
       one corner would just read as eight lines of numbers. */
    /* The room a caption has is the gap to the NEXT profile: past that it is standing on one. */
    const room = Math.max(20, (nextX ?? geom.barsW) - box.x0 - 4);

    const yBottom = Math.min(geom.clipBottom - 4, geom.yOf(s.stats.low) + cfg.fontInfoLabels + 6);
    drawStats(ctx, s, box.x0, yBottom, { ...cfg.mp, fontSize: cfg.fontInfoLabels }, font,
      { maxWidth: room });

    /* The second strip is the profile's CAPTION - what this distribution is: its POC, how the
       TPOs split around it, the average candle. Centred over the profile and growing upward from
       just above the session high, so it names the shape without ever landing on it. It used to
       be pinned to the right of the profile at the pane's top, where a tall session pushed it
       into the legend and a short one left it floating in space with nothing under it. */
    /* LEFT-aligned on the profile's own left edge, not centred on it.
       Centring put the caption in the middle of the chart, which is exactly the column the
       period markers park their tags in - dHigh landed on top of the second and third lines. The
       reference sets its caption against the left edge of the profile it belongs to, and that
       edge is also the one place guaranteed to be clear of anything else this profile draws. */
    const capX = Math.max(box.x0, (geom.left || 0) + 2);
    /* The legend floor applies only to a caption that is actually UNDER the legend. It is a
       top-LEFT block of a known width, not a full-width band: pushing every caption below it
       dropped the caption of a profile in the middle of the chart 80px into its own blocks,
       describing rows it was sitting on. */
    const overLegend = capX < (geom.legendW || 0) + (geom.left || 0);
    drawStats(ctx, s, capX, geom.yOf(s.stats.high) - 6,
      { ...cfg.mp2, fontSize: cfg.fontInfoLabels }, font,
      {
        up: true,
        maxWidth: room,
        /* The tick badge owns the first line of the pane, right-aligned, and a caption clamped
           to the same line printed straight through it whenever a profile sat near the right
           edge. It is one line of vertical space to never collide rather than a rule about
           which captions are far enough away from the corner. */
        minY: geom.clipTop + cfg.fontInfoLabels + 4
          + (cfg.showTicksMultTop ? cfg.fontInfoLabels + 4 : 0)
          + (overLegend ? (geom.legendH || 0) : 0),
      });
  }

  /* The tick multiplier, stated where it cannot be missed and cannot collide.
   *
   * It used to print at the top LEFT under the legend, into the one column the legend, the
   * auto-marker note and the first profile all already want; the badge landed on top of them.
   * The top right of the price pane is empty on every chart, which is why the reference puts its
   * own read-outs there. */
  if (cfg.showTicksMultTop) {
    ctx.font = `${cfg.fontInfoLabels}px ${font}`;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.textAlign = 'right';
    ctx.fillText(`TPO tick x${cfg.ticksPerBarMult}`, geom.barsW - 8,
      geom.clipTop + cfg.fontInfoLabels + 4);
    ctx.textAlign = 'left';
  }

  /* The width multiplier is a CONTROL, not a caption - the reference puts a "- 1x +" stepper on
     the chart itself, because how wide a letter column is drawn is a thing you adjust while
     looking at the profile, not a thing you go into a settings tree for. Drawn last so nothing
     covers it, and its hit rectangles are published for the chart to route clicks to. */
  if (cfg.showWidthMultChart) drawWidthStepper(ctx, geom, cfg, font);
}

/* ------------------------------------------------------- the width stepper */

/* Published per frame and read by the chart's pointer handlers, the same contract the legend
   rows use. A control drawn on a canvas has to say where it is or it is a picture of a control. */
let tpoHits = [];
export const tpoControlHits = () => tpoHits;

const STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/** The next value up or down the ladder the settings field itself allows. */
export function stepWidth(current, dir) {
  const i = STEPS.findIndex((v) => Math.abs(v - current) < 1e-6);
  if (i < 0) return dir > 0 ? Math.min(10, current + 0.25) : Math.max(0.25, current - 0.25);
  return STEPS[Math.max(0, Math.min(STEPS.length - 1, i + dir))];
}

/** Rounded rectangle path. Canvas2D roundRect is not on every engine this has to run on. */
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* A finger is not a mouse. The control system's own heights are 20/24/28 and 24 is the dense
   default; on a coarse pointer the target grows to something a thumb can actually hit, which is
   the same allowance every other touch surface here makes. */
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function drawWidthStepper(ctx, geom, cfg, font) {
  const label = `${cfg.widthMultiplier}x`;
  const fs = Math.max(10, cfg.fontInfoLabels);
  ctx.font = `${fs}px ${font}`;
  const labelW = Math.max(COARSE ? 40 : 28, ctx.measureText(label).width + 12);
  const btn = COARSE ? 34 : 24;
  const h = COARSE ? 34 : 24;
  const w = btn * 2 + labelW;
  const x = Math.round((geom.left || 0) + ((geom.barsW - (geom.left || 0)) - w) / 2);
  const y = Math.round(geom.clipBottom - h - 10);
  if (y < geom.clipTop) return;

  ctx.globalAlpha = 0.92;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 4);
  ctx.stroke();

  // the two dividers, so the stepper reads as three targets rather than one pill
  ctx.beginPath();
  for (const dx of [btn, btn + labelW]) {
    ctx.moveTo(Math.round(x + dx) + 0.5, y + 4);
    ctx.lineTo(Math.round(x + dx) + 0.5, y + h - 4);
  }
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const atMin = cfg.widthMultiplier <= STEPS[0] + 1e-6;
  const atMax = cfg.widthMultiplier >= STEPS[STEPS.length - 1] - 1e-6;
  ctx.fillStyle = atMin ? PALETTE.inkFaint : PALETTE.inkDim;
  ctx.fillText('−', x + btn / 2, y + h / 2);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(label, x + btn + labelW / 2, y + h / 2);
  ctx.fillStyle = atMax ? PALETTE.inkFaint : PALETTE.inkDim;
  ctx.fillText('+', x + btn + labelW + btn / 2, y + h / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  tpoHits.push(
    { x, y, w: btn, h, act: 'widthDown', title: 'Narrower TPO columns' },
    { x: x + btn, y, w: labelW, h, act: 'widthReset', title: 'Reset TPO column width to 1x' },
    { x: x + btn + labelW, y, w: btn, h, act: 'widthUp', title: 'Wider TPO columns' },
  );
}

/* -------------------------------------------------------------- settings map */

/** Both statistics strips have the same four-block shape. */
function mpConfig(cfg, g) {
  return {
    show: cfg(`${g}.show`),
    shortNumbers: cfg(`${g}.shortNumbers`),
    opacity: cfg(`${g}.opacity`),
    b1Prefix: cfg(`${g}.b1Prefix`), b1Type: cfg(`${g}.b1Type`), b1Override: cfg(`${g}.b1Override`), b1Color: cfg(`${g}.b1Color`),
    b2Prefix: cfg(`${g}.b2Prefix`), b2Type: cfg(`${g}.b2Type`), b2Override: cfg(`${g}.b2Override`), b2Color: cfg(`${g}.b2Color`),
    b3Prefix: cfg(`${g}.b3Prefix`), b3Type: cfg(`${g}.b3Type`), b3Override: cfg(`${g}.b3Override`), b3Color: cfg(`${g}.b3Color`),
    b4Prefix: cfg(`${g}.b4Prefix`), b4Type: cfg(`${g}.b4Type`), b4Override: cfg(`${g}.b4Override`), b4Color: cfg(`${g}.b4Color`),
  };
}

/**
 * Flatten the twelve TPO panels into the one object the renderer takes.
 *
 * The renderer never reaches into the settings tree itself: it is a pure function of its
 * arguments, which is what makes it testable outside the browser.
 *
 * @param {(path: string) => any} cfg  settings accessor
 * @param {string} font                resolved font stack
 */
export function buildTpoConfig(cfg, font) {
  return {
    font,
    /* The footprint's own shading settings, carried through for the "Use Chart Cluster Mode"
       colour. Read here rather than in the renderer so the renderer stays a pure function of its
       arguments and can be driven from a test with no settings tree at all. */
    cluster: {
      autoLowColor: cfg('cluster.autoLowColor'),
      colorLow: cfg('cluster.colorLow'),
      colorHighNeg: cfg('cluster.colorHighNeg'),
      colorHighPos: cfg('cluster.colorHighPos'),
    },
    clusterSteps: cfg('cluster.tintSteps'),
    clusterStop: cfg('cluster.tintStopPct'),
    leftPadding: cfg('tpoSet.leftPadding'),
    widthMultiplier: cfg('tpoSet.widthMultiplier'),
    ticksPerBarMult: cfg('tpoSet.ticksPerBarMult'),
    fontLabels: cfg('tpoSet.fontLabels'),
    fontInfoLabels: cfg('tpoSet.fontInfoLabels'),
    fontRangeText: cfg('tpoSet.fontRangeText'),
    lookBackSessions: cfg('tpoSet.lookBackSessions'),
    openArrow: cfg('tpoSet.openArrow'),
    openArrowCluster: cfg('tpoSet.openArrowCluster'),
    openArrowColor: cfg('tpoSet.openArrowColor'),
    closeArrow: cfg('tpoSet.closeArrow'),
    closeArrowCluster: cfg('tpoSet.closeArrowCluster'),
    closeArrowColor: cfg('tpoSet.closeArrowColor'),
    showProfileCandle: cfg('tpoSet.showProfileCandle'),
    profileCandleColor: cfg('tpoSet.profileCandleColor'),
    showTicksMultTop: cfg('tpoSet.showTicksMultTop'),
    showWidthMultChart: cfg('tpoSet.showWidthMultChart'),

    showLetters: cfg('tpoBlocks.showLetters'),
    blockPadding: cfg('tpoBlocks.blockPadding'),
    expandBlocks: cfg('tpoBlocks.expandBlocks'),
    expandLetters: cfg('tpoBlocks.expandLetters'),
    colorMode: cfg('tpoBlocks.colorMode'),
    profileOpacity: cfg('tpoBlocks.profileOpacity'),
    useMonoColor: cfg('tpoBlocks.useMonoColor'),
    monoColor: cfg('tpoBlocks.monoColor'),
    outsideVaColor: cfg('tpoBlocks.outsideVaColor'),
    letterColorMode: cfg('tpoBlocks.letterColorMode'),
    letterVaColor: cfg('tpoBlocks.letterVaColor'),
    letterOutsideVaColor: cfg('tpoBlocks.letterOutsideVaColor'),
    letterOpacity: cfg('tpoBlocks.letterOpacity'),
    minFontForLetters: cfg('tpoBlocks.minFontForLetters'),
    letterWidthRatio: cfg('tpoBlocks.letterWidthRatio'),
    letterHeightRatio: cfg('tpoBlocks.letterHeightRatio'),
    clusterFading: cfg('tpoBlocks.clusterFading'),
    fadingMode: cfg('tpoBlocks.fadingMode'),
    fadingAlgo: cfg('tpoBlocks.fadingAlgo'),
    fadingMax: cfg('tpoBlocks.fadingMax'),
    heat1: cfg('tpoBlocks.heat1'),
    heat2: cfg('tpoBlocks.heat2'),
    heat34: cfg('tpoBlocks.heat34'),
    heat3: cfg('tpoBlocks.heat3'),
    heat4: cfg('tpoBlocks.heat4'),
    heatInterpolation: cfg('tpoBlocks.heatInterpolation'),
    continuousHeatMap: cfg('tpoBlocks.continuousHeatMap'),

    showSessionNames: cfg('tpoSess.showSessionNames'),
    s2Override: cfg('tpoSess.s2Override'), s2Color: cfg('tpoSess.s2Color'),
    s3Override: cfg('tpoSess.s3Override'), s3Color: cfg('tpoSess.s3Color'),
    s4Override: cfg('tpoSess.s4Override'), s4Color: cfg('tpoSess.s4Color'),

    showVa: cfg('tpoVa.showVa'),
    showVaLines: cfg('tpoVa.showVaLines'),
    vaLineColor: cfg('tpoVa.vaLineColor'),
    vaLineWidth: cfg('tpoVa.vaLineWidth'),
    showVaArea: cfg('tpoVa.showVaArea'),
    showVaRangeText: cfg('tpoVa.showVaRangeText'),
    vaFillUntilNext: cfg('tpoVa.vaFillUntilNext'),
    vaNakedExtend: cfg('tpoVa.vaNakedExtend'),

    timePoc: cfg('tpoPoc.timePoc'),
    timePocRay: cfg('tpoPoc.timePocRay'),
    timePocColor: cfg('tpoPoc.timePocLetterColor') ? cfg('tpoPoc.timePocLetterColorValue') : cfg('tpoPoc.timePocColor'),
    timePocRayAutoWidth: cfg('tpoPoc.timePocRayAutoWidth'),
    timePocRayWidth: cfg('tpoPoc.timePocRayWidth'),
    timePocPrice: cfg('tpoPoc.timePocPrice'),
    timePocPrefix: cfg('tpoPoc.timePocPrefix'),
    volumePoc: cfg('tpoPoc.volumePoc'),
    volumePocRay: cfg('tpoPoc.volumePocRay'),
    volumePocColor: cfg('tpoPoc.volumePocLetterColor') ? cfg('tpoPoc.volumePocLetterColorValue') : cfg('tpoPoc.volumePocColor'),
    volumePocRayAutoWidth: cfg('tpoPoc.volumePocRayAutoWidth'),
    volumePocRayWidth: cfg('tpoPoc.volumePocRayWidth'),
    volumePocPrice: cfg('tpoPoc.volumePocPrice'),
    volumePocPrefix: cfg('tpoPoc.volumePocPrefix'),
    raysNakedToAxis: cfg('tpoPoc.raysNakedToAxis'),
    timePocAxisLabel: cfg('tpoPoc.timePocAxisLabel'),
    volumePocAxisLabel: cfg('tpoPoc.volumePocAxisLabel'),

    spShow: cfg('tpoSingle.show'),
    spOnlyFirst: cfg('tpoSingle.onlyFirstRange'),
    spRangeText: cfg('tpoSingle.showRangeText'),
    spRangeTextColor: cfg('tpoSingle.rangeTextColor'),
    spRangeTextSize: cfg('tpoSingle.rangeTextSize'),
    spAutoWidth: cfg('tpoSingle.autoWidth'),
    spNakedExtend: cfg('tpoSingle.nakedExtend'),
    spColor: cfg('tpoSingle.color'),

    sellTail: cfg('tpoTails.sellTail'),
    stRange: cfg('tpoTails.stRange'),
    stColor: cfg('tpoTails.stRangeColor'),
    stRangeTextSize: cfg('tpoTails.stRangeTextSize'),
    stAutoWidth: cfg('tpoTails.stAutoWidth'),
    stPrefix: cfg('tpoTails.stPrefix'),
    stNakedExtend: cfg('tpoTails.stNakedExtend'),
    buyTail: cfg('tpoTails.buyTail'),
    btRange: cfg('tpoTails.btRange'),
    btColor: cfg('tpoTails.btRangeColor'),
    btRangeTextSize: cfg('tpoTails.btRangeTextSize'),
    btAutoWidth: cfg('tpoTails.btAutoWidth'),
    btPrefix: cfg('tpoTails.btPrefix'),
    btNakedExtend: cfg('tpoTails.btNakedExtend'),

    poorHigh: cfg('tpoPoor.poorHigh'),
    poorHighColor: cfg('tpoPoor.poorHighColor'),
    phRange: cfg('tpoPoor.phRange'),
    phRangeColor: cfg('tpoPoor.phRangeColor'),
    phRangeTextSize: cfg('tpoPoor.phRangeTextSize'),
    phAutoWidth: cfg('tpoPoor.phAutoWidth'),
    phPrefix: cfg('tpoPoor.phPrefix'),
    phNakedExtend: cfg('tpoPoor.phNakedExtend'),
    poorLow: cfg('tpoPoor.poorLow'),
    poorLowColor: cfg('tpoPoor.poorLowColor'),
    plRange: cfg('tpoPoor.plRange'),
    plRangeColor: cfg('tpoPoor.plRangeColor'),
    plRangeTextSize: cfg('tpoPoor.plRangeTextSize'),
    plAutoWidth: cfg('tpoPoor.plAutoWidth'),
    plPrefix: cfg('tpoPoor.plPrefix'),
    plNakedExtend: cfg('tpoPoor.plNakedExtend'),

    ibShow: cfg('tpoIb.show'),
    ibLines: cfg('tpoIb.showLines'),
    ibArea: cfg('tpoIb.showArea'),
    ibRangeText: cfg('tpoIb.rangeText'),
    ibFillUntilNext: cfg('tpoIb.fillUntilNext'),
    ibNakedExtend: cfg('tpoIb.nakedExtend'),
    ibColor: cfg('tpoIb.color'),
    priceStats: cfg('tpoIb.priceStats'),
    priceStatsFormat: cfg('tpoIb.priceStatsFormat'),
    priceStatsShort: cfg('tpoIb.priceStatsShort'),
    priceStatsColor: cfg('tpoIb.priceStatsColor'),

    vpShow: cfg('tpoVp.show'),
    vpOverlay: cfg('tpoVp.overlay'),
    vpFlip: cfg('tpoVp.flipSide'),
    vpStickRight: cfg('tpoVp.stickRight'),
    vpOpacity: cfg('tpoVp.opacity'),
    vpType: cfg('tpoVp.type'),
    vpVaHollow: cfg('tpoVp.vaHollow'),
    vpVaColor: cfg('tpoVp.vaHollowColor'),
    vpOutsideVaHollow: cfg('tpoVp.outsideVaHollow'),
    vpOutsideColor: cfg('tpoVp.outsideVaHollowColor'),
    vpShowPoc: cfg('tpoVp.showPoc'),
    vpPocColor: cfg('tpoVp.pocColor'),
    vpTextType: cfg('tpoVp.textType'),
    vpAutoFont: cfg('tpoVp.autoFontSize'),
    vpOverrideTextColor: cfg('tpoVp.overrideTextColor'),
    vpTextColor: cfg('tpoVp.textColor'),
    vpShortNumbers: cfg('tpoVp.shortNumbers'),
    vpTextOpposite: cfg('tpoVp.textOppositeSide'),
    vpDeltaOverlay: cfg('tpoVp.deltaOverlay'),
    vpDeltaOverlayType: cfg('tpoVp.deltaOverlayType'),
    vpDeltaNeg: cfg('tpoVp.deltaOverlayNeg'),
    vpDeltaPos: cfg('tpoVp.deltaOverlayPos'),
    vpFadeOverlay: cfg('tpoVp.fadeOverlay'),
    vpMaxWidth: cfg('tpoVp.maxWidth'),

    mp: mpConfig(cfg, 'tpoMp'),
    mp2: mpConfig(cfg, 'tpoMp2'),
  };
}
