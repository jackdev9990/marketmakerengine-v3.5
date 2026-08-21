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

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Every speed on the ladder, labelled the way it would be said. Fractional speeds keep their
   decimal; whole ones do not carry a pointless '.0'. */
const label = (s) => (s < 1 ? `${s}x` : `${Math.round(s)}x`);

// the chart's display zone, so the transport does not contradict the axis under it
const stampAt = (ms) => (Number.isFinite(ms) ? stamp(displayZone(), ms) : '');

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
    b.title = title;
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

  const scrub = el('input', 'rb-scrub');
  scrub.type = 'range';
  scrub.min = 0;
  scrub.max = 1000;
  scrub.step = 1;
  scrub.title = 'Drag to any point in the loaded window';

  const pos = el('span', 'rb-pos');

  bar.append(toStart, back, play, fwd, toEnd,
    el('span', 'rb-sep'), speed,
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
  scrub.addEventListener('pointerdown', () => {
    wasPlaying = Replay.isPlaying();
    if (wasPlaying) Replay.stop();
  });
  scrub.addEventListener('input', () => {
    Replay.seekFraction(Number(scrub.value) / 1000, total());
  });
  scrub.addEventListener('change', () => {
    if (wasPlaying) Replay.play(total());
    wasPlaying = false;
  });

  /** Repaint the bar from engine state. Called on every replay tick. */
  function sync() {
    const on = Replay.isOn();
    bar.hidden = !on;
    if (!on) return;

    const bars = read().bars;
    const i = Math.min(Replay.cursor(), bars.length);
    play.replaceChildren(lucide(Replay.isPlaying() ? 'pause' : 'play', 13));
    play.classList.toggle('on', Replay.isPlaying());
    // the pick shows the live speed even when it was changed by keyboard shortcut
    { const v = speed.querySelector('.fld-pick-val'); if (v) v.textContent = label(Replay.speed()); }
    if (document.activeElement !== scrub) {
      scrub.value = String(Math.round(Replay.progress() * 1000));
    }
    const b = bars[i - 1];
    pos.textContent = b ? `${i} / ${bars.length}   ${stampAt(b.timeStart)}` : `${i} / ${bars.length}`;
  }

  return { el: bar, sync };
}
