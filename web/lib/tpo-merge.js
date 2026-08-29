/* MERGED PROFILES, for both surfaces that draw them.
 *
 * A composite is the thing multi-day market profile is actually read on. Five sessions side by
 * side answer "what happened each day"; folded into one distribution they answer where the WEEK's
 * value is, and whether the last two days accepted or rejected it - a shape no arrangement of
 * five separate profiles shows.
 *
 * This file exists because the chart and the TPO Flow board must agree about it. A merge made on
 * the board that the chart does not show is two products; a second copy of the folding logic is
 * two products in a fortnight. So the store, the toggle and the fold all live here, and the two
 * surfaces differ only in the gesture that reaches them.
 *
 * ------------------------------------------------------------------ how a composite is built
 *
 * By running the SAME model over the merged range with the session split turned off. A composite
 * therefore has its own value area, its own POC, its own initial balance, its own single prints
 * and its own day type, and none of that is reimplemented here. What this file fixes up is the
 * two things a slice cannot know: the bar indices, which come back relative to the slice and have
 * to be absolute for the chart's x to be right, and `touchAfter`, which has to scan the whole
 * window rather than the slice to answer where price came back.
 *
 * ------------------------------------------------------------------ how a merge is stored
 *
 * By session KEY - the millisecond the session opened - and never by index, because the index of
 * a Tuesday changes every time the window scrolls or the span control is touched, and a merge
 * that silently moved to a different week would be worse than one that disappeared.
 *
 * Scoped per instrument, because a key is the same number on every symbol in the world: an
 * unscoped store put a five-day composite on the next market opened.
 */

import { tpo } from './profile.js';

const KEY = 'orderflow.tpoflow.merges.v1';

/** Where one instrument's merges live. */
export function mergeStoreKey(venue, symbol) {
  return `${KEY}:${venue || '?'}:${symbol || '?'}`;
}

export function loadMerges(venue, symbol) {
  try {
    const raw = JSON.parse(localStorage.getItem(mergeStoreKey(venue, symbol)) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((m) => m && Number.isFinite(m.a) && Number.isFinite(m.b));
  } catch {
    return [];
  }
}

export function saveMerges(venue, symbol, merges) {
  try {
    localStorage.setItem(mergeStoreKey(venue, symbol), JSON.stringify(merges || []));
  } catch { /* private mode: the merge lasts as long as the tab does */ }
}

/** A stable signature, so a caller can memoise a fold without deep-comparing the list. */
export function mergeSignature(merges) {
  return (merges || []).map((m) => `${m.a}-${m.b}`).sort().join(',');
}

/**
 * Add the range a..b, or remove it if that exact range is already merged.
 * Returns a NEW list; nothing here mutates what it was given.
 */
export function toggleMerge(merges, aKey, bKey) {
  if (!Number.isFinite(aKey) || !Number.isFinite(bKey) || aKey === bKey) return merges || [];
  const a = Math.min(aKey, bKey);
  const b = Math.max(aKey, bKey);
  const list = (merges || []).filter((m) => !(m.a === a && m.b === b));
  return list.length === (merges || []).length ? [...list, { a, b }] : list;
}

/**
 * Fold a session list into groups: singles and composites, oldest first.
 *
 * @param {object[]} sessions  the model's sessions, oldest first
 * @param {object[]} bars      the whole loaded window, which the sessions index into
 * @param {object}   opts      the same options the model was built with
 * @param {object[]} merges    [{ a: sessionKey, b: sessionKey }]
 * @returns {object[]} one entry per drawn profile:
 *   { session, from, to, span, merged }  - `session` is a real session object either way
 */
export function foldSessions(sessions, bars, opts, merges) {
  const list = sessions || [];
  if (!list.length) return [];

  const byKey = new Map(list.map((s, i) => [s.key, i]));
  /* A stored merge applies only while BOTH of its ends are on the board. One that does not
     resolve is kept in the store - the reader will scroll back to it - and simply not folded. */
  const ranges = [];
  for (const m of merges || []) {
    const a = byKey.get(m.a);
    const b = byKey.get(m.b);
    if (a == null || b == null) continue;
    ranges.push([Math.min(a, b), Math.max(a, b)]);
  }
  ranges.sort((x, y) => x[0] - y[0]);

  /* Overlapping merges are absorbed into the one that started first: two composites sharing a
     session would each claim the same column. */
  const solid = [];
  for (const r of ranges) {
    const last = solid[solid.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else solid.push([...r]);
  }

  const out = [];
  let i = 0;
  while (i < list.length) {
    const hit = solid.find((r) => r[0] === i);
    if (hit && hit[1] > hit[0]) {
      const composite = build(list, bars, opts, hit[0], hit[1]);
      if (composite) {
        out.push(composite);
        i = hit[1] + 1;
        continue;
      }
    }
    out.push({ session: list[i], from: i, to: i, span: 1, merged: false });
    i++;
  }
  return out;
}

function build(sessions, bars, opts, from, to) {
  const a = sessions[from];
  const b = sessions[to];
  const slice = bars.slice(a.firstIndex, b.lastIndex + 1);
  if (!slice.length) return null;
  const m = tpo(slice, { ...opts, splitBy: 'No split', sessionKind: 'No split' });
  const s = m.sessions && m.sessions[0];
  if (!s) return null;

  /* ABSOLUTE indices. tpo() numbered them against the slice it was handed, and the chart turns
     firstIndex into an x - a composite reporting 0 would be drawn at the left edge of the window
     rather than on the day it started. */
  s.firstIndex = a.firstIndex;
  s.lastIndex = b.lastIndex;
  s.barCount = b.lastIndex - a.firstIndex + 1;
  s.key = a.key;
  s.keyTo = b.key;

  /* And "where did price come back through this level" has to be asked of the whole window, not
     of the slice the composite was built from - inside its own range the answer is always "in
     here somewhere", which is never what a naked level means. */
  const after = b.lastIndex + 1;
  const cache = new Map();
  s.touchAfter = (price) => {
    if (!Number.isFinite(price)) return -1;
    const hit = cache.get(price);
    if (hit !== undefined) return hit;
    let found = -1;
    for (let i = after; i < bars.length; i++) {
      if (price <= bars[i].high && price >= bars[i].low) { found = i; break; }
    }
    cache.set(price, found);
    return found;
  };

  return { session: s, from, to, span: to - from + 1, merged: true };
}
