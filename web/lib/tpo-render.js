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

import { PALETTE, short, full } from './draw.js';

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

/** Fading turns a row's weight into an alpha, by the chosen algorithm. */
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

function drawStats(ctx, s, x, y, cfg, font) {
  if (!cfg.show) return 0;
  const blocks = [
    [cfg.b1Prefix, cfg.b1Type, cfg.b1Override && cfg.b1Color],
    [cfg.b2Prefix, cfg.b2Type, cfg.b2Override && cfg.b2Color],
    [cfg.b3Prefix, cfg.b3Type, cfg.b3Override && cfg.b3Color],
    [cfg.b4Prefix, cfg.b4Type, cfg.b4Override && cfg.b4Color],
  ];
  ctx.font = `${cfg.fontSize}px ${font}`;
  ctx.textAlign = 'left';
  ctx.globalAlpha = cfg.opacity / 100;
  let cursor = y;
  for (const [prefix, type, override] of blocks) {
    const val = statValue(type, s, cfg);
    if (val == null) continue;
    ctx.fillStyle = override || PALETTE.inkDim;
    ctx.fillText(`${prefix || ''}${prefix ? ' ' : ''}${val}`, x, cursor);
    cursor += cfg.fontSize + 2;
  }
  ctx.globalAlpha = 1;
  return cursor - y;
}

/**
 * One session's profile.
 *
 * @param {object} s     analysed session from profile.js
 * @param {object} geom  { yOf, barX, barW, barsW, tick, clipTop, clipBottom }
 * @param {object} cfg   flattened TPO settings
 */
function drawSession(ctx, s, geom, cfg, font, sessionColor, nextX) {
  const { yOf } = geom;
  const rowTick = s.rowTick;
  const x0 = Math.max(0, geom.barX(s.firstIndex) - geom.barW / 2) + cfg.leftPadding;
  const room = Math.max(20, (nextX ?? geom.barsW) - x0 - 4);

  const rowH = Math.max(1, yOf(s.rows[0].price) - yOf(s.rows[0].price + rowTick));
  // letters are sized from the row height, then the column width follows the ratio pair
  const fontSize = Math.max(3, Math.min(16, rowH / cfg.letterHeightRatio));
  const cellW = Math.max(2, fontSize * cfg.letterWidthRatio * cfg.widthMultiplier);
  const showLetters = cfg.showLetters && fontSize >= cfg.minFontForLetters && rowH >= 4;
  const maxCols = Math.max(1, Math.floor(room / cellW));
  const profileW = Math.min(room, s.maxCount * cellW);

  const inVa = (p) => Number.isFinite(s.vah) && p <= s.vah && p >= s.val;
  const heatT = (r) => (cfg.continuousHeatMap ? r.count / s.maxCount : r.total / s.maxTotal);

  /* Which period each letter belongs to, so a colouring can ask a question about the PERIOD
     rather than about the price row. Built once per session; a lookup per block would be a map
     rebuild inside the row loop. */
  const dirOf = new Map();
  for (const p of s.periods || []) dirOf.set(p.letter, p.close >= p.open ? 1 : -1);

  /* The five colour modes, in the reference's own words.
   *
   * Two of them - Candle Up/Down and Delta Per Price - colour each BLOCK rather than each row,
   * because the question they ask is per-column: "did the period that put a letter here close
   * up", and "was this price bought or sold". They are the reason the row can no longer be drawn
   * as one wide rectangle. */
  const perBlock = cfg.colorMode === 'TPO Candle Up/Down' || cfg.colorMode === 'TPO Delta Per Price';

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
    const right = cfg.vaFillUntilNext ? (nextX ?? geom.barsW) : x0 + profileW;
    ctx.fillRect(x0, yTop, right - x0, Math.max(1, yBot - yTop));
  }

  /* ---- initial balance area ---- */
  if (cfg.ibShow && s.ib && cfg.ibArea) {
    const yTop = yOf(s.ib.high);
    const yBot = yOf(s.ib.low);
    ctx.fillStyle = withAlpha(cfg.ibColor, 0.12);
    const right = cfg.ibFillUntilNext ? (nextX ?? geom.barsW) : x0 + profileW;
    ctx.fillRect(x0, yTop, right - x0, Math.max(1, yBot - yTop));
  }

  /* ---- the profile itself ---- */
  ctx.textAlign = 'left';
  ctx.font = `${fontSize}px ${font}`;
  const gap = cfg.expandBlocks ? Math.max(0.5, cellW * 0.12) : 0;
  const letterGap = cfg.expandLetters ? Math.max(0.5, cellW * 0.1) : 0;

  for (const r of s.rows) {
    const yTop = yOf(r.price + rowTick);
    const h = Math.max(1, yOf(r.price) - yTop);
    if (yTop + h < geom.clipTop || yTop > geom.clipBottom) continue;

    const cols = Math.min(r.count, maxCols);
    const alpha = (cfg.profileOpacity / 100) * fadeAlpha(r.total / s.maxTotal, cfg);

    if (showLetters) {
      ctx.globalAlpha = cfg.letterOpacity / 100;
      ctx.fillStyle = letterColor(r);
      for (let i = 0; i < cols; i++) {
        ctx.fillText(r.letters[i], x0 + i * (cellW + letterGap) + 1, yTop + h - Math.max(0, (h - fontSize) / 2));
      }
    } else if (cfg.colorMode !== 'None') {
      ctx.globalAlpha = alpha;
      if (perBlock || gap) {
        /* One rectangle per block. Necessary when the colour varies along the row, and when the
           blocks are expanded apart; otherwise the whole row goes down as a single rectangle,
           which is both faster and free of the hairline seams a run of adjacent rects leaves. */
        for (let i = 0; i < cols; i++) {
          ctx.fillStyle = blockColor(r, r.letters[i]);
          ctx.fillRect(x0 + i * (cellW + gap), yTop + 0.5, cellW, h - 1);
        }
      } else {
        ctx.fillStyle = blockColor(r, r.letters[0]);
        ctx.fillRect(x0, yTop + 0.5, cols * cellW, h - 1);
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
  const naked = cfg.raysNakedToAxis ? geom.barsW : (nextX ?? geom.barsW);

  /* ---- value area lines ---- */
  if (cfg.showVa && cfg.showVaLines && Number.isFinite(s.vah)) {
    const to = cfg.vaNakedExtend ? naked : right;
    hline(ctx, x0, to, yOf(s.vah + rowTick), cfg.vaLineColor, cfg.vaLineWidth, [4, 3]);
    hline(ctx, x0, to, yOf(s.val), cfg.vaLineColor, cfg.vaLineWidth, [4, 3]);
    if (cfg.showVaRangeText) {
      rangeLabel(ctx, right + 4, yOf(s.vah + rowTick) + 3,
        `VA ${full(s.stats.vaRange, s.stats.vaRange >= 100 ? 0 : 2)}`, cfg.vaLineColor, cfg.fontRangeText, font);
    }
  }

  /* ---- time POC ---- */
  if (cfg.timePoc || cfg.timePocRay) {
    const y = yOf(s.poc + rowTick / 2);
    const w = cfg.timePocRayAutoWidth ? Math.max(1, Math.round(box.rowH / 3)) : cfg.timePocRayWidth;
    if (cfg.timePocRay) hline(ctx, x0, naked, y, cfg.timePocColor, w, null);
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
    if (cfg.volumePocRay) hline(ctx, x0, naked, y, cfg.volumePocColor, w, null);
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
    const to = cfg.ibNakedExtend ? naked : right;
    if (cfg.ibLines) {
      hline(ctx, x0, to, yOf(s.ib.high), cfg.ibColor, 1, [5, 4]);
      hline(ctx, x0, to, yOf(s.ib.low), cfg.ibColor, 1, [5, 4]);
    }
    if (cfg.ibRangeText) {
      rangeLabel(ctx, right + 4, yOf(s.ib.high) - 2,
        `IB ${full(s.stats.ibRange, s.stats.ibRange >= 100 ? 0 : 2)}`, cfg.ibColor, cfg.fontRangeText, font);
    }
  }
}

/** Structure marks: single prints, buy and sell tails, poor highs and lows. */
function drawSessionStructure(ctx, s, geom, cfg, font, box, nextX) {
  const { yOf } = geom;
  const { x0, profileW } = box;
  const rowTick = s.rowTick;
  const naked = nextX ?? geom.barsW;

  const band = (lo, hi, colour, autoWidth, extend, label, textOn, textColor, textSize) => {
    const yTop = yOf(hi + rowTick);
    const yBot = yOf(lo);
    const w = extend ? naked - x0 : (autoWidth ? profileW : Math.min(profileW, 40));
    ctx.fillStyle = withAlpha(colour, 0.2);
    ctx.fillRect(x0, yTop, Math.max(2, w), Math.max(1, yBot - yTop));
    ctx.strokeStyle = withAlpha(colour, 0.8);
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, yTop + 0.5, Math.max(2, w) - 1, Math.max(1, yBot - yTop) - 1);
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
    const to = cfg.phNakedExtend ? naked : x0 + (cfg.phAutoWidth ? profileW : 40);
    hline(ctx, x0, to, y, cfg.poorHighColor, 2, [2, 2]);
    if (cfg.phRange) {
      rangeLabel(ctx, to + 4, y + 3,
        `${cfg.phPrefix} ${full(s.poorHigh.price + rowTick, s.poorHigh.price >= 1000 ? 0 : 2)}`,
        cfg.phRangeColor, cfg.phRangeTextSize, font);
    }
  }

  if (cfg.poorLow && s.poorLow) {
    const y = yOf(s.poorLow.price);
    const to = cfg.plNakedExtend ? naked : x0 + (cfg.plAutoWidth ? profileW : 40);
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
      const val = cfg.vpTextType === 'Delta' ? r.delta
        : cfg.vpTextType === 'Delta %' ? Math.round((r.delta / Math.max(1, r.total)) * 100)
          : cfg.vpTextType === 'Trades' ? r.trades
            : r.total;
      const label = cfg.vpTextType === 'Delta %' ? `${val}%`
        : cfg.vpShortNumbers ? short(val) : full(val, 0);
      ctx.font = `${cfg.vpAutoFont ? Math.max(6, Math.min(11, h - 2)) : 10}px ${font}`;
      ctx.fillStyle = cfg.vpOverrideTextColor ? cfg.vpTextColor : PALETTE.inkDim;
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
    ctx.fillRect(box.x0, Math.round(yOf(open)) - 0.5, Math.min(box.profileW, 14), 1.5);
  }
  if (cfg.closeArrowCluster && cfg.closeArrow) {
    ctx.fillStyle = withAlpha(cfg.closeArrowColor, 0.5);
    ctx.fillRect(right - Math.min(box.profileW, 14), Math.round(yOf(close)) - 0.5, Math.min(box.profileW, 14), 1.5);
  }

  if (cfg.showProfileCandle) {
    const high = s.stats.high;
    const low = s.stats.low;
    const x = Math.min(right + 8, (nextX ?? geom.barsW) - 4);
    const w = 5;
    ctx.strokeStyle = cfg.profileCandleColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, yOf(high));
    ctx.lineTo(Math.round(x) + 0.5, yOf(low));
    ctx.stroke();
    const yo = yOf(open);
    const yc = yOf(close);
    ctx.fillStyle = withAlpha(cfg.profileCandleColor, 0.55);
    ctx.fillRect(Math.round(x - w / 2), Math.min(yo, yc), w, Math.max(1, Math.abs(yc - yo)));
  }
}

/**
 * Draw every visible session.
 *
 * @param {object} model  profile.js tpo() output
 * @param {object} geom   { yOf, barX, barW, barsW, tick, clipTop, clipBottom }
 * @param {object} cfg    the flattened TPO settings, built in app.js
 */
export function drawTpoSessions(ctx, model, geom, cfg) {
  if (!model || !model.sessions || !model.sessions.length) return;
  resetLabelDodge();
  const font = cfg.font || PALETTE.mono;
  /* "Look-Back sessions for naked POC / IB / VA": naked levels extend forward from OLD sessions,
     so without a bound every session on screen sprays rays across the chart. Only the most recent
     N sessions keep theirs; older ones still draw their profile. */
  const sessions = model.sessions;
  const nakedFrom = Math.max(0, sessions.length - Math.max(1, cfg.lookBackSessions));

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (!s.rows.length) continue;
    const next = sessions[i + 1];
    const nextX = next ? Math.max(0, geom.barX(next.firstIndex) - geom.barW / 2) : geom.barsW;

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

    const box = drawSession(ctx, s, geom, scfg, font, sessionColor, nextX);
    drawSessionVolumeProfile(ctx, s, geom, scfg, font, box, nextX);
    drawSessionLevels(ctx, s, geom, scfg, font, box, nextX);
    drawSessionStructure(ctx, s, geom, scfg, font, box, nextX);
    drawSessionMarks(ctx, s, geom, cfg, box, nextX);

    if (cfg.showSessionNames) {
      ctx.font = `${cfg.fontInfoLabels}px ${font}`;
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.textAlign = 'left';
      ctx.fillText(new Date(s.key).toISOString().slice(0, 10), box.x0, geom.clipTop + cfg.fontInfoLabels + 2);
    }

    /* The two strips sit in different places, as the reference documents: MP statistics under the
       profile's low, MP statistics 2 at the top on the right-hand side of the TPO. Two strips in
       one corner would just read as eight lines of numbers. */
    const yBottom = Math.min(geom.clipBottom - 4, geom.yOf(s.stats.low) + cfg.fontInfoLabels + 6);
    drawStats(ctx, s, box.x0, yBottom, { ...cfg.mp, fontSize: cfg.fontInfoLabels }, font);

    const yTop = Math.max(geom.clipTop + cfg.fontInfoLabels + 2, geom.yOf(s.stats.high) - 4);
    drawStats(ctx, s, box.x0 + box.profileW + 6, yTop, { ...cfg.mp2, fontSize: cfg.fontInfoLabels }, font);
  }

  /* Multiplier badges the reference shows so you never misread the grid you are looking at. */
  ctx.font = `${cfg.fontInfoLabels}px ${font}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.textAlign = 'left';
  const badges = [];
  if (cfg.showTicksMultTop) badges.push(`TPO tick x${cfg.ticksPerBarMult}`);
  if (cfg.showWidthMultChart) badges.push(`width x${cfg.widthMultiplier}`);
  /* Below the overlay legend, which owns the top-left column. Printing both at clipTop put the
     badge line straight through the first legend row. */
  // past the CPL gutter, not at the canvas edge, or the badge prints over that column
  if (badges.length) {
    ctx.fillText(badges.join('   '), (geom.left || 0) + 4,
      geom.clipTop + (geom.legendH || 0) + cfg.fontInfoLabels + 2);
  }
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
