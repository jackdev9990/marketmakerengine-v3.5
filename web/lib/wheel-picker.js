/* The wheel picker: an iOS UIPickerView for the two decisions a thumb makes most.
 *
 * The phone's symbol and period doors used to open lists - a grid of chips for the period, a
 * searchable sheet for the instrument. Both were legible, and both cost the same three gestures
 * no native phone surface asks for: find the row, reach it, tap it. A wheel collapses all three
 * into the one gesture phones invented for exactly this shape of question - drag, flick, let the
 * momentum carry it, and the answer stops under your finger. The spec is the Settings-app picker
 * crossed with TradingView's own phone period switcher:
 *
 * - a small glass panel CENTRED on the screen, not a bottom sheet - the chart stays visible
 *   around it, the backdrop is a low dim, and a tap outside dismisses;
 * - one vertical wheel per column; the item in the centre is the selection, full opacity and
 *   bold, and items fade, shrink and tilt back with distance from centre;
 * - drag to move, release to coast with momentum and friction (iOS's exponential decay), then a
 *   snap to the nearest row so the wheel can never rest between values;
 * - the list LOOPS: drag past the last item and the first arrives from the top, so the wheel
 *   reads as endless the way a real dial is;
 * - the app is told on every SETTLE - when the snap lands - so a value applies the moment it
 *   stops, the same commitment a chip press made, without a confirm button.
 *
 * 19o, THE CLOCK MODEL (owner's ask): a TAP on the chip opens the wheel and it STAYS up - no
 * transient auto-fade; the alarm picker is simply there until a tap outside dismisses it. The
 * chip mini drums and the second-surface forwarding are gone: the chip-level drum was the
 * cheap-looking, laggy part, and the chip's native gestures are restored to it. (19q gave the
 * chip its second surface back; 19s gave the chip its rest drum back.)
 *
 * - 19t, THE TWO BIRTHS: a tap-born wheel stays up (the clock model); a SCROLL-born one -
 * opened by the chip-scroll door - closes itself once the drum rests after the finger lifts.
 * The spec says `transient: true` and the wheel does the rest: arm on rest, disarm on touch,
 * 350ms linger, gone.
 *
 * It is a component, not a feature: it knows nothing about symbols or timeframes. The caller
 * hands in values, the current one, and an onSettle, and paints its own extras (a bar-type
 * segment, a link to the full picker) into the panel's footer.
 */

import { closeSheet, isSheetOpen } from './mobile-chrome.js';
import { pulse, armHapticClose } from './haptics.js';

const ROW = 44;          /* one value's height on the drum */
const VISIBLE = 5;       /* rows the window shows; the rest exist beyond the fade */
/* THE COAST IS UIScrollView's, numbers and all. decelerationRate .normal (0.998 per 60fps
   frame) decays velocity by exp(-dt/831ms) - a flick that leaves the thumb at v keeps a
   visible tail for about a second and a half. The barrel reads a touch brisker than a list,
   so the time-constant here is 700ms. What makes it feel native is not the decay itself but
   THE HANDOFF: the settle's time-constant is derived from distance/speed at the moment the
   coast ends, so the speed entering the settle equals the speed leaving the coast - one
   exponential, re-aimed at the row, never two animations glued together. */
const FRICTION = 700;    /* ms time-constant of the coast decay */
const SNAP_TAU_MIN = 80; /* the settle's own tau is derived at the handoff, clamped here... */
const SNAP_TAU_MAX = 300;/* ...and here */
const FLICK_CAP = 0.35;  /* rows/ms - a violent thumb saturates here rather than spinning forever */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let root = null;       /* the backdrop; the panel hangs off it */
let teardown = null;   /* the current wheel's global listeners (Escape), if any */

/* 20g, VIBRATION ONLY (owner: same tick as the close icon, on each option scrolled past -
 * and when told the wheel also clicked, he answered: no, only vibration). Two mechanisms, no
 * sound anywhere:

 * 1. THE ARMED RUNGS. Every option the drum draws carries the close icon's own armed switch
 *    (armHapticClose), so a touch on an option toggles it and iOS plays the SAME native
 *    selection tick the close icon plays - the one he can actually feel.
 * 2. THE CROSSING ASK. A toggle needs the user's own gesture; flipping a switch's state from
 *    inside the finger's own pointermove may still count as that gesture in WebKit, so the
 *    drum flips one hidden armed switch per rung crossed while the finger drags. If iOS plays
 *    the tick for the flip, the drag ticks per rung; if it does not, nothing fires and nothing
 *    breaks - the armed rungs remain the guarantee. Android keeps its own motor via pulse(). */
let tickLabel = null;
const tickNative = () => {
  /* Through the LABEL-ACTIVATION path, not a checked flip: WebKit plays the selection tick
   * inside the label's activation of its switch - the same path a close icon's tap takes -
   * so the crossing asks for a click on a hidden armed label from inside the finger's own
   * pointermove. If the gesture qualifies, the drag ticks per rung; if not, nothing fires
   * and the armed rungs (real labels, above) remain the guarantee. */
  if (!tickLabel) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.setAttribute('switch', '');
    box.tabIndex = -1;
    box.className = 'haptic-switch';
    box.setAttribute('aria-label', 'Haptic feedback');
    box.id = 'wp-haptic-x';
    tickLabel = document.createElement('label');
    tickLabel.setAttribute('for', 'wp-haptic-x');
    tickLabel.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;';
    tickLabel.appendChild(box);
    document.body.appendChild(tickLabel);
  }
  tickLabel.click();
};

let activeSpec = null; /* the open wheel's spec - onClose fires once, on any close */
let activeView = null; /* the open drum - the chip forwards its scroll into this (see wheelForward) */
let transient = false; /* 19t: a scroll-born wheel closes itself once the drum rests after the lift */
let idleTimer = 0;     /* the pending transient close */

export const isWheelOpen = () => !!root;

export function closeWheelPicker() {
  if (teardown) { teardown(); teardown = null; }
  clearTimeout(idleTimer);
  idleTimer = 0;
  transient = false;
  if (root) { root.remove(); root = null; }
  activeView = null;
  const spec = activeSpec;
  activeSpec = null;
  spec?.onClose?.();
}

/* THE SECOND SURFACE (back by owner ask, 19q). The bottom-bar chip forwards its own scroll here
   as synthetic pointer events on the open drum - one wheel, two pieces of glass. Only deltas
   matter, so the chip's clientY maps straight onto the drum's maths. */
export function wheelForward(type, clientY) {
  if (!activeView) return;
  activeView.dispatchEvent(new PointerEvent(type, { bubbles: false, clientY }));
}

/**
 * Open a centred wheel panel.
 *
 * @param {{
 *   title: string,
 *   values: string[],
 *   value?: string,
 *   onSettle: (value: string) => void,
 *   footer?: HTMLElement|null,
 * }} spec
 */
export function openWheelPicker(spec) {
  closeWheelPicker();
  /* One surface at a time, whichever grammar: a sheet under this panel would be two things to
     dismiss for one tap outside. */
  if (isSheetOpen()) closeSheet();

  const N = spec.values.length;
  if (!N) return;
  let start = spec.values.indexOf(spec.value ?? '');
  if (start < 0) start = 0;
  activeSpec = spec;
  transient = !!spec.transient;

  const back = el('div', 'wp-back');
  const panel = el('div', 'wp-panel');
  /* No header, no close button - the reference picker is bare: the value IS the chrome, a tap
     outside dismisses, and Escape still works for a desk that borrowed the phone layout. The
     title, when the caller still names one, survives only as the panel's accessible name. */
  panel.setAttribute('role', 'dialog');
  if (spec.title) panel.setAttribute('aria-label', spec.title);

  /* 19t, SCROLL-BORN CLOSES (owner: hold-scroll the chip, let go, the middle menu should go):
     a transient wheel - one born from the chip scroll - arms its own close on every drum rest
     and disarms on every new touch, so it only dies when the hand has truly left it alone.
     The 350ms linger lets the settled value be read before the panel goes. A tap-born wheel
     stays up until a tap outside, exactly as the clock model has it. */
  const view = drum({
    ...spec,
    onIdle: () => {
      spec.onIdle?.();
      if (!transient) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { idleTimer = 0; closeWheelPicker(); }, 350);
    },
  }, start);
  view.addEventListener('pointerdown', () => clearTimeout(idleTimer));
  panel.appendChild(view);
  activeView = view;

  if (spec.footer) {
    const foot = el('div', 'wp-foot');
    foot.appendChild(spec.footer);
    panel.appendChild(foot);
  }

  back.appendChild(panel);
  back.addEventListener('pointerdown', (e) => { if (e.target === back) closeWheelPicker(); });

/* THE DRUM. One continuous position `pos` in rows; item i sits `((i - pos) wrapped to half a
 * turn)` rows from the centre, so pos grows forever while the items it names wrap - that is the
 * whole infinite loop, with no cloning and no re-render, only a modulo. */
function drum(spec, startIndex) {
  const values = spec.values;
  const N = values.length;
  let pos = startIndex;          /* continuous; item i is centred when pos === i */
  let vel = 0;                   /* rows per ms, signed */
  let glideT = 200;              /* the active settle's time-constant - derived at the handoff */
  let mode = 'idle';             /* idle | drag | coast | snap */
  let raf = 0, lastT = 0, target = 0;
  let dragStartY = 0, dragStartX = 0, dragStartPos = 0, track = null, lastIndex = startIndex;
  let quiet = false;             /* one rest that must not fire onIdle - the sideways slip's */

  const view = el('div', 'wp-view');
  const band = el('div', 'wp-band');
  const items = values.map((v) => {
    /* A LABEL, NOT A DIV (20g2 fix - the owner's "NOPE"): the rung's own switch only toggles,
       and iOS only plays the selection tick, when the tap target is a real <label for=...>.
       A div with a for attribute is inert - the first cut armed divs and he felt nothing.
       Same lesson the watchlist delete plate and the mtab close crosses already carry. */
    const n = el('label', 'wp-item', spec.label ? spec.label(v) : v);
    /* A label full of text invites the iOS selection magnifier on a long press - the drum is
       a control, not copy. Inline, so this ships without a mobile.css stamp. */
    n.style.webkitUserSelect = 'none';
    n.style.webkitTouchCallout = 'none';
    if (spec.decorate) spec.decorate(n, v);   /* an icon, a dim suffix - the row's own furniture */
    /* 20g, THE OWNER'S OWN SPEC: "same vibration as we have on close icon ... on each option
       I scroll past". Every rung carries the close icon's armed switch, so a touch on an
       option toggles it and iOS plays the SAME native selection tick the close icon plays -
       the one he can actually feel. */
    armHapticClose(n);
    band.appendChild(n);
    return n;
  });
  const cursor = el('div', 'wp-cursor');
  view.appendChild(band);
  view.appendChild(cursor);

  const wrap = (r) => { r = ((r % N) + N) % N; return r > N / 2 ? r - N : r; };

  /* The SECOND SURFACE reads this: every frame the centre names a value, the owner's chip wears
     it - chip label and drum scroll in lockstep, one wheel in two places. Fired on index change
     only, so a coasting drum costs a textContent per rung, not per frame. onFrame hands the
     continuous position every frame, for a chip that wants to scroll WITH the drum. */
  let lastSyncIdx = startIndex;
  const sync = () => {
    const idx = ((Math.round(pos) % N) + N) % N;
    if (idx !== lastSyncIdx) {
      lastSyncIdx = idx;
      /* 20c, THE SELECTION TICK (owner: vibrate "on each option I scroll over, like the iOS
         Clock timer - 1 to 1, not 0.3 to 1"). iOS fires UISelectionFeedbackGenerator exactly
         here - once per RUNG the drum passes, not once per gesture and not on a timer - so the
         tick lives on the index change, where one crossing IS one tick by construction.
         20e, OWNER FELT NOTHING: 3ms is below what any phone motor can render - the codebase
         already knew 10 is inaudible on a lot of Android motors (see armHapticClose), and 15
         is the felt end of a selection tick. 20g, FELT NOTHING AGAIN: 15 was still on the shy
         side of a motor that has to spool up - 25ms is a tick a thumb believes, still one per
         rung. 20g, VIBRATION ONLY: the owner ruled the sound out - so the crossing asks the
         * native channel itself, flipping a hidden armed switch from inside the finger's own
         * pointermove (see tickNative above): if WebKit counts that as the user's gesture, the
         * drum ticks per rung while dragged on an iPhone too; if not, the armed rungs still
         * tick every touch, and Android's motor ticks every rung either way. */
      pulse(25);
      tickNative();      spec.onSync?.(values[idx]);
    }
    spec.onFrame?.(pos);
  };

  const paint = () => {
    const centre = view.clientHeight / 2;
    /* THE CYLINDER. Rows sit ON a drum, not on a line: the row `rel` steps from the centre is
       `rel * THETA` radians round the barrel, so its height is the ARC (R*sin) - neighbours
       barely move apart near the centre and the far rows bunch and flatten against the curve.
       The tilt is the tangent to that same curve, which is what makes a flick read as spin
       rather than a list sliding under a gradient. */
    const RADIUS = 132;      /* px - barrel radius */
    const THETA = 0.32;      /* rad per row (~18 deg) - how fast the barrel turns */
    for (let i = 0; i < N; i++) {
      const rel = wrap(i - pos);
      const n = items[i];
      if (Math.abs(rel) > VISIBLE / 2 + 1) {          /* beyond the fade - parked, not styled */
        if (n.style.display !== 'none') n.style.display = 'none';
        continue;
      }
      if (n.style.display === 'none') n.style.display = '';
      const ang = rel * THETA;
      const y = RADIUS * Math.sin(ang);               /* arc height, not rows * ROW */
      const d = Math.abs(ang);
      n.style.transform = 'translateY(' + (centre + y - ROW / 2).toFixed(2) + 'px)'
        + ' rotateX(' + (-ang * 57.29578).toFixed(2) + 'deg)'
        + ' scale(' + (1 - Math.min(0.16, d * 0.12)).toFixed(3) + ')';
      /* Ink falls off with the cosine of the turn - the natural dim of a surface curving away
         from the light, steeper than a linear fade and flat-zero at the mask. */
      const c = Math.cos(ang);
      n.style.opacity = (c * c * c).toFixed(3);
      n.classList.toggle('on', Math.abs(rel) < 0.5);
    }
    sync();
  };

  const settle = () => {
    const idx = ((Math.round(pos) % N) + N) % N;
    if (idx !== lastIndex) {
      lastIndex = idx;
      spec.onSettle(values[idx]);
    }
  };

  /* THE SETTLE, VELOCITY-CONTINUOUS. The coast decays speed exponentially; when it is slow
     enough to read as "arriving", the remaining motion is re-aimed at the row with a time
     constant T = distance/speed - the derivative of the decay at the switch is exactly the
     coast's speed, so there is no phase change to feel, one motion that happens to end
     precisely on a row. (This is what UIScrollView does on a snapping surface.) */
  const startSnap = () => {
    mode = 'snap';
    target = Math.round(pos + vel * 350);   /* the last momentum picks the row it was passing */
    const speed = Math.max(Math.abs(vel), 0.02);
    glideT = Math.min(SNAP_TAU_MAX, Math.max(SNAP_TAU_MIN, Math.abs(target - pos) / speed));
  };

  const step = (t) => {
    const dt = Math.min(48, t - lastT || 16);
    lastT = t;
    if (mode === 'coast') {
      pos += vel * dt;
      vel *= Math.exp(-dt / FRICTION);
      if (Math.abs(vel) < 0.02) startSnap();
      else raf = requestAnimationFrame(step);
    } else if (mode === 'snap') {
      pos += (target - pos) * (1 - Math.exp(-dt / glideT));
      if (Math.abs(target - pos) < 0.004) {
        pos = target;
        paint();
        mode = 'idle';
        settle();
        /* the quiet rest (a sideways slip's glide-home) announces nothing - a transient
           wheel must not read a slip as "the hand has left it alone" and close */
        if (quiet) quiet = false;
        else spec.onIdle?.();   /* the drum is at rest */
        return;
      }
      raf = requestAnimationFrame(step);
    } else {
      return;
    }
    paint();
  };

  const spin = () => {
    cancelAnimationFrame(raf);
    lastT = performance.now();
    raf = requestAnimationFrame(step);
  };

  view.addEventListener('pointerdown', (e) => {
    /* 20g: CAPTURE ON TRAVEL, NOT ON TOUCH. Capturing here stole every tap from the armed
       rungs - the pointerup was retargeted to the view, the rung's switch never toggled, and
       the native tick never played. The pointer is captured the moment the finger actually
       TRAVELS (see pointermove), which is the only moment the drum needs the steal. */
    cancelAnimationFrame(raf);
    mode = 'drag';
    dragStartY = e.clientY;
    dragStartX = e.clientX;
    dragStartPos = pos;
    track = [{ t: performance.now(), y: e.clientY }];
  });

  view.addEventListener('pointermove', (e) => {
    if (mode !== 'drag') return;
    if (Math.abs(e.clientY - dragStartY) > 4 || Math.abs(e.clientX - dragStartX) > 4) {
      try { view.setPointerCapture(e.pointerId); } catch { /* drag works unaptured */ }
    }
    pos = dragStartPos - (e.clientY - dragStartY) / ROW;
    const now = performance.now();
    track.push({ t: now, y: e.clientY });
    while (track.length > 2 && now - track[0].t > 90) track.shift();
    paint();
  });

  const endDrag = (e) => {
    if (mode !== 'drag') return;
    mode = 'idle';
    const dy = Math.abs(e.clientY - dragStartY);
    const dx = Math.abs(e.clientX - dragStartX);
    if (dy < 6 && dx > 6 && dx > dy * 2) {
      /* A SIDEWAYS SLIDE IS NOBODY'S GESTURE (owner 19y: "move left to right, which I shouldn't
         be able to"). The drum only turns on vertical travel, so a horizontal slip used to fall
         through to the tap path - and a tap RESTS the drum, which closed a transient wheel under
         a thumb that was only slipping. Now it glides back to the nearest rung QUIETLY: no
         tap-to-centre, no rest announcement, the wheel stays exactly as it was. */
      target = Math.round(pos);
      glideT = SNAP_TAU_MIN;
      mode = 'snap';
      quiet = true;
      spin();
      return;
    }
    if (dy < 6) {
      /* A TAP ON A ROW is a request to centre it: spin the shortest way round the drum. closest()
        because a decorated row carries children - the tap may land on the icon, not the row. */
      const hit = e.target instanceof Element ? e.target.closest('.wp-item') : e.target;
      const idx = items.indexOf(hit);
      if (idx >= 0) {
        target = Math.round(pos + wrap(idx - pos));
        /* A tap has no velocity to continue - the settle time grows with the distance, the way
           the clock's own picker eases a tapped row in from further up the drum. */
        glideT = Math.min(SNAP_TAU_MAX, Math.max(SNAP_TAU_MIN, Math.abs(target - pos) * 90));
        mode = 'snap';          /* set directly - startSnap() would re-target the current row */
        spin();
        return;
      }
      settle();
      spec.onIdle?.();     /* a lift with nowhere to go is still a rest - the wheel may go */
      return;
    }
    /* Velocity off the last ~90ms of travel - a flick is a statement about momentum, not
       position, and averaging the whole drag would bury it under the slow start. */
    vel = 0;
    if (track.length >= 2) {
      const a = track[0], b = track[track.length - 1];
      const dt = b.t - a.t;
      if (dt > 0) vel = -(b.y - a.y) / dt / ROW;
    }
    vel = Math.max(-FLICK_CAP, Math.min(FLICK_CAP, vel));
    if (Math.abs(vel) > 0.02) {
      mode = 'coast';
    } else {
      startSnap();
    }
    spin();
  };

  view.addEventListener('pointerup', endDrag);
  view.addEventListener('pointercancel', endDrag);

  /* First paint belongs to the NEXT frame, after the panel is in the document: the drum centres
     on view.clientHeight, which is zero until then, and a paint against zero would scatter the
     rows above the viewport for a frame. */
  requestAnimationFrame(paint);
  return view;
}
  document.body.appendChild(back);
  root = back;

  const onKey = (e) => { if (e.key === 'Escape') closeWheelPicker(); };
  document.addEventListener('keydown', onKey);
  teardown = () => {
    document.removeEventListener('keydown', onKey);
    teardown = null;
  };
}