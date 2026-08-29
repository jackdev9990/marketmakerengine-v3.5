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
import { showMenuAt } from './menu.js';
import { attachTip } from './chrome.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Every speed on the ladder, labelled the way it would be said. */
const label = (s) => (s < 1 ? `${s}x` : `${Math.round(s)}x`);

/* What a multiple COSTS in wall-clock time on the timeframe in hand - the half of it a number
   alone cannot say, since 1x on an hourly chart is an hour a bar and looks stopped.
 *
 * This used to stand beside the picker as its own grey caption, which is the shape of a control
 * that was never designed: a second readout explaining the first. It belongs on the rows of the
 * menu, where it is read at the moment it is being chosen and costs the bar nothing. */
/* One decimal only where it says something: 3s a bar, not 3.0s a bar. A trailing zero on a round
   number is the tell of a number that was formatted rather than read. */
const num = (n) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1));
const rate = (spb) => {
  if (!Number.isFinite(spb) || spb <= 0) return '';
  if (spb < 1) return `${num(1 / spb)} bars/s`;
  if (spb < 60) return `${num(spb)}s a bar`;
  if (spb < 3600) return `${num(spb / 60)}m a bar`;
  if (spb < 86_400) return `${num(spb / 3600)}h a bar`;
  return `${num(spb / 86_400)}d a bar`;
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
  /* The glyph alone. A word beside its own icon - "Exit x" - is the giveaway of a bar that was
     assembled rather than drawn; every player anyone uses closes on the mark by itself. */
  const stopBtn = btn('rb-stop', 'Leave replay', 'x');

  /* The speed control is a verb in a row of verbs, so it is drawn as one: the multiple, a caret,
     no box. The shared pick draws a bordered field, which is right in a settings dialog and wrong
     as the single outlined object in a bar of bare glyphs - that box was most of why this strip
     read as assembled. The menu it opens is the product's own, and its rows carry what each
     multiple means on this timeframe. */
  const speed = el('button', 'rb-btn rb-speed');
  speed.type = 'button';
  const speedVal = el('span', 'rb-speed-val');
  speed.append(speedVal, lucide('chevronDown', 11));
  attachTip(speed, 'Playback speed', '', null, false);
  speed.addEventListener('click', () => {
    const r = speed.getBoundingClientRect();
    const barSec = Replay.barSeconds();
    showMenuAt(
      { x: r.left, above: r.top, minW: 168 },
      Replay.SPEEDS.map((v) => ({
        label: `${label(v)}<span class="rb-menu-rate">${rate(barSec / v)}</span>`,
        action: String(v),
        checked: v === Replay.speed(),
      })),
      (id) => Replay.setSpeed(Number(id), total()),
    );
  });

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

  /* WHERE THE PLAYHEAD ACTUALLY IS, bars and the fraction of the next one the clock has counted.
   *
   * The cursor is a whole number and steps once a bar; at any speed slower than a bar a second -
   * every honest speed on an hourly chart - that leaves the entire transport frozen between
   * steps, which is indistinguishable from a replay that is not running. The fraction is what
   * moves in the meantime. */
  const playhead = () => {
    const n = read().bars.length;
    if (n < 2) return 0;
    return Math.max(0, Math.min(1, (Replay.cursor() - 1 + Replay.subBar()) / (n - 1)));
  };

  /* And it is painted on the frame clock rather than on the tick, because between two bars there
     is no tick to paint on. Only the scrubber moves here - the chart is not redrawn for a
     fraction of a bar it is not being shown - so this costs one style write a frame while
     playing, and nothing at all when it is not. */
  let raf = 0;
  const creep = () => {
    raf = 0;
    if (!Replay.isOn() || !Replay.isPlaying()) return;
    if (!scrubbing) paintScrub(playhead());
    raf = requestAnimationFrame(creep);
  };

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
    speedVal.textContent = label(Replay.speed());
    if (!scrubbing) paintScrub(playhead());
    const b = bars[i - 1];
    /* The TIME first and the count after it, one step quieter: the bar he is standing on is the
       fact, and 2205 is the window's size. They used to run together in one grey line of the same
       weight, which reads as a debug print rather than a position. */
    pos.replaceChildren(
      el('b', 'rb-at', b ? stampAt(b.timeStart) : ''),
      el('span', 'rb-of', `${i} / ${bars.length}`),
    );
    if (Replay.isPlaying() && !raf) raf = requestAnimationFrame(creep);
  }

  return { el: bar, sync };
}
