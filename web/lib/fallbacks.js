/* Fallback indicator maths.
 *
 * The richer implementations live in indicators.js / levels.js / profile.js. These exist so that
 * no control in the settings tree is ever dead: if one of those modules is missing or throws, the
 * feature still draws something correct rather than silently doing nothing.
 *
 * Same contracts as the real modules, so app.js can use either interchangeably.
 */

import { maxOf, minOf } from './extent.js';
import { sessionPeriodStartOf } from './session-time.js';

/** Merge many bars' cells into one price-level map. */
export function aggregateCells(bars) {
  const map = new Map();
  for (const b of bars) {
    for (const c of b.cells) {
      let e = map.get(c.price);
      if (!e) {
        e = { price: c.price, bidVol: 0, askVol: 0, delta: 0, trades: 0 };
        map.set(c.price, e);
      }
      e.bidVol += c.bidVol;
      e.askVol += c.askVol;
      e.trades += c.trades;
    }
  }
  const rows = [...map.values()].sort((a, b) => b.price - a.price);
  for (const r of rows) {
    r.delta = r.askVol - r.bidVol;
    r.total = r.bidVol + r.askVol;
  }
  return rows;
}

/**
 * Value area by Exocharts' documented rule: start at the POC row and repeatedly absorb the LARGER
 * of the two neighbouring rows until `pct` of total volume is covered.
 */
export function valueAreaOf(rows, pct) {
  if (!rows.length) return { poc: NaN, vah: NaN, val: NaN };
  let pocIdx = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i].total > rows[pocIdx].total) pocIdx = i;
  const total = rows.reduce((s, r) => s + r.total, 0);
  const target = total * pct;
  let lo = pocIdx;
  let hi = pocIdx;
  let acc = rows[pocIdx].total;
  while (acc < target && (lo > 0 || hi < rows.length - 1)) {
    const up = lo > 0 ? rows[lo - 1].total : -1;
    const dn = hi < rows.length - 1 ? rows[hi + 1].total : -1;
    if (up < 0 && dn < 0) break;
    if (up >= dn) { lo--; acc += up; } else { hi++; acc += dn; }
  }
  return { poc: rows[pocIdx].price, vah: rows[lo].price, val: rows[hi].price };
}

export function volumeProfile(bars, opts = {}) {
  const rows = aggregateCells(bars);
  const { poc, vah, val } = valueAreaOf(rows, opts.valueAreaPct ?? 0.68);
  return {
    rows,
    poc,
    vah,
    val,
    maxTotal: rows.reduce((m, r) => Math.max(m, r.total), 1),
    totalVolume: rows.reduce((s, r) => s + r.total, 0),
  };
}

/**
 * VWAP from the bar's own price-level cells rather than its close, which is what makes it a true
 * volume-weighted price. Bands are standard deviations of price around the running VWAP.
 */
export function vwap(bars, opts = {}) {
  const tick = opts.tickSize ?? 1;
  const [m1, m2, m3] = opts.mult ?? [1, 2, 3];
  const anchor = opts.anchor ?? 'utc-day';
  /* THE SESSION ANCHOR HAS TO MOVE THE BOUNDARY, or it is not an anchor.
   *
   * "Session", "UTC+00" and "Chart day" all mapped to the same utc-day bucket, so three options in
   * the list produced one identical line - a control that moves and changes nothing, which is
   * worse than an absent one because it teaches you the setting does not matter. A session anchor
   * means the day is cut where THAT session starts.
   *
   * `opts.session` is the preset name and is passed ONLY for the Session anchor; every other mode
   * is a calendar one and must stay on the calendar, or choosing a session would silently move a
   * UTC VWAP. Absent, this buckets on UTC midnight exactly as it always did. */
  const session = opts.session;

  const bucket = (ts) => {
    if (anchor === 'full' || anchor === 'visible') return 0;
    const mode = anchor === 'utc-week' ? 'Week' : anchor === 'utc-month' ? 'Month' : 'Session';
    return sessionPeriodStartOf(session, ts, mode);
  };

  const out = [];
  let key = null;
  let pv = 0;
  let vol = 0;
  let pv2 = 0;
  let last = null;

  for (const b of bars) {
    const k = bucket(b.timeStart);
    let reset = false;
    if (k !== key) {
      key = k;
      pv = 0;
      vol = 0;
      pv2 = 0;
      reset = true;
      last = null;
    }
    for (const c of b.cells) {
      const p = c.price + tick / 2;
      const v = c.bidVol + c.askVol;
      pv += p * v;
      pv2 += p * p * v;
      vol += v;
    }
    if (vol <= 0) {
      /* A BAR THAT TRADED NOTHING DOES NOT BREAK THE LINE.
       *
       * This pushed null, and null lifts the renderer's pen - so every quiet bar punched a hole
       * in the VWAP and the line arrived in pieces. That is not what a zero-volume bar means: a
       * volume-weighted average with no new volume is unchanged, so the honest value is the one
       * it already had. Only a bucket that has not traded AT ALL yet has no value to show, and
       * that is the one case still left blank. */
      out.push(last ? { ...last, reset } : null);
      continue;
    }
    const mean = pv / vol;
    const variance = Math.max(0, pv2 / vol - mean * mean);
    const sd = Math.sqrt(variance);
    last = {
      /* Marks the first bar of a new anchor bucket, so the renderer can LIFT THE PEN. Drawn as
         one polyline, yesterday's close-of-VWAP connected to today's open with a steep joining
         stroke - which reads as one all-time line and is exactly the "it only shows today's"
         report: the daily resets were computed and then drawn over. */
      reset,
      vwap: mean,
      upper1: mean + m1 * sd, lower1: mean - m1 * sd,
      upper2: mean + m2 * sd, lower2: mean - m2 * sd,
      upper3: mean + m3 * sd, lower3: mean - m3 * sd,
    };
    out.push(last);
  }
  return out;
}

/** Developing and previous day/week levels: open, high, low, EQ, POC, VAH, VAL. */
export function periodLevels(bars, opts = {}) {
  if (!bars.length) return [];
  /* 0.60, the reference terminal's - see settings-exo.js `vaPercent`. */
  const pct = opts.valueAreaPct ?? 0.60;
  const out = [];

  const dayKey = (ts) => {
    const d = new Date(ts);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  const weekKey = (ts) => {
    const d = new Date(ts);
    const day = (d.getUTCDay() + 6) % 7;
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  };

  for (const [kind, keyOf, prefix] of [['day', dayKey, 'd'], ['week', weekKey, 'w']]) {
    const groups = new Map();
    for (const b of bars) {
      const k = keyOf(b.timeStart);
      const g = groups.get(k);
      if (g) g.push(b);
      else groups.set(k, [b]);
    }
    const keys = [...groups.keys()].sort((a, b) => a - b);
    const emit = (k, tag) => {
      const g = groups.get(k);
      if (!g || !g.length) return;
      const rows = aggregateCells(g);
      const { poc, vah, val } = valueAreaOf(rows, pct);
      const high = maxOf(g, (b) => b.high);
      const low = minOf(g, (b) => b.low);
      out.push(
        { id: `${tag}Open`, label: `${tag}Open`, price: g[0].open, kind, period: k },
        { id: `${tag}High`, label: `${tag}High`, price: high, kind, period: k },
        { id: `${tag}Low`, label: `${tag}Low`, price: low, kind, period: k },
        { id: `${tag}EQ`, label: `${tag}EQ`, price: (high + low) / 2, kind, period: k },
        { id: `${tag}POC`, label: `${tag}POC`, price: poc, kind, period: k },
        { id: `${tag}VAH`, label: `${tag}VAH`, price: vah, kind, period: k },
        { id: `${tag}VAL`, label: `${tag}VAL`, price: val, kind, period: k },
      );
    };
    emit(keys[keys.length - 1], prefix);
    if (keys.length > 1) emit(keys[keys.length - 2], `p${prefix}`);
  }
  return out.filter((l) => Number.isFinite(l.price));
}

/**
 * Diagonal imbalance and consecutive stacks.
 * Cells are sorted high -> low, so the ask at index i is compared against the bid at index i+1,
 * which is one tick LOWER. Reversing that is the classic silent bug here.
 */
export function stackedImbalances(bar, opts = {}) {
  const ratio = opts.ratio ?? 2.5;
  const minStack = opts.minStack ?? 3;
  const ignoreZeros = opts.ignoreZeros ?? false;
  const minVol = opts.minVol ?? 1;
  const c = bar.cells;
  const buy = new Set();
  const sell = new Set();

  for (let i = 0; i < c.length - 1; i++) {
    const ask = c[i].askVol;
    const bid = c[i + 1].bidVol;
    if (ask >= minVol && (bid === 0 ? !ignoreZeros : ask >= ratio * bid)) buy.add(i);
    if (bid >= minVol && (ask === 0 ? !ignoreZeros : bid >= ratio * ask)) sell.add(i + 1);
  }

  const stacks = [];
  for (const [side, set] of [['buy', buy], ['sell', sell]]) {
    const idx = [...set].sort((a, b) => a - b);
    let run = [];
    const flush = () => {
      if (run.length >= minStack) {
        stacks.push({ side, fromIndex: run[0], toIndex: run[run.length - 1], count: run.length });
      }
      run = [];
    };
    for (let i = 0; i < idx.length; i++) {
      if (i && idx[i] === idx[i - 1] + 1) run.push(idx[i]);
      else { flush(); run = [idx[i]]; }
    }
    flush();
  }
  return { buy, sell, stacks };
}

/** Delta divergence, the reference's three modes.
 *
 * 'D'      - per-bar: the bar's direction and its delta disagree.
 * 'LH-D'   - swings: price sets a higher high while the delta AT the swing is lower (bearish),
 *            or a lower low while the swing's delta is higher (bullish).
 * 'LH-CVD' - the same swing comparison against the cumulative delta line - the classic CVD
 *            divergence.
 *
 * A swing is a fractal pivot: the extreme of `loose` bars on each side, so `loose` is the
 * tolerance control - larger reads only the slower, structural swings. `lookback` bounds how
 * far back the previous swing may sit; older pairs are stale structure, not divergence.
 *
 * With `noRepaint` a pivot whose confirming wing still contains the forming bar is not read
 * yet, and in 'D' mode the forming bar itself is skipped - a mark that appears only to vanish
 * teaches the eye to distrust every mark that stays.
 *
 * Returns { perBar, signals }: perBar is 'bull' | 'bear' | null per index (the pane tint),
 * and each signal carries BOTH pivot indices so a renderer can draw the connecting line the
 * reference draws between the swings.
 */
export function deltaDivergence(bars, opts = {}) {
  const mode = opts.mode || 'D';
  const perBar = new Array(bars.length).fill(null);
  const signals = [];
  if (!bars.length) return { perBar, signals };

  if (mode === 'D') {
    const end = opts.noRepaint !== false ? bars.length - 1 : bars.length;
    for (let i = 0; i < end; i++) {
      const b = bars[i];
      if (b.close < b.open && b.delta > 0) perBar[i] = 'bull';
      else if (b.close > b.open && b.delta < 0) perBar[i] = 'bear';
    }
    return { perBar, signals };
  }

  const loose = Math.max(1, Math.round(opts.loose ?? 3));
  const lookback = Math.max(loose * 2 + 1, Math.round(opts.lookback ?? 120));
  const val = mode === 'LH-CVD' ? (i) => bars[i].cvdClose : (i) => bars[i].delta;
  /* A pivot at i needs `loose` closed bars on each side; with noRepaint the right wing must
     not include the forming bar, which costs exactly one more index off the end.

     THE LAST INDEX IS length - loose - 1, NOT length - loose. The wing reaches i + loose, so the
     old bound let the loop ask for bars[length] on its final turn and the pivot test read `.high`
     of undefined. It only bit with repaint ON - the noRepaint branch subtracted the extra one
     that happened to make it safe - so the crash sat behind the second switch of a feature that
     ships off: turn on Delta divergence, turn off Disable repaint, and the draw threw on every
     frame from then on. */
  const last = bars.length - loose - 1 - (opts.noRepaint !== false ? 1 : 0);

  const pivotHigh = (i) => {
    for (let j = i - loose; j <= i + loose; j++) {
      if (j !== i && bars[j].high > bars[i].high) return false;
    }
    return true;
  };
  const pivotLow = (i) => {
    for (let j = i - loose; j <= i + loose; j++) {
      if (j !== i && bars[j].low < bars[i].low) return false;
    }
    return true;
  };

  let prevHigh = null;
  let prevLow = null;
  for (let i = loose; i <= last; i++) {
    if (pivotHigh(i)) {
      if (prevHigh && i - prevHigh.i <= lookback
          && bars[i].high > prevHigh.price && val(i) < prevHigh.v) {
        signals.push({ kind: 'bear', from: prevHigh.i, to: i });
        perBar[i] = 'bear';
      }
      prevHigh = { i, price: bars[i].high, v: val(i) };
    }
    if (pivotLow(i)) {
      if (prevLow && i - prevLow.i <= lookback
          && bars[i].low < prevLow.price && val(i) > prevLow.v) {
        signals.push({ kind: 'bull', from: prevLow.i, to: i });
        perBar[i] = 'bull';
      }
      prevLow = { i, price: bars[i].low, v: val(i) };
    }
  }
  return { perBar, signals };
}

/** Basic TPO: letter occupancy per price level within the session. */
export function tpo(bars, opts = {}) {
  const periodMs = opts.periodMs ?? 30 * 60_000;
  const tick = opts.tickSize ?? 1;
  if (!bars.length) return { rows: [], poc: NaN, vah: NaN, val: NaN, ib: null, singlePrints: [] };

  const letterFor = (n) => (n < 26 ? String.fromCharCode(65 + n) : String.fromCharCode(97 + (n - 26) % 26));
  const start = Math.floor(bars[0].timeStart / periodMs) * periodMs;
  const map = new Map();

  for (const b of bars) {
    const p = Math.floor((b.timeStart - start) / periodMs);
    const letter = letterFor(p);
    for (const c of b.cells) {
      let e = map.get(c.price);
      if (!e) { e = { price: c.price, letters: [], count: 0, total: 0 }; map.set(c.price, e); }
      if (!e.letters.includes(letter)) { e.letters.push(letter); e.count++; }
      e.total += c.bidVol + c.askVol;
    }
  }

  const rows = [...map.values()].sort((a, b) => b.price - a.price);
  if (!rows.length) return { rows, poc: NaN, vah: NaN, val: NaN, ib: null, singlePrints: [] };

  // POC = widest row; ties broken toward the row nearest the profile midpoint
  const mid = (rows[0].price + rows[rows.length - 1].price) / 2;
  let poc = rows[0];
  for (const r of rows) {
    if (r.count > poc.count) poc = r;
    else if (r.count === poc.count && Math.abs(r.price - mid) < Math.abs(poc.price - mid)) poc = r;
  }

  const byCount = rows.map((r) => ({ ...r, total: r.count }));
  const va = valueAreaOf(byCount, opts.valueAreaPct ?? 0.70);

  const ibPeriods = opts.ibCandles ?? 2;
  const ibBars = bars.filter((b) => b.timeStart < start + ibPeriods * periodMs);
  const ib = ibBars.length
    ? { high: maxOf(ibBars, (b) => b.high), low: minOf(ibBars, (b) => b.low) }
    : null;

  // a single print only qualifies with rows above AND below it
  const singlePrints = rows
    .filter((r, i) => r.count === 1 && i > 0 && i < rows.length - 1)
    .map((r) => r.price);

  return { rows, poc: poc.price, vah: va.vah, val: va.val, ib, singlePrints, tickSize: tick };
}
