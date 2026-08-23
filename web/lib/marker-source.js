/* The series the Auto-Markers are computed from.
 *
 * A marker level is a claim about a PERIOD - yesterday's high, last month's value area - and the
 * chart's own bars are a claim about a VIEW. They are not the same window and never were: a 15m
 * chart loads about a week, so `mHigh` was the high of the last seven days wearing a monthly
 * label, and `pw` and `pm` were absent entirely because the window never reached into them.
 *
 * ONE SERIES PER PERIOD FAMILY, EACH AT ITS OWN ROW SIZE.
 *
 * The day, the week and the month want the same trades measured differently. A day POC is worth
 * knowing to the dollar - measured on the chart's ten-dollar rows it came out $210 from the
 * reference terminal's, and on the instrument's own grid it matches to a tenth. A month POC is
 * not worth knowing to the dollar, and the fine grid that buys the first costs a hundred and ten
 * kilobytes a day: over the two months a month level needs, six megabytes for a number nobody
 * quotes that precisely.
 *
 * So each family fetches its own window at its own grid - three requests, roughly a megabyte all
 * in, cached per instrument per day. That is exactly what the reference's separate Daily, Weekly
 * and Monthly Tick controls have always meant, and until now ours only rounded the answer after
 * the fact instead of deciding how it was measured.
 */

import { markerWindow } from './levels.js';

/** How far back each family has to reach, and what its rows are worth. */
export const FAMILIES = [
  /* Two days covers today and yesterday. Ten is asked for so that a chart opened at 00:05 UTC,
     or one sitting on a weekend, still has a previous day with something in it. */
  { kind: 'day', days: 10, tickKey: 'daily' },
  /* Two calendar weeks, plus the days that a Monday-anchored week can hang off the end of one. */
  { kind: 'week', days: 21, tickKey: 'weekly' },
  /* The first of the previous month is the earliest day any period can need - markerWindow. */
  { kind: 'month', days: null, tickKey: 'monthly' },
];

/** key -> { bars } */
const cache = new Map();
const inflight = new Map();
const MAX_ENTRIES = 24;

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** The window one family needs, ending on the chart's date. */
function windowFor(family, date) {
  const full = markerWindow(date);
  if (family.days == null) return full;
  const from = iso(new Date(`${full.to}T00:00:00Z`).getTime() - family.days * 86_400_000);
  return { from: from > full.from ? from : full.from, to: full.to };
}

/**
 * One family's daily series, or null while it is still loading.
 *
 * Never throws and never rejects: a failed fetch leaves that family on the chart's own bars, which
 * is where it was before this existed.
 *
 * @param {object} spec { venue, symbol, tick, date }  tick is THIS family's row size
 * @param {object} family one of FAMILIES
 * @param {() => void} onReady called once when a fetch lands, so the caller can repaint
 */
export function markerSeries(spec, family, onReady) {
  const { venue, symbol, tick, date } = spec;
  if (!venue || !symbol) return null;
  const { from, to } = windowFor(family, date || Date.now());
  const key = `${venue}|${symbol}|${tick}|${from}|${to}`;

  const hit = cache.get(key);
  if (hit) return hit.bars;

  if (!inflight.has(key)) {
    const q = new URLSearchParams({ symbol, venue, tf: '1440', tick: String(tick), from, to });
    const p = fetch(`/api/bars?${q}`)
      .then((r) => r.json())
      .then((r) => {
        /* A response naming an error is not a series. Cached as an empty one all the same, so a
           symbol with no stored history is asked about once rather than on every frame. */
        const bars = Array.isArray(r && r.bars) ? r.bars : [];
        /* The server SNAPS an unservable tick to the nearest its grids can produce and says so.
           Recording what was actually served is what lets the panel state the row size the level
           was measured on rather than the one that was asked for. */
        cache.set(key, { bars, served: Number(r && r.tick) || tick });
        while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
        return bars;
      })
      .catch(() => {
        cache.set(key, { bars: [], served: tick });
        return [];
      })
      .finally(() => {
        inflight.delete(key);
        if (typeof onReady === 'function') onReady();
      });
    inflight.set(key, p);
  }
  return null;
}

/** The row size a family's answer was actually measured on, once one has landed. */
export function servedTick(spec, family) {
  const { venue, symbol, tick, date } = spec;
  const { from, to } = windowFor(family, date || Date.now());
  const hit = cache.get(`${venue}|${symbol}|${tick}|${from}|${to}`);
  return hit ? hit.served : null;
}

/** Forget everything - the tick changed, or a reload wants the day's bars re-read. */
export function clearMarkerSeries() {
  cache.clear();
}
