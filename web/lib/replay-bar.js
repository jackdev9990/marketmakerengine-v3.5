/* The replay toolbar.
 *
 * Replay had an engine and five icons on the nav strip, which is enough to drive it and not enough
 * to READ it: nowhere did it say which bar the cursor was on, what time that was, how far through
 * the window it had got, or what the speed actually meant. A transport you cannot read is a
 * transport you do not trust, and the first thing anyone does with an untrusted one is stop using
 * it.
 *
 * So: transport, speed, scrubber, and a position readout that names the bar and its timestamp.
 * The scrubber is the part that turns replay from a tape into an instrument - being able to drop
 * the cursor three quarters of the way through a session and look, rather than playing there.
 */

import { stamp, displayZone } from './timefmt.js';
import { lucide } from './icons.js';
import { makePick } from './menu.js';
import { attachTip } from './chrome.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Every speed on the ladder, labelled the way it would be said. */
const label = (s) => (s < 1 ? `${s}x` : `${Math.round(s)}x`);

/* What the multiple costs in wall-clock seconds, which is the half of it a number alone cannot
   say: 1x on an hourly chart is an hour a bar and looks stopped, and the reader deserves to be
   told that rather than left to decide the transport is broken. Under a second a bar, it reads
   the other way round - bars a second - because that is how fast tape is counted. */
const rate = (spb) => {
  if (!Number.isFinite(spb) || spb <= 0) return '';
  if (spb < 1) {
    const bps = 1 / spb;
    return `${bps >= 10 ? Math.round(bps) : bps.toFixed(1)} bars/s`;
  }
  if (spb < 60) return `${spb >= 10 ? Math.round(spb) : spb.toFixed(1)}s / bar`;
  if (spb < 3600) return `${Math.round(spb / 60)}m / bar`;
  if (spb < 86_400) return `${(spb / 3600).toFixed(spb % 3600 ? 1 : 0)}h / bar`;
  return `${(spb / 86_400).toFixed(1)}d / bar`;
};

// the chart's display zone, so the transport does not contradict the axis under it
const stampAt = (ms) => (Number.isFinite(ms) ? stamp(displayZone(), ms) : '');
// A bar with no timestamp prints nothing rather than 'Invalid Date' - the transport is a readout.

/**
 * @param {object} Replay      the replay engine module
 * @param {() => object} read  returns { bars, onChange } - bars is the FULL loaded window
 */
export function createReplayBar(Replay, read) {
  const bar = el('div', 'rb');
  bar.hidden = true;

  /* A drawn transport. 'REW' / '◀' / 'PLAY' as text is what a transport looks like when nobody
     drew it; every player people know states these as glyphs and lets the tooltip carry words. */
  const btn = (cls, title, icon, text) => {
    const b = el('button', `rb-btn ${cls}`, text);
    if (icon) b.appendChild(lucide(icon, 13));
    /* The product's own tip, ABOVE the bar (it sits at the foot) - never the platform's. */
    attachTip(b, title, '', null, false);
    b.type = 'button';
    return b;
  };

  const toStart = btn('', 'Back to the start of the window', 'skipBack');
  const back = btn('', 'Step back one bar', 'chevronLeft');
  const play = btn('rb-play', 'Play / pause', 'play');
  const fwd = btn('', 'Step forward one bar', 'chevronRight');
  const toEnd = btn('', 'Forward to the newest bar', 'skipForward');
  const stopBtn = btn('rb-stop', 'Leave replay', 'x', 'Exit');

  const speed = makePick(
    Replay.SPEEDS.map((s) => ({ id: String(s), label: label(s) })),
    String(Replay.speed()),
    (v) => Replay.setSpeed(Number(v), total()),
    'rb-speed',
  );
  /* The rate the speed works out to on THIS timeframe, beside the multiple that caused it. */
  const rateOut = el('span', 'rb-rate');
  attachTip(rateOut, 'How long one bar takes at this speed', '', null, false);

  /* The scrubber is DRAWN - a track, a fill and a thumb - not a native range: the operating
     system's slider is the one control on this bar that could never match the rest. Pointer
     capture makes the drag honest to the edges of the track. */
  const scrub = el('div', 'rb-scrub');
  attachTip(scrub, 'Drag to any point in the loaded window', '', null, false);
  scrub.setAttribute('role', 'slider');
  scrub.tabIndex = 0;
  const fill = el('div', 'rb-fill');
  const thumb = el('div', 'rb-thumb');
  scrub.append(fill, thumb);
  let scrubFrac = 0;
  const paintScrub = (f) => {
    scrubFrac = Math.max(0, Math.min(1, f));
    fill.style.width = `${scrubFrac * 100}%`;
    thumb.style.left = `${scrubFrac * 100}%`;
  };
  const fracAt = (clientX) => {
    const r = scrub.getBoundingClientRect();
    return r.width > 0 ? (clientX - r.left) / r.width : 0;
  };

  const pos = el('span', 'rb-pos');

  bar.append(toStart, back, play, fwd, toEnd,
    el('span', 'rb-sep'), speed, rateOut,
    scrub, pos,
    el('span', 'rb-sep'), stopBtn);

  /* ---------------------------------------------------------------- wiring */

  const total = () => read().bars.length;

  toStart.addEventListener('click', () => Replay.seekFraction(0, total()));
  back.addEventListener('click', () => Replay.step(-1, total()));
  play.addEventListener('click', () => Replay.toggle(total()));
  fwd.addEventListener('click', () => Replay.step(1, total()));
  toEnd.addEventListener('click', () => Replay.seekFraction(1, total()));
  stopBtn.addEventListener('click', () => Replay.exit());

  /* Dragging the scrubber pauses. Scrubbing while playing means fighting the transport for the
     cursor, and the tape wins - you land somewhere, it moves on, and the control feels broken. */
  let wasPlaying = false;
  let scrubbing = false;
  scrub.addEventListener('pointerdown', (e) => {
    wasPlaying = Replay.isPlaying();
    if (wasPlaying) Replay.stop();
    scrubbing = true;
    scrub.setPointerCapture(e.pointerId);
    Replay.seekFraction(fracAt(e.clientX), total());
  });
  scrub.addEventListener('pointermove', (e) => {
    if (!scrubbing) return;
    Replay.seekFraction(fracAt(e.clientX), total());
  });
  const endScrub = (e) => {
    if (!scrubbing) return;
    scrubbing = false;
    try { scrub.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (wasPlaying) Replay.play(total());
    wasPlaying = false;
  };
  scrub.addEventListener('pointerup', endScrub);
  scrub.addEventListener('pointercancel', endScrub);
  scrub.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); Replay.step(-1, total()); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); Replay.step(1, total()); }
  });

  /** Repaint the bar from engine state. Called on every replay tick. */
  function sync() {
    const on = Replay.isOn();
    bar.hidden = !on;
    // the corner cluster lifts above the transport while it is up
    document.body.classList.toggle('replay-on', on);
    if (!on) return;

    const bars = read().bars;
    const i = Math.min(Replay.cursor(), bars.length);
    play.replaceChildren(lucide(Replay.isPlaying() ? 'pause' : 'play', 13));
    play.classList.toggle('on', Replay.isPlaying());
    // the pick shows the live speed even when it was changed by keyboard shortcut
    { const v = speed.querySelector('.fld-pick-val'); if (v) v.textContent = label(Replay.speed()); }
    rateOut.textContent = rate(Replay.secondsPerBar());
    if (!scrubbing) paintScrub(Replay.progress());
    const b = bars[i - 1];
    pos.textContent = b ? `${i} / ${bars.length}   ${stampAt(b.timeStart)}` : `${i} / ${bars.length}`;
  }

  return { el: bar, sync };
}
