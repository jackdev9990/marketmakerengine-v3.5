/* Period levels for the Auto-Markers panels.
 *
 * Six periods - developing and previous day, week and month - each carrying nine levels: open,
 * high, low, close, VWAP, EQ (the midpoint), POC, VAH and VAL. app.js imports this optionally and
 * falls back to the simpler version in fallbacks.js, so this file is an upgrade, not a dependency.
 *
 * Two details that are easy to get wrong and expensive to notice late:
 *
 *  - The DEVELOPING period is the one still forming. Its high, low, POC and value area change with
 *    every bar, which is exactly why traders watch them; they are not the previous period shifted.
 *  - EQ is the midpoint of the period's RANGE, not the midpoint of open and close, and not the
 *    VWAP. Three different lines that sit near each other and mean different things.
 *
 * WHAT A LEVEL IS COMPUTED FROM IS THE WHOLE PROBLEM.
 *
 * This used to be handed whatever bars the chart happened to have loaded - a week, on a 15m chart -
 * and it grouped them by month and called the result the month. `mHigh` was the high of the last
 * seven days wearing a monthly label, `pw` and `pm` did not exist at all because the window never
 * reached back into them, and none of it was flagged: six periods went in, four came out, and the
 * four were confident. Against the reference terminal on the same instrument at the same second,
 * dOpen and pdHigh matched to the cent and mHigh was out by thousands.
 *
 * So two things travel with every level now. `exact` says whether the number is a price that was
 * genuinely traded (open, high, low, close) or one derived from a row grid (POC, VAH, VAL) - only
 * the second kind may be rounded for display, because rounding a HIGH puts the line above the wick
 * it is meant to touch. And each period reports its own COVERAGE, so a period whose data has holes
 * in it can be drawn as the estimate it is instead of asserted as fact.
 */

import { aggregateCells, valueAreaOf } from './profile.js';
import { maxOf, minOf } from './extent.js';
import { sessionPeriodStartOf, sessionPeriodEndOf } from './session-time.js';

/* Day, week and month all reduce to one question - when did this period open on the venue's own
   clock - so they are one call with three modes rather than three near-identical copies. The copies
   are what let the offset be applied three slightly different ways. */
const dayKey = (ts, session) => sessionPeriodStartOf(session, ts, 'Session');
const weekKey = (ts, session) => sessionPeriodStartOf(session, ts, 'Week');
const monthKey = (ts, session) => sessionPeriodStartOf(session, ts, 'Month');

/** Where a period ENDS, which is what says how much data it should have had by now. */
const dayEnd = (key, session) => sessionPeriodEndOf(session, key, 'Session');
const weekEnd = (key, session) => sessionPeriodEndOf(session, key, 'Week');
const monthEnd = (key, session) => sessionPeriodEndOf(session, key, 'Month');

/** Level suffixes exactly as the markers panel writes them: dOpen, pwVAH, mEQ. */
const LABEL = {
  open: 'Open', high: 'High', low: 'Low', close: 'Close', vwap: 'VWap',
  eq: 'EQ', poc: 'POC', vah: 'VAH', val: 'VAL',
};

/* A traded price is a fact; a row-grid price is a measurement of one. Only the second may be
   rounded for display - see markers.js, which reads this flag rather than rounding everything. */
const EXACT = { open: true, high: true, low: true, close: true, vwap: true, eq: true };

/* The levels that are a DISTRIBUTION rather than an extreme or an endpoint: they are measured
 * across the period's cells, so they are only as true as the tape behind them. See
 * tapeCoverageOf. EQ is the midpoint of the high and the low, so it stands with the extremes. */
const PROFILE = { poc: true, vah: true, val: true, vwap: true };

const PERIODS = [
  { kind: 'day', keyOf: dayKey, endOf: dayEnd, prefix: 'd', prevPrefix: 'pd' },
  { kind: 'week', keyOf: weekKey, endOf: weekEnd, prefix: 'w', prevPrefix: 'pw' },
  { kind: 'month', keyOf: monthKey, endOf: monthEnd, prefix: 'm', prevPrefix: 'pm' },
];

/** Volume-weighted average price over a group's own cells, not its closes. */
function vwapOf(bars, tick) {
  let pv = 0;
  let vol = 0;
  for (const b of bars) {
    for (const c of b.cells) {
      const v = c.bidVol + c.askVol;
      pv += (c.price + tick / 2) * v;
      vol += v;
    }
  }
  return vol > 0 ? pv / vol : NaN;
}

/**
 * How much of a period the bars in hand actually account for.
 *
 * Measured in TIME rather than in bar counts, because the series feeding this is deliberately
 * mixed: completed days arrive as one daily bar each and today arrives as its own intraday bars,
 * and both are legitimate. Summing what each bar covers works for either.
 *
 * A developing period is measured against the clock, not against its full length - the day is not
 * missing the hours that have not happened yet.
 */
/**
 * HOW MUCH OF THE PERIOD HAD REAL TRADES BEHIND IT, which is a different question.
 *
 * A period can be fully covered in TIME and still have a profile built from half of itself.
 * When the recorder is not listening, the venue's own candles fill those minutes - the open,
 * high, low and close become exact again - but a candle says a minute traded between two prices
 * and not where within that range the volume sat, so it carries no cells. Roll a day up from
 * those and you get a bar that spans the whole day, reports the right high and low, and holds a
 * point of control measured on whatever hours were recorded.
 *
 * On 2026-08-23 that was nine and a half hours of a day that had already fallen two thousand
 * dollars and come back: the day POC read a thousand dollars away from the reference terminal's,
 * every extreme agreed to the cent, and nothing anywhere could tell the difference.
 *
 * @returns {number|null} null when the series cannot say - which is read as no reason to doubt
 *   it, never as zero: an unknown must not raise an alarm it has no evidence for.
 */
function tapeCoverageOf(bars, start, end, now) {
  const due = Math.max(0, Math.min(end, now) - start);
  if (due <= 0) return 1;
  let held = 0;
  let known = false;
  for (const b of bars) {
    const from = Math.max(start, b.timeStart);
    const to = Math.min(end, b.timeEnd || b.timeStart);
    if (to <= from) continue;
    const span = (b.timeEnd || b.timeStart) - b.timeStart;
    /* Cells ARE the distribution: a bar carrying them is recorded for its whole span, whatever
       its tapeMs says. A recorder restart mid-day left completed bars with a short tapeMs and
       the day reading "55% recorded", which withheld every level although the profile behind
       them was complete - each bar's volume matched the venue's own kline to the contract. */
    if (b.cells && b.cells.length) {
      known = true;
      held += to - from;
    } else if (Number.isFinite(b.tapeMs)) {
      known = true;
      /* Clipped the same way the span is, so a bar straddling the period edge contributes the
         share of its tape that falls inside. */
      held += span > 0 ? b.tapeMs * ((to - from) / span) : b.tapeMs;
    } else if (b.src === 'candle' || (b.cells && b.cells.length === 0)) {
      known = true;
    } else {
      held += to - from;
    }
  }
  return known ? Math.min(1, held / due) : null;
}

function coverageOf(bars, start, end, now) {
  const due = Math.max(0, Math.min(end, now) - start);
  if (due <= 0) return 1;
  let held = 0;
  for (const b of bars) {
    const from = Math.max(start, b.timeStart);
    const to = Math.min(end, b.timeEnd || b.timeStart);
    if (to > from) held += to - from;
  }
  return Math.min(1, held / due);
}

/**
 * @param {object[]} bars  a series covering the periods asked for - see markerSeries()
 * @param {object} opts  { valueAreaPct, tickSize, session, rawPoc: {day,week,month}, now }
 * @returns {{id,label,prefix,level,kind,price,period,developing,exact,coverage}[]}
 */
export function periodLevels(bars, opts = {}) {
  if (!bars || !bars.length) return [];
  /* 0.60, the reference terminal's - see settings-exo.js `vaPercent`. app.js always passes the
     setting, so this only stands in for a caller that has none. */
  const pct = opts.valueAreaPct ?? 0.60;
  const tick = opts.tickSize ?? 1;
  const session = opts.session;
  const raw = opts.rawPoc || {};
  /* Passed in rather than read from the clock, so a replay and a test both get the coverage of the
     moment they are showing instead of the coverage of right now. */
  const now = opts.now ?? (bars[bars.length - 1].timeEnd || bars[bars.length - 1].timeStart);
  const out = [];

  /* WHICH FAMILIES THIS CALL IS FOR.
   *
   * Day, week and month want the same trades measured at different row sizes: a day POC is worth
   * knowing to the dollar and a month POC is not, and the fine grid that gives the first costs
   * two orders of magnitude more cells over the second's window. So the caller fetches one series
   * per family at that family's own grid - which is what the reference's separate Daily, Weekly
   * and Monthly Tick controls have always meant - and calls this once per family. */
  const kinds = opts.kinds || null;

  for (const P of PERIODS) {
    if (kinds && !kinds.includes(P.kind)) continue;
    const groups = new Map();
    for (const b of bars) {
      const k = P.keyOf(b.timeStart, session);
      const g = groups.get(k);
      if (g) g.push(b);
      else groups.set(k, [b]);
    }
    const keys = [...groups.keys()].sort((a, b) => a - b);

    const emit = (key, prefix, developing) => {
      const g = groups.get(key);
      if (!g || !g.length) return;
      const rows = aggregateCells(g);
      const { poc, vah, val } = valueAreaOf(rows, pct, 'total', opts.vaPairs === true);
      // raw POC ignores the value-area smoothing and takes the single heaviest row
      let rawPoc = poc;
      if (raw[P.kind] && rows.length) {
        let best = rows[0];
        for (const r of rows) if (r.total > best.total) best = r;
        rawPoc = best.price;
      }
      const high = maxOf(g, (b) => b.high);
      const low = minOf(g, (b) => b.low);
      const levels = {
        open: g[0].open,
        high,
        low,
        close: g[g.length - 1].close,
        vwap: vwapOf(g, tick),
        eq: (high + low) / 2,
        poc: rawPoc,
        vah,
        val,
      };
      /* The key IS the open now, and the end is the next open - so there is no offset to add back
         on at either edge. It used to be added at both, because the key was a UTC midnight that no
         session began at; a day whose end was still measured at midnight reported the hours it had
         been moved by as missing. */
      const end = P.endOf(key, session);
      const coverage = coverageOf(g, key, end, now);
      const profileCoverage = tapeCoverageOf(g, key, end, now);
      for (const [level, price] of Object.entries(levels)) {
        if (!Number.isFinite(price)) continue;
        out.push({
          id: `${prefix}${level}`,
          label: `${prefix}${LABEL[level]}`,
          prefix,
          level,
          kind: P.kind,
          price,
          period: key,
          developing,
          exact: !!EXACT[level],
          /* Which of the two coverages this level actually stands on. A high is an extreme and a
             candle knows it; a point of control is a distribution and only the tape knows that. */
          fromProfile: !!PROFILE[level],
          coverage,
          profileCoverage,
        });
      }
    };

    emit(keys[keys.length - 1], P.prefix, true);
    if (keys.length > 1) emit(keys[keys.length - 2], P.prevPrefix, false);
  }
  return out;
}

/**
 * The window a correct set of markers needs, as a date pair.
 *
 * The chart's own window is the wrong one and cannot be made right by widening it: a 1m chart
 * showing four hours would have to load two months of one-minute bars to know last month's high,
 * which is a hundred thousand bars fetched to produce nine numbers. The series markers want is
 * one bar per completed DAY - the same cells, rolled up, three orders of magnitude smaller - and
 * it reaches back to the first day of the previous month, which is the earliest day any of the six
 * periods can need.
 *
 * @param {Date|number} at  the chart's date
 * @returns {{from: string, to: string}} inclusive YYYY-MM-DD
 */
export function markerWindow(at) {
  const d = new Date(at);
  const from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  /* A previous WEEK can start before the first of the previous month - the 1st landing on a
     Sunday puts its Monday six days earlier - and a week missing its first days is a week with
     the wrong open. Reach back to that Monday whenever it is earlier. */
  const monday = new Date(weekKey(from.getTime()));
  const start = monday < from ? monday : from;
  const iso = (x) => new Date(x).toISOString().slice(0, 10);
  return { from: iso(start), to: iso(d) };
}

/**
 * Join a daily series to today's intraday bars.
 *
 * The daily series is a snapshot; the developing day, week and month are all still moving, and
 * refetching a two-month window every time a trade prints is not a plan. So the completed days
 * come from the snapshot and the live edge comes from the chart's own bars, which are already
 * loaded and already streaming. Overlap is resolved in favour of the intraday bars: they are the
 * fresher account of the same trades, and keeping both would count that day twice.
 *
 * @param {object[]} daily     one bar per completed day, oldest first
 * @param {object[]} intraday  the chart's own bars, oldest first
 */
export function mergeMarkerSeries(daily, intraday) {
  if (!daily || !daily.length) return intraday || [];
  if (!intraday || !intraday.length) return daily;
  const liveFrom = dayKey(intraday[0].timeStart);
  const kept = daily.filter((b) => dayKey(b.timeStart) < liveFrom);
  return kept.concat(intraday);
}
