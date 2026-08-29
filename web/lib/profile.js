/* Profile maths: volume profiles, and the full market-profile (TPO) model.
 *
 * app.js imports this optionally and falls back to fallbacks.js if it is missing, so everything
 * here is an UPGRADE over a working baseline rather than a dependency.
 *
 * The market-profile vocabulary is old and precise, and worth stating once because the settings
 * panel uses it as if everyone knows it:
 *
 *   TPO          one letter: this price traded during this period. Row width = time spent.
 *   tPOC / vPOC  the price with the most TIME, and the price with the most VOLUME. They differ,
 *                and the gap between them is information.
 *   Value area   the rows around the POC covering N% of the session, expanded by taking the
 *                larger neighbour each step.
 *   Single print one lonely TPO with rows above and below it: price moved through and never came
 *                back. It tends to get revisited.
 *   Buy tail     single prints stacked at the LOW - buyers stepped in hard enough that price
 *                never traded there twice. Sell tail is the same at the high.
 *   Poor high    the opposite: two or more TPOs at the extreme, so the move ended flat and
 *                unfinished rather than rejected. Poor highs get taken out.
 *   IB           initial balance, the first N periods: the day's opening reference range.
 *   Rotation     per period, +1 if the high is higher than the previous period's and +1 if the
 *   factor       low is higher, -1 each way otherwise. A crude but honest trend read.
 */

import { maxOf, minOf } from './extent.js';
import { sessionPeriodStartOf } from './session-time.js';

/** Merge many bars' cells into one price-level map, keeping both sides. */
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
      e.trades += c.trades ?? 0;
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
 * Value area: start at the POC row and absorb the LARGER of the two neighbours until `pct` of the
 * total is covered. `field` chooses what "larger" means, so the same routine serves the volume
 * value area and the TPO value area.
 */
export function valueAreaOf(rows, pct, field = 'total', pairs = false) {
  if (!rows.length) return { poc: NaN, vah: NaN, val: NaN, pocIndex: -1 };
  let pocIdx = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i][field] > rows[pocIdx][field]) pocIdx = i;
  const total = rows.reduce((s, r) => s + r[field], 0);
  const target = total * pct;
  let lo = pocIdx;
  let hi = pocIdx;
  let acc = rows[pocIdx][field];
  /* ONE ROW AT A TIME, OR TWO.
   *
   * The market-profile method compares the pair of rows beyond each edge and takes the larger
   * PAIR whole; the naive reading compares one against one. They are not the same walk, and the
   * one-at-a-time version reaches further, because a single heavy row keeps winning its own
   * comparison and drags that edge outward a row at a time.
   *
   * OFF EVERYWHERE, including for the markers. Measured against a screenshot of the reference
   * terminal - one moment, so every level on it is simultaneous - one row at a time is what
   * matches: the previous day's VAH within a dollar, the day's VAL within two. The paired walk
   * is offered as a setting because it is the market-profile canon and somebody comparing
   * against a tool that uses it will want it, but it is not what this is measured against. */
  const step = pairs ? 2 : 1;
  const at = (i) => (i >= 0 && i < rows.length ? rows[i][field] : 0);
  while (acc < target && (lo > 0 || hi < rows.length - 1)) {
    const upOk = lo > 0;
    const dnOk = hi < rows.length - 1;
    if (!upOk && !dnOk) break;
    let up = -1;
    let dn = -1;
    if (upOk) { up = 0; for (let n = 1; n <= step; n++) up += at(lo - n); }
    if (dnOk) { dn = 0; for (let n = 1; n <= step; n++) dn += at(hi + n); }
    if (upOk && (!dnOk || up >= dn)) {
      for (let n = 0; n < step && lo > 0; n++) { lo--; acc += rows[lo][field]; }
    } else {
      for (let n = 0; n < step && hi < rows.length - 1; n++) { hi++; acc += rows[hi][field]; }
    }
  }
  return { poc: rows[pocIdx].price, vah: rows[lo].price, val: rows[hi].price, pocIndex: pocIdx };
}

export function volumeProfile(bars, opts = {}) {
  const rows = aggregateCells(bars);
  const { poc, vah, val } = valueAreaOf(rows, opts.valueAreaPct ?? 0.68);
  let vpocVol = 0;
  for (const r of rows) if (r.price === poc) vpocVol = r.total;
  return {
    rows,
    poc,
    vah,
    val,
    vpocVol,
    maxTotal: rows.reduce((m, r) => Math.max(m, r.total), 1),
    maxDelta: rows.reduce((m, r) => Math.max(m, Math.abs(r.delta)), 1),
    maxSide: rows.reduce((m, r) => Math.max(m, r.bidVol, r.askVol), 1),
    maxTrades: rows.reduce((m, r) => Math.max(m, r.trades), 1),
    totalVolume: rows.reduce((s, r) => s + r.total, 0),
    totalDelta: rows.reduce((s, r) => s + r.delta, 0),
    totalTrades: rows.reduce((s, r) => s + r.trades, 0),
  };
}

/* ------------------------------------------------------------- TPO sessions */

const letterFor = (n) =>
  n < 26 ? String.fromCharCode(65 + n) : String.fromCharCode(97 + ((n - 26) % 26));

/**
 * Which session a moment belongs to, as the millisecond that session opened.
 *
 * EXPORTED because it is the definition of "the day" for this whole application - the TPO split,
 * session CVD, the VWAP anchor and the vertical session marks on the chart all have to agree
 * about it, and they only agree if they call the same function. The marks used to compute their
 * own `floor(t / 86400000)`, which is this function with the offset thrown away: pick NASDAQ and
 * the chart drew a line labelled as a session boundary thirteen and a half hours from where its
 * own profiles began.
 *
 * `session` is a PRESET NAME, not a number of hours. It used to be hours, which is a value that is
 * only correct for half the year - see session-time.js. It is also now true, rather than nearly
 * true, that the key is the instant the session opened: the old version returned a UTC midnight
 * that no session outside Default UTC ever began at, and callers added the offset back on to draw
 * the boundary.
 *
 * @param {number} ts       instant
 * @param {string} mode     'Session' | 'Week' | 'Month' - the split dropdown's own words
 * @param {string} session  a key of SESSION_ZONES, e.g. 'NASDAQ USA'
 */
export function sessionKeyOf(ts, mode, session) {
  return sessionPeriodStartOf(session, ts, mode);
}

/** Consecutive runs of rows satisfying `ok`, as index ranges. */
function runsOf(rows, ok) {
  const out = [];
  let start = -1;
  for (let i = 0; i < rows.length; i++) {
    if (ok(rows[i], i)) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      out.push({ from: start, to: i - 1 });
      start = -1;
    }
  }
  if (start >= 0) out.push({ from: start, to: rows.length - 1 });
  return out;
}

/**
 * Build one session's profile.
 * Rows are high -> low, so index 0 is the session high and the last index is the session low.
 */
function buildSession(bars, o) {
  const periodMs = o.periodMs;
  const rowTick = o.tickSize * Math.max(1, o.ticksPerBar || 1);
  const start = Math.floor(bars[0].timeStart / periodMs) * periodMs;
  const map = new Map();
  const periods = [];

  for (const b of bars) {
    const p = Math.max(0, Math.floor((b.timeStart - start) / periodMs));
    const letter = letterFor(p);
    let per = periods[p];
    /* open and close per PERIOD, not per bar: a thirty-minute TPO period spans several bars, and
       "did this period close up" is a question about the first open and the last close in it.
       The Candle Up/Down colouring asks exactly that of every letter. */
    if (!per) {
      per = periods[p] = {
        index: p, letter, high: -Infinity, low: Infinity, volume: 0,
        open: b.open, close: b.close,
      };
    }
    per.close = b.close;
    per.high = Math.max(per.high, b.high);
    per.low = Math.min(per.low, b.low);

    for (const c of b.cells) {
      // TPO rows can be coarser than footprint cells, so snap the cell price onto the TPO grid
      const price = Math.floor(c.price / rowTick) * rowTick;
      let e = map.get(price);
      if (!e) {
        e = { price, letters: [], count: 0, bidVol: 0, askVol: 0, trades: 0, total: 0, delta: 0 };
        map.set(price, e);
      }
      if (e.letters[e.letters.length - 1] !== letter && !e.letters.includes(letter)) {
        e.letters.push(letter);
        e.count++;
      }
      e.bidVol += c.bidVol;
      e.askVol += c.askVol;
      e.trades += c.trades ?? 0;
      per.volume += c.bidVol + c.askVol;
    }
  }

  const rows = [...map.values()].sort((a, b) => b.price - a.price);
  for (const r of rows) {
    r.total = r.bidVol + r.askVol;
    r.delta = r.askVol - r.bidVol;
  }
  if (!rows.length) return null;
  return { rows, periods: periods.filter(Boolean), start, rowTick, bars };
}

/** Everything the TPO panels ask about one session, computed once. */
function analyseSession(s, o) {
  const { rows, periods, bars } = s;
  const last = rows.length - 1;

  // time POC (most letters) and volume POC (most traded), with the tie broken toward the middle
  const mid = (rows[0].price + rows[last].price) / 2;
  let tPocIdx = 0;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].count > rows[tPocIdx].count) tPocIdx = i;
    else if (rows[i].count === rows[tPocIdx].count &&
             Math.abs(rows[i].price - mid) < Math.abs(rows[tPocIdx].price - mid)) tPocIdx = i;
  }
  let vPocIdx = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i].total > rows[vPocIdx].total) vPocIdx = i;

  const va = valueAreaOf(rows, o.valueAreaPct, o.useVolumeForVa ? 'total' : 'count');

  // single prints: interior rows with exactly one TPO, kept as consecutive ranges
  const singleRuns = runsOf(rows, (r, i) => r.count === 1 && i > 0 && i < last)
    .filter((r) => r.to - r.from + 1 >= (o.singleMinRows ?? 1))
    .map((r) => ({ high: rows[r.from].price, low: rows[r.to].price, rows: r.to - r.from + 1 }));

  // tails: single prints running from an extreme. A tail at the high is a SELL tail.
  const topRun = rows[0].count === 1 ? runsOf(rows, (r) => r.count === 1).find((r) => r.from === 0) : null;
  const botRun = rows[last].count === 1 ? runsOf(rows, (r) => r.count === 1).find((r) => r.to === last) : null;
  const sellTail = topRun && topRun.to - topRun.from + 1 >= (o.sellTailMinRows ?? 1)
    ? { high: rows[topRun.from].price, low: rows[topRun.to].price, rows: topRun.to - topRun.from + 1 } : null;
  const buyTail = botRun && botRun.to - botRun.from + 1 >= (o.buyTailMinRows ?? 1)
    ? { high: rows[botRun.from].price, low: rows[botRun.to].price, rows: botRun.to - botRun.from + 1 } : null;

  // poor extremes: several TPOs sitting flat at the edge, so the move ended unfinished
  const poorHigh = rows[0].count >= (o.poorHighMinBlocks ?? 2) ? { price: rows[0].price, blocks: rows[0].count } : null;
  const poorLow = rows[last].count >= (o.poorLowMinBlocks ?? 2) ? { price: rows[last].price, blocks: rows[last].count } : null;

  const ibPeriods = Math.max(1, o.ibCandles ?? 1);
  const ibSet = periods.slice(0, ibPeriods);
  const ib = ibSet.length
    ? { high: maxOf(ibSet, (p) => p.high), low: minOf(ibSet, (p) => p.low) }
    : null;

  let rotation = 0;
  for (let i = 1; i < periods.length; i++) {
    rotation += periods[i].high > periods[i - 1].high ? 1 : -1;
    rotation += periods[i].low > periods[i - 1].low ? 1 : -1;
  }

  const volume = rows.reduce((s2, r) => s2 + r.total, 0);
  const delta = rows.reduce((s2, r) => s2 + r.delta, 0);
  const trades = rows.reduce((s2, r) => s2 + r.trades, 0);
  const high = rows[0].price + s.rowTick;
  const low = rows[last].price;
  const acr = bars.length ? bars.reduce((s2, b) => s2 + (b.high - b.low), 0) / bars.length : 0;

  let tposAbove = 0;
  let tposBelow = 0;
  for (let i = 0; i < rows.length; i++) {
    if (i < tPocIdx) tposAbove += rows[i].count;
    else if (i > tPocIdx) tposBelow += rows[i].count;
  }

  return {
    ...s,
    poc: rows[tPocIdx].price,
    pocIndex: tPocIdx,
    vpoc: rows[vPocIdx].price,
    vpocIndex: vPocIdx,
    vah: va.vah,
    val: va.val,
    ib,
    singlePrints: singleRuns,
    buyTail,
    sellTail,
    poorHigh,
    poorLow,
    maxCount: rows.reduce((m, r) => Math.max(m, r.count), 1),
    maxTotal: rows.reduce((m, r) => Math.max(m, r.total), 1),
    stats: {
      volume, delta, trades, rotation, acr, high, low,
      range: high - low,
      vaRange: Math.abs(va.vah - va.val),
      ibRange: ib ? ib.high - ib.low : 0,
      tposAbove, tposBelow,
      periods: periods.length,
      minutes: (periods.length * o.periodMs) / 60_000,
    },
  };
}

/**
 * Full TPO model over the visible bars, split into sessions.
 *
 * Returns the session list AND flattens the newest session onto the top level, so the simpler
 * callers - and the fallback's contract - keep working unchanged.
 */
export function tpo(bars, opts = {}) {
  const o = {
    periodMs: opts.periodMs ?? 30 * 60_000,
    tickSize: opts.tickSize ?? 1,
    ticksPerBar: opts.ticksPerBar ?? 1,
    valueAreaPct: opts.valueAreaPct ?? 0.68,
    useVolumeForVa: !!opts.useVolumeForVa,
    ibCandles: opts.ibCandles ?? 1,
    singleMinRows: opts.singleMinRows ?? 1,
    buyTailMinRows: opts.buyTailMinRows ?? 1,
    sellTailMinRows: opts.sellTailMinRows ?? 1,
    poorHighMinBlocks: opts.poorHighMinBlocks ?? 2,
    poorLowMinBlocks: opts.poorLowMinBlocks ?? 2,
  };
  const empty = { rows: [], sessions: [], poc: NaN, vah: NaN, val: NaN, ib: null, singlePrints: [] };
  if (!bars.length) return empty;

  const mode = opts.splitBy ?? 'Session';
  const groups = new Map();
  for (const b of bars) {
    const k = mode === 'No split' ? 0 : sessionKeyOf(b.timeStart, mode, opts.session);
    const g = groups.get(k);
    if (g) g.push(b);
    else groups.set(k, [b]);
  }

  const sessions = [];
  for (const [key, gb] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    const built = buildSession(gb, o);
    if (!built) continue;
    const an = analyseSession(built, o);
    an.key = key;
    an.firstIndex = bars.indexOf(gb[0]);
    an.lastIndex = bars.indexOf(gb[gb.length - 1]);
    an.barCount = gb.length;
    sessions.push(an);
  }
  if (!sessions.length) return empty;

  /* WHERE A LEVEL STOPS BEING NAKED.
   *
   * Seven TPO controls are named "Naked, Extend to Price" and that is exactly what they mean: a
   * level left behind by a session runs forward until price comes back and trades through it, and
   * no further. The renderer had no way to answer that question, so it extended those levels to
   * the next profile instead - which is neither the level's own reach nor a useful one.
   *
   * Answered here rather than at draw time because the answer depends only on the bars and the
   * price, both of which are model inputs, and because the alternative is scanning forward
   * through the window for six levels of twenty-five sessions on every frame. Lazy and cached:
   * most sessions are never asked, and a level that IS asked is asked every frame. */
  const touchCache = new Map();
  for (const s of sessions) {
    const from = s.lastIndex + 1;
    s.touchAfter = (price) => {
      if (!Number.isFinite(price)) return -1;
      const key = `${from}|${price}`;
      const hit = touchCache.get(key);
      if (hit !== undefined) return hit;
      let found = -1;
      for (let i = from; i < bars.length; i++) {
        if (price <= bars[i].high && price >= bars[i].low) { found = i; break; }
      }
      if (touchCache.size > 4000) touchCache.clear();
      touchCache.set(key, found);
      return found;
    };
  }

  const latest = sessions[sessions.length - 1];
  return {
    sessions,
    /* The options this model was built with, so a caller can rebuild a SUB-RANGE of it on exactly
       the same terms - which is what a merged composite is. Handing those back beats every caller
       keeping its own copy of what it passed and the two drifting. */
    opts: o,
    tickSize: o.tickSize,
    rowTick: latest.rowTick,
    // flattened newest session, so the old single-profile contract still holds
    rows: latest.rows,
    poc: latest.poc,
    vpoc: latest.vpoc,
    vah: latest.vah,
    val: latest.val,
    ib: latest.ib,
    singlePrints: latest.singlePrints.flatMap((r) =>
      latest.rows.filter((row) => row.price <= r.high && row.price >= r.low).map((row) => row.price)),
  };
}
