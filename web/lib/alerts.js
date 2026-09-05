/* Price alerts.
 *
 * An alert is a price on an instrument and a direction of crossing. It is checked against live
 * closes, and firing means three things at once - a system notification, a sound, and the line on
 * the chart changing state - because the whole point of an alert is being away from the screen,
 * and any single channel can be missed.
 *
 * Alerts are stored per instrument, like drawings, and for the same reason: 65k on BTC means
 * nothing on ETH. Fired alerts stay visible (dimmed, strikeout in the list) rather than deleting
 * themselves: "did it fire while I was gone" is exactly the question the list must answer.
 */

import { drawLucide } from './icons.js';
import { DASH_PATTERNS } from './draw.js';

const LS_PREFIX = 'orderflow.alerts.';

const state = {
  symbol: '',
  items: [], // { id, price, dir: 'above'|'below', armed, firedAt, note }
};

let seq = 0;
const nextId = () => `a${Date.now().toString(36)}${(++seq).toString(36)}`;

export function loadFor(symbol) {
  if (symbol === state.symbol) return;
  state.symbol = symbol;
  state.items = [];
  try {
    const raw = JSON.parse(localStorage.getItem(LS_PREFIX + symbol) || '[]');
    state.items = Array.isArray(raw) ? raw.filter((a) => a && Number.isFinite(a.price)) : [];
  } catch {
    state.items = [];
  }
}

function persist() {
  if (!state.symbol) return;
  try {
    localStorage.setItem(LS_PREFIX + state.symbol, JSON.stringify(state.items));
  } catch {
    /* private mode: alerts last the session */
  }
}

export const items = () => state.items;

/**
 * Add an alert at a price. Direction is derived from where price IS: an alert above the market
 * fires on crossing up, one below fires on crossing down - which is the only reading anyone means.
 */
/**
 * @param {number} price
 * @param {number} lastClose
 * @param {object} [opts] { mode: 'cross'|'above'|'below', once: boolean, note: string }
 *
 * `mode` defaults to inferring the side from where the price sits now, which is what a click on
 * the chart means. The dialog states it outright instead, because "crossing" and "crossing up"
 * are different alerts and only the person placing it knows which they meant.
 */
export function add(price, lastClose, opts = {}) {
  const dir = opts.mode && opts.mode !== 'cross' ? opts.mode : (price >= lastClose ? 'above' : 'below');
  const a = {
    id: nextId(),
    price,
    dir,
    /* 'cross' fires in EITHER direction; the inferred side does not. Kept separate from `dir` so
       an alert that has fired still knows which way it was watching. */
    mode: opts.mode || 'auto',
    once: opts.once !== false,
    note: opts.note || '',
    /* The dialog collects a name, the two channel switches and an expiry, and the store used to
       DROP every one of them - the dialog promised things the record did not carry. */
    name: opts.name || '',
    sound: opts.sound !== false,
    browser: opts.browser !== false,
    expiresAt: Number.isFinite(opts.expiresAt) ? opts.expiresAt : null,
    armed: true,
    firedAt: null,
  };
  state.items.push(a);
  persist();
  // ask permission at the moment the user does the thing that needs it, never on page load
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    Notification.requestPermission();
  }
  return a;
}

export function remove(id) {
  state.items = state.items.filter((a) => a.id !== id);
  persist();
}

export function rearm(id) {
  const a = state.items.find((x) => x.id === id);
  if (a) {
    a.armed = true;
    a.firedAt = null;
    a.expired = false;
    persist();
  }
}

export function clearFired() {
  state.items = state.items.filter((a) => a.armed);
  persist();
}

/* ------------------------------------------------------------------ firing */

/* A short beep, synthesised rather than shipped: an audio file is another asset to load and
 * another thing to 404, and two sine pips are all an alert needs. */
function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.5);
    osc.start();
    osc.frequency.setValueAtTime(1175, ac.currentTime + 0.18); // the second pip, a fourth up
    osc.stop(ac.currentTime + 0.55);
    setTimeout(() => ac.close(), 800);
  } catch {
    /* no audio context: the notification and the line still fire */
  }
}

function notify(a, symbol) {
  const text = `${symbol} crossed ${a.dir} ${a.price}`;
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification('Price alert', { body: text, tag: a.id });
    } catch {
      /* some browsers require a service worker; the beep and title still fire */
    }
  }
  // the tab title flashes the alert so a backgrounded tab shows it in the tab strip - in words,
  // not a glyph: an emoji at the front of a title is exactly the cheap tell this UI avoids
  const original = document.title;
  document.title = `Alert \u00b7 ${text}`;
  setTimeout(() => { document.title = original; }, 15_000);
}

/**
 * Check the latest close against every armed alert. Called from the live-bar handler; costs
 * nothing when no alerts exist.
 * @returns {number} how many fired
 */
/**
 * @param {object} [prefs] { sound, browser } - the global switches from the settings tree.
 *   Each alert carries its own two as well; a channel fires only when BOTH agree, so the settings
 *   pair works as a mute over everything without editing alerts one at a time.
 */
export function check(lastClose, prevClose, prefs = {}) {
  if (!state.items.length || !Number.isFinite(lastClose)) return 0;
  let fired = 0;
  let quiet = true;
  let changed = false;
  for (const a of state.items) {
    if (!a.armed) continue;
    /* An expired alert is disarmed in place rather than deleted: it keeps its stamp, the chart
       keeps showing it dimmed, and the list can say "Expired" - deleting silently would hide
       exactly the "did my watch end?" question the record exists to answer. */
    if (a.expiresAt != null && Date.now() > a.expiresAt) {
      a.armed = false;
      a.expired = true;
      changed = true;
      continue;
    }
    // crossing, not merely being beyond: an alert placed above yesterday's close must not fire
    // simply because the page loaded with price already past it and no movement at all
    const up = prevClose < a.price && lastClose >= a.price;
    const down = prevClose > a.price && lastClose <= a.price;
    /* 'cross' watches BOTH directions; anything else watches the one it was placed for. */
    const crossed = a.mode === 'cross' ? (up || down) : (a.dir === 'above' ? up : down);
    // ...but with no previous close to compare (first tick after load), beyond IS crossed
    const noPrev = !Number.isFinite(prevClose);
    const beyond = a.mode === 'cross'
      ? lastClose === a.price
      : (a.dir === 'above' ? lastClose >= a.price : lastClose <= a.price);
    if (crossed || (noPrev && beyond)) {
      /* Fire ONCE and disarm, or fire every time and stay armed. An alert that re-arms itself has
         to keep its fired stamp so the chart can still show that it went off. */
      if (a.once !== false) a.armed = false;
      a.firedAt = Date.now();
      fired++;
      if (a.browser !== false && prefs.browser !== false) notify(a, state.symbol);
      if (a.sound !== false && prefs.sound !== false) quiet = false;
    }
  }
  if (fired || changed) {
    if (!quiet) beep();
    persist();
  }
  return fired;
}

/* ---------------------------------------------------------------- dragging */

/* An alert line is a thing you MOVE, exactly like the reference's: grab anywhere on it, carry it
 * to the new level, let go. The state lives here so render can emphasise the carried line; the
 * pointer plumbing stays in the chart, which owns the canvas. */
let dragging = null;

/** Anywhere on the line (or the marker's edge zone) within a finger's tolerance. */
export function hitLine(x, y, g, mode = 'Line') {
  const tol = mode === 'Line' ? 5 : 8; // the triangle is a taller target than a hairline
  for (const a of state.items) {
    const ay = g.yOf(a.price);
    if (Math.abs(y - ay) > tol) continue;
    if (mode === 'Line' || x >= g.plotW - 90) return a.id;
  }
  return null;
}

export function beginDrag(id) { dragging = id; }
export const draggingId = () => dragging;

/** Live preview while the pointer moves; nothing persists until the release. */
export function dragTo(price) {
  const a = state.items.find((x) => x.id === dragging);
  if (a && Number.isFinite(price)) a.price = price;
}

/**
 * Release. Snaps through the caller's rounding, re-arms - a moved alert is a NEW intention, and
 * a fired one being carried somewhere else is being reused - and re-derives the side for alerts
 * whose side was inferred in the first place. An explicit above/below keeps its word.
 */
export function endDrag(refClose, snap) {
  const a = state.items.find((x) => x.id === dragging);
  dragging = null;
  if (!a) return null;
  if (snap) a.price = snap(a.price);
  if (a.mode === 'auto' && Number.isFinite(refClose)) a.dir = a.price >= refClose ? 'above' : 'below';
  a.armed = true;
  a.firedAt = null;
  a.expired = false;
  persist();
  return a;
}

/* ---------------------------------------------------------------- drawing */

/**
 * Draw the alert lines. Armed alerts are solid with a bell tag; fired ones dim and dashed, still
 * visible because "did it fire" is the question the chart should answer at a glance.
 */
export function render(ctx, g, palette, font, style = {}) {
  if (!state.items.length) return;
  /* Two ways to draw an alert, because they answer different questions.
   *
   * A LINE says "this level matters" and is worth having across the whole plot while you are
   * deciding. A MARKER says "something is armed up there" without laying another horizontal rule
   * over a chart that already has the last price, the VWAP and every level you drew - which is
   * the state most alerts spend their life in, and the reason the reference tool offers both.
   *
   * The marker is a triangle pointing INTO the plot from the right, at the price axis, so it
   * reads as an edge marker rather than as something drawn on the data. */
  const mode = style.mode || 'Line';
  const showLabel = style.showLabel !== false;
  /* The shared vocabulary, not a private three-entry copy of it. This held its own table whose
     'Dashed' was [4,4] against the canonical [8,5] and whose 'Dotted' was [1,3] against [2,3] - so
     the same word named a visibly different line depending on whether it was an alert, a drawing or
     the VWAP. Reading from the one table also means an alert can use the whole vocabulary rather
     than the three patterns that happened to be written out here. */
  const dash = DASH_PATTERNS[style.dash || 'Solid'] || [];
  const width = Number(style.width) || 1;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, g.plotW, g.priceH);
  ctx.clip();
  ctx.font = `10px ${font}`;

  for (const a of state.items) {
    const y = Math.round(g.yOf(a.price)) + 0.5;
    if (y < -20 || y > g.priceH + 20) continue;
    const col = a.armed ? (style.color || '#ffffff') : palette.inkFaint;
    const hovered = a.id === style.hoverId || a.id === dragging;
    /* CRISP, like the reference's alerts: the line is a hairline at a whisper (0.45), not a
       90%-alpha rule that out-inks everything on the chart - the level you drew, the VWAP and
       the clusters all sit quieter than a line that is only waiting to ring. Fired alerts fade
       further. The dash is the shared Dashed pattern; solid stays for the explicit pick. */
    ctx.globalAlpha = a.id === dragging ? 0.9 : a.armed ? 0.45 : 0.3;

    /* MARKER MODE, HOVERED: the line and the price come back for exactly this one alert -
       the owner's spec verbatim: "hover on it and it shows the line and the price; if you
       don't, it's just the triangle." Dragging counts as hovering, or the level being moved
       would be invisible while it moves. */
    if (mode === 'Line' || hovered) {
      ctx.strokeStyle = col;
      ctx.lineWidth = width;
      ctx.setLineDash(a.armed ? dash : [3, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(g.plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (mode !== 'Line') {
      /* The play-button triangle: base ON the right edge, tip pointing left into the plot -
         a price lives at the axis, and an arrow aimed at the data reads as "this level".
         It used to be drawn straddling plotW and the clip ate all but a 2px sliver, which is
         why the mode looked broken. Rounded joins, per the spec: "round triangle". */
      const size = 5.5;
      const baseX = g.plotW - 3;
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(baseX - size * 1.7, y);
      ctx.lineTo(baseX, y - size);
      ctx.lineTo(baseX, y + size);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineJoin = 'miter';
    }

    if (showLabel && (mode === 'Line' || hovered)) {
      /* The tag lives at the RIGHT edge, beside the axis. CRISP: a compact dark chip like the
         axis's own price tags - panel ground, hairline border in the alert colour, the price in
         the alert colour and a tiny bell - not a solid white plate twice the height of the
         axis's own text. Hover raises it to the full alert colour so the target is findable. */
      const label = style.fmt ? style.fmt(a.price) : String(a.price);
      const tw = ctx.measureText(label).width;
      const w = tw + 20;
      const h = 15;
      const lx = g.plotW - w - 4;
      const ly = Math.round(y - h / 2) + 0.5;
      ctx.setLineDash([]);
      ctx.globalAlpha = a.id === dragging ? 1 : a.armed ? 0.9 : 0.55;
      ctx.fillStyle = palette.panel2 || palette.bg;
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(lx, ly, w, h, 3);
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.globalAlpha *= 0.5;
        ctx.stroke();
        ctx.globalAlpha = a.id === dragging ? 1 : a.armed ? 0.9 : 0.55;
      } else ctx.fillRect(lx, ly, w, h);
      drawLucide(ctx, 'bell', lx + 9, y - 0.5, 9, col);
      ctx.fillStyle = hovered ? col : (palette.ink || col);
      ctx.fillText(label, lx + 16, ly + h / 2 + 3);
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.restore();
}

/** Hit test for the context menu: the whole line is the alert. */
export function hitTest(x, y, g) {
  return hitLine(x, y, g, 'Line');
}
