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

import { drawLucide, lucide } from './icons.js';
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

/* THE IN-APP BANNER. A browser notification only reaches a locked phone; while the app is OPEN
 * the owner is looking at the chart, and the alert lands as a quiet chip at the top: the same
 * surface grammar as every floating thing in the product - flat panel, hairline, the toolbar's
 * own bell - with the market named bold the way an OS banner names its app. Gone on its own
 * after six seconds, tap to send it away sooner. Top centre rather than a corner label: on a
 * phone a corner is under the thumb. A host element collects them, so a stack is a flex column
 * with a real gap rather than hand-multiplied margins. */
function toast(text, sym) {
  let host = document.querySelector('.alert-toast-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'alert-toast-host';
    document.body.appendChild(host);
  }
  const n = document.createElement('div');
  n.className = 'alert-toast';
  n.setAttribute('role', 'status');
  const ic = document.createElement('span');
  ic.className = 'alert-toast-ic';
  ic.appendChild(lucide('bell', 14));
  n.appendChild(ic);
  const body = document.createElement('span');
  body.className = 'alert-toast-text';
  if (sym && text.startsWith(sym)) {
    const b = document.createElement('b');
    b.textContent = sym;
    body.append(b, document.createTextNode(text.slice(sym.length)));
  } else {
    body.textContent = text;
  }
  n.appendChild(body);
  const kill = () => { n.classList.add('out'); setTimeout(() => n.remove(), 160); };
  n.addEventListener('click', kill, { once: true });
  /* Newest at the BOTTOM of the stack - the end nearest the chart it is about. */
  host.appendChild(n);
  /* One frame in, so the entry transition always plays rather than snapping to rest. */
  requestAnimationFrame(() => n.classList.add('in'));
  setTimeout(() => { if (n.isConnected) kill(); }, 6000);
}

function notify(a, symbol) {
  /* The stored key is venue:symbol; the banner names the market the way the chip does. */
  const sym = String(symbol || '').includes(':') ? symbol.split(':').pop() : symbol;
  const text = `${sym} crossed ${a.dir} ${a.price}`;
  toast(text, sym);
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification('Price alert', { body: text, tag: a.id });
    } catch {
      /* some browsers require a service worker; the beep and title still fire */
    }
  }
  // the tab title flashes the alert so a backgrounded tab shows it in the tab strip
  const original = document.title;
  document.title = `⚠ ${text}`;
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
  for (const a of state.items) {
    if (!a.armed) continue;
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
  if (fired) {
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

/** Release without the snap/re-arm - a gesture that turned out not to be a drag. */
export function cancelDrag() { dragging = null; }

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
    ctx.globalAlpha = a.id === dragging ? 1 : a.armed ? 0.9 : 0.45;

    /* MARKER MODE, HOVERED: the line comes back for exactly this one alert - the owner's
       spec verbatim: "hover on it and it shows the line; if you don't, it's just the
       triangle." (21z.34: the price plate shows whenever labels are on, so hover only owes
       the line.) Dragging counts as hovering, or the level being moved would be invisible
       while it moves. */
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

    if (showLabel) {
      /* The tag lives at the RIGHT edge, beside the axis, where a price belongs - the reference
         puts its bell tag there and the left-hand flag it replaces was a puzzle: a label on the
         far side of the plot from the axis that gives it meaning. Two grammars: in Line mode a
         solid chip in the alert colour with the ground's ink - the last-price tag's own look;
         in marker mode an outlined plate in the alert colour over the ground, the automarker
         label grammar, sitting clear of the arrow. 21z.34, the owner's ask verbatim: alerts
         "only a arrow on the right side liek an automarker label type without horizontal line" -
         so the plate shows whenever labels are on, not just on hover. */
      const label = style.fmt ? style.fmt(a.price) : String(a.price);
      const tw = ctx.measureText(label).width;
      /* SLIMMED (21z.37, owner: alerts "look a bit too bulky... tradingview, super clean, iOS
         feel"): 15px tall against the old 17, tighter padding, the bell a hair smaller - a tag,
         not a badge. */
      const w = tw + 20;
      const plate = mode !== 'Line';
      const lx = plate ? g.plotW - w - 14 : g.plotW - w - 4; /* clear of the arrow at the edge */
      ctx.setLineDash([]);
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(lx, y - 7.5, w, 15, 7);
      } else ctx.rect(lx, y - 7.5, w, 15);
      if (plate) {
        ctx.fillStyle = palette.bg;
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.fillStyle = col;
        ctx.fill();
      }
      drawLucide(ctx, 'bell', lx + 10, y, 8.5, plate ? col : palette.bg);
      ctx.fillStyle = plate ? col : palette.bg;
      ctx.fillText(label, lx + 16.5, y + 3);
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
