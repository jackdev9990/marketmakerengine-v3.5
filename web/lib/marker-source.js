/* The series the Auto-Markers are computed from.
 *
 * A marker level is a claim about a PERIOD - yesterday's high, last month's value area - and the
 * chart's own bars are a claim about a VIEW. They are not the same window and never were: a 15m
 * chart loads about a week, so `mHigh` was the high of the last seven days wearing a monthly
 * label, and `pw` and `pm` were absent entirely because the window never reached into them. The
 * numbers were confident and, checked against the reference terminal on the same instrument at the
 * same second, wrong by thousands.
 *
 * Widening the chart's window cannot fix it. A 1m chart would have to hold two months of
 * one-minute bars - a hundred thousand of them - to know last month's open. What markers need is
 * the same trades at a different granularity: one bar per completed day, cells and all, which
 * rolls up from the identical grid and arrives three orders of magnitude smaller.
 *
 * So this fetches that once per instrument per day, and hands it to levels.js to be joined to the
 * chart's own bars at the live edge. In flight it serves whatever it last had rather than nothing,
 * because markers vanishing for a second on every symbol change is worse than markers a minute
 * stale.
 */

import { markerWindow } from './levels.js';

/** key -> { bars, window, at } */
const cache = new Map();
const inflight = new Map();
const MAX_ENTRIES = 8;

const keyOf = (venue, symbol, tick, from, to) => `${venue}|${symbol}|${tick}|${from}|${to}`;

/**
 * The daily series for an instrument, or null while the first one is still loading.
 *
 * Never throws and never rejects: a failed fetch leaves the markers on the chart's own bars, which
 * is where they were before this existed. It is a degraded answer, and levels.js reports the
 * coverage that makes that visible, but it is not a blank chart.
 *
 * @param {object} spec { venue, symbol, tick, date }  date is the chart's own, as a Date or ms
 * @param {() => void} onReady  called once when a fetch lands, so the caller can repaint
 * @returns {object[]|null} daily bars, oldest first
 */
export function markerSeries(spec, onReady) {
  const { venue, symbol, tick, date } = spec;
  if (!venue || !symbol) return null;
  const { from, to } = markerWindow(date || Date.now());
  const key = keyOf(venue, symbol, tick, from, to);

  const hit = cache.get(key);
  if (hit) return hit.bars;

  if (!inflight.has(key)) {
    const q = new URLSearchParams({
      symbol, venue, tf: '1440', tick: String(tick), from, to,
    });
    const p = fetch(`/api/bars?${q}`)
      .then((r) => r.json())
      .then((r) => {
        /* A response naming an error is not a series. Cached as an empty one all the same, so a
           symbol with no stored history is asked about once rather than on every frame. */
        const bars = Array.isArray(r && r.bars) ? r.bars : [];
        cache.set(key, { bars, window: { from, to } });
        while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
        return bars;
      })
      .catch(() => {
        cache.set(key, { bars: [], window: { from, to } });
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

/** Forget everything - the tick changed, or a reload wants the day's bars re-read. */
export function clearMarkerSeries() {
  cache.clear();
}
