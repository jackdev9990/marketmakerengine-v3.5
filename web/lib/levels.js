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
 */

import { aggregateCells, valueAreaOf } from './profile.js';
import { maxOf, minOf } from './extent.js';

const dayKey = (ts, offsetH = 0) => {
  const d = new Date(ts - offsetH * 3_600_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};
const weekKey = (ts, offsetH = 0) => {
  const d = new Date(ts - offsetH * 3_600_000);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
};
const monthKey = (ts, offsetH = 0) => {
  const d = new Date(ts - offsetH * 3_600_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};

/** Level suffixes exactly as the markers panel writes them: dOpen, pwVAH, mEQ. */
const LABEL = {
  open: 'Open', high: 'High', low: 'Low', close: 'Close', vwap: 'VWap',
  eq: 'EQ', poc: 'POC', vah: 'VAH', val: 'VAL',
};

const PERIODS = [
  { kind: 'day', keyOf: dayKey, prefix: 'd', prevPrefix: 'pd' },
  { kind: 'week', keyOf: weekKey, prefix: 'w', prevPrefix: 'pw' },
  { kind: 'month', keyOf: monthKey, prefix: 'm', prevPrefix: 'pm' },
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
 * @param {object[]} bars
 * @param {object} opts  { valueAreaPct, tickSize, sessionOffsetHours, rawPoc: {day,week,month} }
 * @returns {{id,label,prefix,level,kind,price,period,developing}[]}
 */
export function periodLevels(bars, opts = {}) {
  if (!bars || !bars.length) return [];
  const pct = opts.valueAreaPct ?? 0.68;
  const tick = opts.tickSize ?? 1;
  const offsetH = opts.sessionOffsetHours ?? 0;
  const raw = opts.rawPoc || {};
  const out = [];

  for (const P of PERIODS) {
    const groups = new Map();
    for (const b of bars) {
      const k = P.keyOf(b.timeStart, offsetH);
      const g = groups.get(k);
      if (g) g.push(b);
      else groups.set(k, [b]);
    }
    const keys = [...groups.keys()].sort((a, b) => a - b);

    const emit = (key, prefix, developing) => {
      const g = groups.get(key);
      if (!g || !g.length) return;
      const rows = aggregateCells(g);
      const { poc, vah, val } = valueAreaOf(rows, pct);
      // raw POC ignores the value-area smoothing and takes the single heaviest row
      let rawPoc = poc;
      if (raw[P.kind]) {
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
        });
      }
    };

    emit(keys[keys.length - 1], P.prefix, true);
    if (keys.length > 1) emit(keys[keys.length - 2], P.prevPrefix, false);
  }
  return out;
}
