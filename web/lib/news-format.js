/* How a headline row prints its numbers and its clock.
 *
 * Kept out of the view for the same reason flows-format.js is: the pill formatting is read by the
 * view, by the settings preview and by the gate that checks it, and three copies of "how many
 * decimals does a price get" is how BRENTOIL comes out at $94.4 in one place and $94.39 in
 * another.
 */
import { hhmm, displayZone, full } from './timefmt.js';

/* ---------------------------------------------------------------- the clock
 *
 * "18m ago", which is what the reference prints and what the owner circled. A feed is read by
 * AGE, not by wall time: nobody converts 14:02 into "four minutes ago" while scanning. The
 * absolute clock is a setting rather than a second column, because both at once is two answers to
 * one question in eleven characters of space. */
export function ago(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  /* SECONDS WHILE IT IS STILL NEW. A headline that lands and says "now" for three quarters of a
     minute is the one moment a reader most wants a number: it is the difference between a story
     they are first to and one they are late to, and "now" cannot tell them which.
   *
   * Only for the first minute. After that the second hand is noise on a row nobody is racing, and
   * a column of numbers all changing every second is the ticker this feed is deliberately not. */
  if (s < 1) return 'now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d < 7 ? `${d}d ago` : `${Math.floor(d / 7)}w ago`;
}

/** The same instant on the clock, for readers who set the feed to absolute. */
export const clock = (ts) => hhmm(displayZone(), ts);

/** What the row's time carries as a tooltip either way: the full stamp, never a guess. */
export const exact = (ts) => full(displayZone(), ts);

/* ---------------------------------------------------------------- the price
 *
 * One rule, applied to instruments whose prices span nine orders of magnitude: BONK trades at
 * 0.0000112 and the Nikkei at 52,000. Significant figures rather than fixed decimals, floored at
 * two for anything that looks like a dollar amount, so 87.06 keeps its cents and 0.0000112 keeps
 * its meaning. */
export function pillPrice(n) {
  if (!Number.isFinite(n)) return '';
  const a = Math.abs(n);
  if (a >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (a >= 100) return n.toFixed(2);
  if (a >= 1) return n.toFixed(a >= 10 ? 2 : 3);
  if (a >= 0.01) return n.toFixed(4);
  if (a === 0) return '0';
  /* Below a cent, four significant figures: 0.00001123 rather than 0.0000 or a string of noise. */
  const places = Math.min(10, Math.ceil(-Math.log10(a)) + 3);
  return n.toFixed(places);
}

/** Percentages are always signed: "0.26%" and "-0.26%" must not be told apart by colour alone. */
export function pct(n) {
  if (!Number.isFinite(n)) return '';
  const v = Math.abs(n) >= 10 ? n.toFixed(1) : n.toFixed(2);
  return `${n > 0 ? '+' : ''}${v}%`;
}

/** up / down / flat, which is what colours a pill. Flat is a real state and gets no colour. */
export const tone = (n) => (!Number.isFinite(n) || Math.abs(n) < 0.005 ? 'flat' : n > 0 ? 'up' : 'down');

/* ------------------------------------------------------------------ the mark
 *
 * A source with no downloaded mark gets its initials, not a placeholder. Two letters where the
 * name is two words ("First Squawk" -> FS), one where it is not. */
export function monogram(name) {
  const words = String(name || '?').split(/[\s.]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return String(name || '?').slice(0, 2).toUpperCase();
}

/* The categories, in the order they are offered. `world` is last because it is the widest and the
 * one a trader turns on deliberately; `all` is not a category, it is the absence of a filter. */
export const CATS = [
  { id: 'crypto', label: 'Crypto' },
  { id: 'stocks', label: 'Stocks' },
  { id: 'macro', label: 'Macro' },
  { id: 'world', label: 'World' },
];

/** What a source's kind is called where the settings panel groups by it. */
export const KIND_GROUP = { rss: 'Publishers', gnews: 'Publishers', x: 'Accounts', tg: 'Accounts' };
