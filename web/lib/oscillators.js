/* Classic indicators: moving averages on the price pane, RSI and MACD in panes of their own.
 *
 * These are the lines every terminal ships and this one did not - the first thing a TradingView
 * hand reaches for and the first gap they notice. The maths is textbook on purpose: EMA seeded
 * with the SMA of the first window, RSI by Wilder's smoothing, MACD as the difference of two EMAs
 * with an EMA signal - matching the reference implementations digit for digit is the whole value,
 * because a "close enough" RSI is worse than none.
 *
 * Every series is computed over the WHOLE loaded window and sliced for display, the same contract
 * as CVD and the anchored VWAP: an oscillator whose warm-up restarts at the viewport edge shows
 * different values for the same bar depending on where you happen to be looking.
 */

import { PALETTE, short, strokeLonePoint } from './draw.js';
import { paneFrame } from './panes.js';

const closes = (bars) => bars.map((b) => b.close);

/** Simple moving average. Null until the window is full - a padded fake start is a lie drawn early. */
/* THE DEVICE GRID.
 *
 * These panes are horizontal rules, filled bands and a row of histogram bars - every one of them
 * an axis-aligned mark with an exact answer at a given device ratio, and every one of them drawn
 * at whatever fraction of a pixel it landed on. "+0.5" is a hairline only at a ratio of exactly
 * one, and 125% or 150% is what Windows display scaling actually hands you. Same still-frame flag
 * the bars use, so nothing hardens mid-pan.
 */
function oscGrid(geom) {
  const dpr = geom && geom.crisp !== false && geom.dpr > 0 ? geom.dpr : 0;
  return {
    dpr,
    snap: (v) => (dpr > 0 ? Math.round(v * dpr) / dpr : v),
    one: dpr > 0 ? 1 / dpr : 1,
    rule: (v, w = 1) => {
      if (!(dpr > 0)) return { pos: Math.round(v) + (Math.round(w) % 2 ? 0.5 : 0), width: w };
      const wd = Math.max(1, Math.round(w * dpr));
      return { pos: (Math.round(v * dpr - wd / 2) + wd / 2) / dpr, width: wd / dpr };
    },
  };
}

export function sma(values, len) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= len) sum -= values[i - len];
    if (i >= len - 1) out[i] = sum / len;
  }
  return out;
}

/** Exponential moving average, seeded with the first window's SMA as the references seed it. */
export function ema(values, len) {
  const out = new Array(values.length).fill(null);
  const k = 2 / (len + 1);
  let seed = 0;
  let prev = null;
  for (let i = 0; i < values.length; i++) {
    if (i < len - 1) { seed += values[i]; continue; }
    if (i === len - 1) { prev = (seed + values[i]) / len; }
    else prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Weighted moving average: linear weights, newest heaviest. */
export function wma(values, len) {
  const out = new Array(values.length).fill(null);
  const denom = (len * (len + 1)) / 2;
  for (let i = len - 1; i < values.length; i++) {
    let s = 0;
    for (let j = 0; j < len; j++) s += values[i - j] * (len - j);
    out[i] = s / denom;
  }
  return out;
}

export function maSeries(bars, type, len) {
  const v = closes(bars);
  if (type === 'SMA') return sma(v, len);
  if (type === 'WMA') return wma(v, len);
  return ema(v, len);
}

/** RSI by Wilder's smoothing - the one every charting package means when it says RSI. */
export function rsiSeries(bars, len) {
  const v = closes(bars);
  const out = new Array(v.length).fill(null);
  if (v.length <= len) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= len; i++) {
    const d = v[i] - v[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= len;
  loss /= len;
  out[len] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = len + 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    gain = (gain * (len - 1) + Math.max(0, d)) / len;
    loss = (loss * (len - 1) + Math.max(0, -d)) / len;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

/** MACD: EMA(fast) - EMA(slow), an EMA(signal) of that, and the histogram between them. */
export function macdSeries(bars, fast, slow, signal) {
  const v = closes(bars);
  const ef = ema(v, fast);
  const es = ema(v, slow);
  const macd = v.map((_, i) => (ef[i] != null && es[i] != null ? ef[i] - es[i] : null));
  // the signal EMA runs over the macd line from its first real value
  const start = macd.findIndex((x) => x != null);
  const sig = new Array(v.length).fill(null);
  if (start >= 0) {
    const tail = ema(macd.slice(start), signal);
    for (let i = 0; i < tail.length; i++) sig[start + i] = tail[i];
  }
  const hist = macd.map((m, i) => (m != null && sig[i] != null ? m - sig[i] : null));
  return { macd, signal: sig, hist };
}

/** Bollinger Bands: an SMA basis with population-standard-deviation bands, which is the variant
 * TradingView computes - sample stdev gives visibly wider bands and endless "your numbers are
 * wrong" reports. */
export function bollingerSeries(bars, len, mult) {
  const v = closes(bars);
  const basis = sma(v, len);
  const upper = new Array(v.length).fill(null);
  const lower = new Array(v.length).fill(null);
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < v.length; i++) {
    sum += v[i];
    sumSq += v[i] * v[i];
    if (i >= len) {
      sum -= v[i - len];
      sumSq -= v[i - len] * v[i - len];
    }
    if (i >= len - 1 && basis[i] != null) {
      const mean = sum / len;
      const sd = Math.sqrt(Math.max(0, sumSq / len - mean * mean));
      upper[i] = mean + mult * sd;
      lower[i] = mean - mult * sd;
    }
  }
  return { basis, upper, lower };
}

/** Stochastic %K / %D over the bars' own highs and lows - closes alone miss the point of it. */
export function stochSeries(bars, kLen, kSmooth, dLen) {
  const raw = new Array(bars.length).fill(null);
  for (let i = kLen - 1; i < bars.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - kLen + 1; j <= i; j++) {
      if (bars[j].high > hi) hi = bars[j].high;
      if (bars[j].low < lo) lo = bars[j].low;
    }
    raw[i] = hi === lo ? 50 : ((bars[i].close - lo) / (hi - lo)) * 100;
  }
  const smooth = (arr, n) => {
    if (n <= 1) return arr;
    const out = new Array(arr.length).fill(null);
    for (let i = 0; i < arr.length; i++) {
      let s = 0;
      let c = 0;
      for (let j = Math.max(0, i - n + 1); j <= i; j++) {
        if (arr[j] != null) { s += arr[j]; c++; }
      }
      if (c === n) out[i] = s / c;
    }
    return out;
  };
  const k = smooth(raw, kSmooth);
  const d = smooth(k, dLen);
  return { k, d };
}

/* ------------------------------------------------------------------ panes */

function line(ctx, series, geom, inner, lo, hi, color, width) {
  const { barX, barW } = geom;
  const span = hi - lo || 1;
  const yOf = (v) => inner.y + inner.h - ((v - lo) / span) * inner.h;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  let pen = false;
  let pts = 0;
  let lx = 0;
  let ly = 0;
  for (let i = 0; i < series.length; i++) {
    const v = series[i];
    if (v == null || !Number.isFinite(v)) { pen = false; continue; }
    const x = barX(i);
    if (pen) ctx.lineTo(x, yOf(v));
    else ctx.moveTo(x, yOf(v));
    pen = true;
    pts++;
    lx = x;
    ly = yOf(v);
  }
  ctx.stroke();
  /* One finite value in the window strokes nothing (lone moveTo) - the RSI/MACD/Stoch
     flavour of the coarse-tick vanish the owner caught on CVD and OI (21z.48). */
  if (pts === 1) strokeLonePoint(ctx, lx, ly, Math.max(24, Math.min(barW * 0.6, 90)));
  return yOf;
}

export function drawRsi(ctx, pane, bars, geom, cfg, series) {
  const og = oscGrid(geom);
  const last = series.length ? series[series.length - 1] : null;
  paneFrame(ctx, pane, geom, `RSI ${cfg.length}`,
    cfg.showLastValue && last != null ? last.toFixed(1) : '');
  const inner = { y: pane.y + 16, h: pane.h - 20 };
  if (inner.h < 8) return;

  /* A fixed 0..100 scale, because that is what makes the levels MEAN something: an RSI pane that
     rescales to its own extremes turns 70 into "wherever the top happens to be". */
  const span = 100;
  const yOf = (v) => inner.y + inner.h - (v / span) * inner.h;

  if (cfg.fillZone) {
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = cfg.lineColor;
    /* The band between the two levels: both edges, so it is a whole number of device pixels
       tall and shares its boundary exactly with the rules drawn on it. */
    const bTop = og.snap(yOf(cfg.levelHigh));
    ctx.fillRect(0, bTop, geom.plotW, Math.max(og.one, og.snap(yOf(cfg.levelLow)) - bTop));
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  for (const lv of [cfg.levelHigh, 50, cfg.levelLow]) {
    const lr = og.rule(yOf(lv), 1);
    ctx.lineWidth = lr.width;
    ctx.moveTo(0, lr.pos);
    ctx.lineTo(geom.plotW, lr.pos);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  line(ctx, series, geom, inner, 0, 100, cfg.lineColor, cfg.lineWidth);

  ctx.fillStyle = PALETTE.inkFaint;
  ctx.font = `9px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  ctx.fillText(String(cfg.levelHigh), og.snap(geom.plotW - 18), og.snap(yOf(cfg.levelHigh) - 2));
  ctx.fillText(String(cfg.levelLow), og.snap(geom.plotW - 18), og.snap(yOf(cfg.levelLow) + 9));
}

export function drawStoch(ctx, pane, bars, geom, cfg, series) {
  const og = oscGrid(geom);
  const last = series.k.length ? series.k[series.k.length - 1] : null;
  paneFrame(ctx, pane, geom, `Stoch ${cfg.kLen} ${cfg.kSmooth} ${cfg.dLen}`,
    cfg.showLastValue && last != null ? last.toFixed(1) : '');
  const inner = { y: pane.y + 16, h: pane.h - 20 };
  if (inner.h < 8) return;

  // fixed 0..100, for the same reason RSI is: the levels ARE the scale
  const yOf = (v) => inner.y + inner.h - (v / 100) * inner.h;
  if (cfg.fillZone) {
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = cfg.kColor;
    /* The band between the two levels: both edges, so it is a whole number of device pixels
       tall and shares its boundary exactly with the rules drawn on it. */
    const bTop = og.snap(yOf(cfg.levelHigh));
    ctx.fillRect(0, bTop, geom.plotW, Math.max(og.one, og.snap(yOf(cfg.levelLow)) - bTop));
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  for (const lv of [cfg.levelHigh, cfg.levelLow]) {
    const lr = og.rule(yOf(lv), 1);
    ctx.lineWidth = lr.width;
    ctx.moveTo(0, lr.pos);
    ctx.lineTo(geom.plotW, lr.pos);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  line(ctx, series.d, geom, inner, 0, 100, cfg.dColor, cfg.lineWidth);
  line(ctx, series.k, geom, inner, 0, 100, cfg.kColor, cfg.lineWidth);

  ctx.fillStyle = PALETTE.inkFaint;
  ctx.font = `9px ${PALETTE.mono}`;
  ctx.textAlign = 'left';
  ctx.fillText(String(cfg.levelHigh), og.snap(geom.plotW - 18), og.snap(yOf(cfg.levelHigh) - 2));
  ctx.fillText(String(cfg.levelLow), og.snap(geom.plotW - 18), og.snap(yOf(cfg.levelLow) + 9));
}

export function drawMacd(ctx, pane, bars, geom, cfg, series) {
  const og = oscGrid(geom);
  const lastM = series.macd.length ? series.macd[series.macd.length - 1] : null;
  paneFrame(ctx, pane, geom, `MACD ${cfg.fast} ${cfg.slow} ${cfg.signal}`,
    cfg.showLastValue && lastM != null ? short(lastM) : '');
  const inner = { y: pane.y + 16, h: pane.h - 20 };
  if (inner.h < 8) return;

  let lo = Infinity;
  let hi = -Infinity;
  const eat = (arr) => { for (const v of arr) if (v != null && Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
  eat(series.macd); eat(series.signal); if (cfg.histogram) eat(series.hist);
  if (!Number.isFinite(lo)) return;
  // the zero line belongs ON SCREEN: a MACD pane scaled to one side reads as a trend that never ends
  lo = Math.min(lo, 0); hi = Math.max(hi, 0);
  const span = hi - lo || 1;
  const yOf = (v) => inner.y + inner.h - ((v - lo) / span) * inner.h;

  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const zr = og.rule(yOf(0), 1);
  ctx.lineWidth = zr.width;
  ctx.moveTo(0, zr.pos);
  ctx.lineTo(geom.plotW, zr.pos);
  ctx.stroke();

  if (cfg.histogram) {
    const bw = Math.max(1, geom.barW - Math.min(2, geom.barW * 0.2));
    for (let i = 0; i < series.hist.length; i++) {
      const h = series.hist[i];
      if (h == null || !Number.isFinite(h)) continue;
      /* Rising and falling, not just positive and negative: the reference greys a shrinking bar
         because the TURN is the information, and two flat colours hide it. */
      const prev = i > 0 ? series.hist[i - 1] : null;
      const rising = prev == null || Math.abs(h) >= Math.abs(prev);
      ctx.globalAlpha = rising ? 0.85 : 0.4;
      ctx.fillStyle = h >= 0 ? cfg.upColor : cfg.downColor;
      const y0 = yOf(0);
      const y1 = yOf(h);
      /* A row of identical histogram bars is the place a half-pixel edge shows most: neighbours
         come out visibly fatter and thinner than each other for no reason in the data. */
      const hx = og.snap(geom.barX(i) - bw / 2);
      const hy = og.snap(Math.min(y0, y1));
      ctx.fillRect(hx, hy, Math.max(og.one, og.snap(geom.barX(i) + bw / 2) - hx),
        Math.max(og.one, og.snap(Math.max(y0, y1)) - hy));
    }
    ctx.globalAlpha = 1;
  }
  line(ctx, series.macd, geom, inner, lo, hi, cfg.macdColor, cfg.lineWidth);
  line(ctx, series.signal, geom, inner, lo, hi, cfg.signalColor, cfg.lineWidth);
}
