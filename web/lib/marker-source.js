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
/**
 * @param {number} [maxAgeMs] ask again when the cached answer is older than this. Zero, the
 *   default, never re-asks.
 */
export function markerSeries(spec, family, onReady, maxAgeMs) {
  const { venue, symbol, tick, date } = spec;
  if (!venue || !symbol) return null;
  const { from, to } = windowFor(family, date || Date.now());
  const key = `${venue}|${symbol}|${tick}|${from}|${to}`;

  const hit = cache.get(key);
  /* CACHED FOR THE DAY, AND THAT IS RIGHT NINE TIMES IN TEN.
   *
   * The key carries the window, so crossing midnight asks again on its own and nothing else in a
   * normal session changes the answer. One thing does: the archive REPAIRS a day. The recorder
   * misses an hour, the venue publishes that day some hours later, the nightly catch-up rewrites
   * it - and a chart left open across that moment goes on drawing levels measured on the hole,
   * with its own legend saying the period is only 60% recorded. Nothing would ever correct it,
   * because nothing asks again.
   *
   * So the caller passes an age ONLY when it has something to gain: markers.js knows which
   * periods it is withholding, and that is exactly the case where new data changes the answer.
   * Whole periods never re-ask. The stale answer keeps being served until the new one lands, so
   * this is a refresh, never a blank. */
  if (hit) {
    const stale = maxAgeMs > 0 && Date.now() - (hit.at || 0) > maxAgeMs;
    if (!stale || inflight.has(key)) return hit.bars;
  }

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
        cache.set(key, { bars, served: Number(r && r.tick) || tick, at: Date.now() });
        while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
        return bars;
      })
      .catch(() => {
        /* A failed refresh must not throw away the answer that is already on screen. */
        const held = cache.get(key);
        cache.set(key, held && held.bars.length ? { ...held, at: Date.now() }
          : { bars: [], served: tick, at: Date.now() });
        return cache.get(key).bars;
      })
      .finally(() => {
        inflight.delete(key);
        if (typeof onReady === 'function') onReady();
      });
    inflight.set(key, p);
  }
  /* A refresh keeps the old answer on screen; only a FIRST fetch has nothing to show. */
  return hit ? hit.bars : null;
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
