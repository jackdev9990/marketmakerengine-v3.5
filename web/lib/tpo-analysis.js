/* What a market profile MEANS, as opposed to what it looks like.
 *
 * The renderer draws letters. This reads them: the shape a session made, where the auction
 * stopped, and which of the handful of days Market Profile actually recognises this one is.
 *
 * Every rule in here is written out in full, in the code, with the number it turns on. That is
 * deliberate. A classifier that says "Trend day" and will not say why is a horoscope, and the
 * first time it disagrees with the reader it loses all of its credit at once. The numbers below
 * are the conventional ones from Dalton's framing of Steidlmayer - initial balance against the
 * day's range, extension on one side or both, where the close sat in the range - and they are
 * constants at the top of the file so anyone can move them and see what changes.
 *
 * It reads the session objects profile.js already builds. It computes nothing about price that
 * the profile does not already contain, which is why it can run over a replay, a backfill or the
 * live developing session without knowing which it has.
 */

/* The thresholds, stated once.
 *
 * IB_TREND: a trend day is one the first hour did NOT contain. When the initial balance is
 *   a third of the day or less, the auction spent the rest of the session going somewhere.
 * IB_NORMAL: a normal day is one the first hour DID contain - the extremes were set early and
 *   the rest of the day rotated inside them.
 * CLOSE_EDGE: "closed on its high" needs a number. The top or bottom eighth of the range.
 * DD_SINGLES: how many single-printed rows have to separate two areas of acceptance before the
 *   day is read as two distributions rather than one lumpy one.
 */
const IB_TREND = 0.35;
const IB_NORMAL = 0.80;
const CLOSE_EDGE = 0.125;
const DD_SINGLES = 3;

export const DAY_TYPES = [
  'Trend', 'Double Distribution', 'Neutral Extreme', 'Neutral', 'Normal Variation',
  'Normal', 'Non-trend',
];

/* The one-line reason each verdict carries, so a reader can disagree with the rule rather than
   with the label. Filled in per session by classify(), which knows the actual numbers. */
function reason(parts) { return parts.filter(Boolean).join('; '); }

/**
 * Everything derived about one session that is not already on it.
 *
 * @param {object} s   an analysed session from profile.js tpo()
 * @returns {object}   { type, why, ibRange, ibPct, extUp, extDn, closeAt, openType, ... }
 */
export function readSession(s) {
  const high = s.stats.high;
  const low = s.stats.low;
  const range = Math.max(1e-9, high - low);
  const open = s.bars.length ? s.bars[0].open : NaN;
  const close = s.bars.length ? s.bars[s.bars.length - 1].close : NaN;

  const ib = s.ib;
  const ibRange = ib ? Math.max(0, ib.high - ib.low) : 0;
  const ibPct = ib ? ibRange / range : NaN;
  /* Range EXTENSION: how far the auction went beyond the first hour, each way. Both zero is a
     day the first hour contained; one of them large is a day that went somewhere. */
  const extUp = ib ? Math.max(0, high - ib.high) : 0;
  const extDn = ib ? Math.max(0, ib.low - low) : 0;
  /* Where the close sat in the day, 0 at the low and 1 at the high. The single most useful
     number on this list and the cheapest: it is the difference between "went up" and "went up
     and gave it all back". */
  const closeAt = Number.isFinite(close) ? (close - low) / range : NaN;
  const openAt = Number.isFinite(open) ? (open - low) / range : NaN;

  /* Two distributions means an area of acceptance, a gap price ran through, and a second area -
     which in a profile is a run of single prints with real profile on both sides of it. The
     tails are excluded by construction: profile.js only calls an INTERIOR run a single print. */
  const ddRun = (s.singlePrints || []).find((r) => r.rows >= DD_SINGLES) || null;

  const type = classify({ s, range, ibPct, extUp, extDn, closeAt, ddRun });

  return {
    type: type.type,
    why: type.why,
    range,
    open,
    close,
    ibRange,
    ibPct,
    extUp,
    extDn,
    closeAt,
    openAt,
    ddRun,
    openType: openType(s, range),
    /* The auction's own verdict on itself: did it close inside the area it spent the day
       agreeing on. Outside the value area is the interesting answer. */
    closeVsVa: !Number.isFinite(close) || !Number.isFinite(s.vah) ? ''
      : close > s.vah ? 'above VA' : close < s.val ? 'below VA' : 'in VA',
    vaWidth: Math.abs(s.vah - s.val),
    /* Fraction of the day's TPOs that fell inside the value area. By construction this is near
       the VA percentage the profile was built with; it drifts when rows are coarse, and the
       drift is worth showing rather than rounding away. */
    vaShare: (() => {
      const all = s.rows.reduce((n, r) => n + r.count, 0);
      if (!all) return NaN;
      const inside = s.rows.reduce((n, r) => n + (r.price <= s.vah && r.price >= s.val ? r.count : 0), 0);
      return inside / all;
    })(),
  };
}

function classify({ s, range, ibPct, extUp, extDn, closeAt, ddRun }) {
  const bothSides = extUp > 0 && extDn > 0;
  const oneSide = (extUp > 0) !== (extDn > 0);
  const atEdge = closeAt >= 1 - CLOSE_EDGE || closeAt <= CLOSE_EDGE;
  const pct = (x) => `${Math.round(x * 100)}%`;

  /* A session with no initial balance yet - the first period of a developing day - is not any
     kind of day. Saying so is more use than guessing. */
  if (!s.ib || !Number.isFinite(ibPct)) {
    return { type: 'Non-trend', why: 'no initial balance yet' };
  }

  if (ddRun && range > 0 && ibPct <= IB_NORMAL) {
    return {
      type: 'Double Distribution',
      why: reason([
        `${ddRun.rows} single-printed rows split the profile`,
        `IB ${pct(ibPct)} of range`,
      ]),
    };
  }

  if (ibPct <= IB_TREND && oneSide && atEdge) {
    return {
      type: 'Trend',
      why: reason([
        `IB only ${pct(ibPct)} of the range`,
        extUp > 0 ? 'extension up' : 'extension down',
        `closed at ${pct(closeAt)} of range`,
      ]),
    };
  }

  if (bothSides) {
    return atEdge
      ? {
        type: 'Neutral Extreme',
        why: reason(['extension on both sides of IB', `closed at ${pct(closeAt)} of range`]),
      }
      : {
        type: 'Neutral',
        why: reason(['extension on both sides of IB', 'closed mid-range']),
      };
  }

  if (ibPct >= IB_NORMAL) {
    return { type: 'Normal', why: `the first hour held ${pct(ibPct)} of the whole range` };
  }

  if (oneSide) {
    return {
      type: 'Normal Variation',
      why: reason([`IB ${pct(ibPct)} of range`, extUp > 0 ? 'extended up only' : 'extended down only']),
    };
  }

  return { type: 'Non-trend', why: `IB ${pct(ibPct)} of range, no extension either way` };
}

/* THE OPEN, which market profile reads as a statement of conviction.
 *
 * Only the coarse, defensible version is offered: the four named opens need the first minutes
 * tick by tick and this has periods. What a period CAN answer is whether the open was at an
 * extreme of the session and whether price ever came back through it.
 */
function openType(s, range) {
  const p = s.periods && s.periods[0];
  if (!p || !range) return '';
  const openAt = (p.open - s.stats.low) / range;
  const back = s.periods.slice(1).some((q) => (p.open >= p.close ? q.high >= p.open : q.low <= p.open));
  if (openAt >= 0.85 && !back) return 'Open-Drive down';
  if (openAt <= 0.15 && !back) return 'Open-Drive up';
  if (!back) return 'Open-Test-Drive';
  return 'Open-Auction';
}

/**
 * Reference levels a session leaves behind for the NEXT one: the levels a profile reader marks
 * up before the open. Returned oldest-first so the caller can draw them in order.
 */
export function carryLevels(s) {
  const out = [
    { key: 'POC', price: s.poc },
    { key: 'VAH', price: s.vah },
    { key: 'VAL', price: s.val },
    { key: 'HIGH', price: s.stats.high },
    { key: 'LOW', price: s.stats.low },
  ];
  if (s.ib) {
    out.push({ key: 'IBH', price: s.ib.high });
    out.push({ key: 'IBL', price: s.ib.low });
  }
  return out.filter((l) => Number.isFinite(l.price));
}

/**
 * A NAKED POC is one no later session traded back to. It is the single most-watched carry-over
 * level in this method, and it is a fact about a sequence rather than about a session, so it can
 * only be computed with all of them in hand.
 *
 * @param {object[]} sessions  oldest first
 * @returns {Map<number, object>} session index -> { naked: boolean, testedBy: number }
 */
export function nakedPocs(sessions) {
  const out = new Map();
  for (let i = 0; i < sessions.length; i++) {
    const poc = sessions[i].poc;
    let testedBy = -1;
    for (let j = i + 1; j < sessions.length; j++) {
      if (poc <= sessions[j].stats.high && poc >= sessions[j].stats.low) { testedBy = j; break; }
    }
    out.set(i, { naked: testedBy < 0, testedBy });
  }
  return out;
}
