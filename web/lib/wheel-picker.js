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
 * - 20i, THE OS SCROLLER (owner: "not as smooth as theirs"): the hand-rolled coast/snap is
 *   gone - the strip is a real overflow scroller with scroll-snap detents, so the momentum
 *   and the refresh rate are the phone's own, and the cylinder is painted on top of
 *   scrollTop. Drag/flick vibration on iOS remains impossible (no web API fires mid-gesture;
 *   Apple gives web pages vibration only for real taps on controls).
 * - 21g, THE TICKS ARE BACK (the owner reversed 20q: "each click i go through in the scroll
 *   wheel" should buzz, "take the one from the close icon and put it in"). Two halves, by
 *   platform: ANDROID gets a short pulse on every rung crossing - navigator.vibrate works
 *   mid-scroll, so a flick ticks through every value it passes. IPHONE gets the close-icon
 *   mechanism on every rung (armHapticClose): a tap ticks, because a tap is a real touch on
 *   the armed switch. A DRAG still cannot tick on iOS - no API exists for it; that is the
 *   same wall 20i documented, not a choice.
 *
 * It is a component, not a feature: it knows nothing about symbols or timeframes. The caller
 * hands in values, the current one, and an onSettle, and paints its own extras (a bar-type
 * segment, a link to the full picker) into the panel's footer.
 */

import { closeSheet, isSheetOpen } from './mobile-chrome.js';
import { pulse, armHapticClose } from './haptics.js';

const ROW = 44;          /* one value's height on the drum */
const VIEW_H = 238;      /* .wp-view's height - five-ish rows behind the fade */
const PAD = 97;          /* (VIEW_H - ROW) / 2, band padding - row 0 can reach the centre */
const RADIUS = 132;      /* px - barrel radius, the cylinder's curvature */
const THETA = 0.32;      /* rad per row (~18 deg) - how fast the barrel turns */
/* 20i, THE BARREL IS THE OS SCROLLER. Everything here used to be hand-tuned dynamics - a coast
   decaying at exp(-dt/700ms) re-aimed into a velocity-continuous snap - because the drum was a
   JS painting and nothing native could move it. Now the strip IS a scroller (overflow +
   scroll-snap mandatory), so the momentum, the detents and the refresh rate are the phone's
   own - the exact physics of the pickers the owner compares it to. What survives are the
   cylinder's GEOMETRY constants, painted on top of whatever scrollTop says. */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let root = null;       /* the backdrop; the panel hangs off it */
let teardown = null;   /* the current wheel's global listeners (Escape), if any */

let tickLabel = null;
/* 21g: THE TICKS ARE BACK - 20q's silence reversed by the owner's own ask. The rungs are armed
   haptic labels again (below), so an iPhone tick fires per TAP the way the close icon ticks;
   Android additionally buzzes on every rung crossing in styleDrum, drags included. */

let activeSpec = null; /* the open wheel's spec - onClose fires once, on any close */
let activeView = null; /* the open drum - the chip forwards its scroll into this (see wheelForward) */
let transient = false; /* 19t: a scroll-born wheel closes itself once the drum rests after the lift */
let idleTimer = 0;     /* the pending transient close */
let drumKill = null;   /* the open drum's own timers - cancelled on close */

export const isWheelOpen = () => !!root;

export function closeWheelPicker() {
  if (teardown) { teardown(); teardown = null; }
  if (drumKill) { drumKill(); drumKill = null; }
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

/* THE DRUM, 20i, ON THE OS SCROLLER. The 19o-20g drum was a JS world: pointermove wrote a
 * continuous position, a rAF loop painted it, coast and snap were hand-rolled exponentials.
 * It read right and still topped out at the rate pointer events arrive - 60Hz on an iPhone,
 * ProMotion included - while the pickers the owner compares it to scroll in the OS compositor
 * at the screen's full rate, with Apple's own momentum. So the barrel is the scroller now:
 * the strip of rungs is real content in an overflow view, scroll-snap mandatory supplies the
 * detents, and the cylinder - the arc's pull, the tilt, the cosine ink - is painted ON TOP of
 * whatever scrollTop says. Layout is the drum's position; style is only its costume.
 *
 * The loop is a strip: small drums lay their values down REPEAT times (headroom sized so a
 * violent flick can never see a copy seam) and re-anchor to the middle copy at every rest -
 * the copies are identical, so the shift is invisible. A catalogue (N > 60) does not loop;
 * it scrolls like the list it is. */
function drum(spec, startIndex) {
  const values = spec.values;
  const N = values.length;
  const LOOP = N <= 60;
  const REPEAT = LOOP ? Math.ceil(520 / N) : 1;   /* >= ~1s of violent flick of headroom */
  const ANCHOR = LOOP ? Math.floor(REPEAT / 2) : 0;
  const rows = REPEAT * N;

  let raf = 0, glideT = 200, targetTop = 0;
  let settleT = 0;
  let virgin = true;             /* the open-positioning scroll is not the user's */
  let touching = false;          /* a trusted finger is on the drum */
  let fwd = null;                /* the chip's forwarded drag: { lastY } */
  let lastIndex = startIndex, lastSyncIdx = startIndex, lastOn = null;

  const view = el('div', 'wp-view');
  const band = el('div', 'wp-band');
  const items = [];
  for (let c = 0; c < REPEAT; c++) {
    for (const v of values) {
      /* A LABEL, NOT A DIV (20g2 fix - the owner's "NOPE"): the rung's own switch only toggles,
         and iOS only plays the selection tick, when the tap target is a real <label for=...>.
         A div with a for attribute is inert - the first cut armed divs and he felt nothing.
         Same lesson the watchlist delete plate and the mtab close crosses already carry. */
      const n = el('label', 'wp-item', spec.label ? spec.label(v) : v);
      /* A label full of text invites the iOS selection magnifier on a long press - the drum is
         a control, not copy. Inline, so this ships without a mobile.css stamp. */
      n.style.webkitUserSelect = 'none';
      n.style.webkitTouchCallout = 'none';
      if (spec.decorate) spec.decorate(n, v);  /* an icon, a dim suffix - the row's own furniture */
      /* THE CLOSE ICON'S VIBRATION, ON EVERY RUNG (21g): the hidden switch + label pair is the
         one haptic an iPhone web page can fire - the native selection tick behind a real touch
         on the control. Arming after decorate, so the decoration's children get the
         pointer-events:none that keeps the touch landing on the label itself. Android ticks
         off the same change through pulse(18); iOS does the rest natively. */
      armHapticClose(n);
      band.appendChild(n);
      items.push(n);
    }
  }
  const frame = el('div', 'wp-frame');   /* the surface: scroller + unmasked centre marker */
  const cursor = el('div', 'wp-cursor');
  view.appendChild(band);
  frame.appendChild(view);
  frame.appendChild(cursor);

  /* The strip's geometry: PAD of band padding puts row i's centre at content y = 119 + i*ROW,
     so row i is centred at scrollTop = i*ROW exactly and the continuous position at the
     crosshair reads straight off scrollTop. (PAD = (VIEW_H - ROW) / 2 is what cancels it.) */
  const topOf = (i) => i * ROW;
  const posAt = () => view.scrollTop / ROW;
  const wrapIdx = (i) => ((i % N) + N) % N;

  /* The SECOND SURFACE reads this: as the strip moves, the owner's chip wears the crosshair -
     chip label and drum scroll in lockstep, one wheel in two places. onSync fires on index
     change only, so a coasting drum costs a textContent per rung; onFrame hands the continuous
     position every scroll tick, for a chip that wants to scroll WITH the drum. (The position
     is anchor-relative - the strip's absolute row minus the live copy - but the chip only ever
     mods and fractions it, so the anchor is invisible to it.) The crossing still asks the
drum scroll; 20q removed the per-rung ticks this paragraph once described. */
  const sync = (pos) => {
    const idx = wrapIdx(Math.round(pos));
    if (idx !== lastSyncIdx) {
      lastSyncIdx = idx;
      spec.onSync?.(values[idx]);
    }
    spec.onFrame?.(pos - ANCHOR * N);
  };

  /* THE CYLINDER, PAINTED ON TOP. Layout already places each rung; style bends it round the
     barrel: the arc's pull toward the centre band (R*(sin-theta) - zero at the crosshair,
     ~19px by the third row), the tangent tilt, the scale, and ink falling off with the cosine
     cubed. Styled from scroll events - the MOTION is the OS's at its full rate; the costume
     trails at the event rate, which on a surface this dark reads as motion blur, not lag. */
  const styleDrum = () => {
    const centre = posAt();
    const base = Math.round(centre);
    for (let a = base - 4; a <= base + 4; a++) {
      if (a < 0 || a >= rows) continue;
      const n = items[a];
      const rel = Math.max(-3, Math.min(3, a - centre));
      const ang = rel * THETA;
      const pull = RADIUS * (Math.sin(ang) - rel * THETA);
      /* 20m: perspective rides EACH rung - a perspective on .wp-view itself made the scroller a
         3D rendering context, and iOS pays its native momentum for that. */
      n.style.transform = 'perspective(620px) translateY(' + pull.toFixed(1) + 'px)'
        + ' rotateX(' + (-ang * 57.29578).toFixed(1) + 'deg)'
        + ' scale(' + (1 - Math.min(0.16, Math.abs(ang) * 0.12)).toFixed(3) + ')';
      const c = Math.cos(ang);
      n.style.opacity = (c * c * c).toFixed(3);
    }
    const on = items[base] || null;
    if (on !== lastOn) {
      lastOn?.classList.remove('on');
      on?.classList.add('on');
      lastOn = on;
      /* THE CLICK-WHEEL TICK (21g, Android half): one short buzz per rung crossing, drag or
         flick or glide. navigator.vibrate replays mid-scroll on Android, so a flick through
         ten values ticks ten times - the "each click" feel he asked back. iOS ignores this
         call silently (no navigator.vibrate); its tick lives on the rungs' armed taps. */
      pulse(10);
    }
  };

  const settle = () => {
    const idx = wrapIdx(Math.round(posAt()));
    if (idx !== lastIndex) {
      lastIndex = idx;
      spec.onSettle(values[idx]);
    }
  };

  /* THE LOOP'S RE-ANCHOR. At every rest the strip slides silently back so the crosshair sits
     over the middle copy - identical rows, so nothing is seen - and the next flick has its
     full headroom again. Never during momentum: a scrollTop write mid-deceleration cancels
     the glide, and that would be felt. */
  const reAnchor = () => {
    if (!LOOP) return;
    const copy = Math.min(REPEAT - 1, Math.max(0, Math.floor(posAt() / N)));
    if (copy === ANCHOR) return;
    view.scrollTop += (ANCHOR - copy) * N * ROW;
    styleDrum();
  };

  /* A REST is the scroll going quiet for 90ms with no finger down and no forwarded drag - the
     debounce that replaces the old snap's completion callback. Rest means settle, re-anchor,
     and (the transient wheels' clock) idle. */
  const armSettle = () => {
    if (touching || fwd || virgin) return;
    clearTimeout(settleT);
    settleT = setTimeout(() => {
      /* Heal any snap shortfall first: a forwarded (second-surface) drag ends on a programmatic
         scroll, and programmatic scrolls do not always re-engage the detents. Rounded here, the
         crosshair is ALWAYS on a rung at rest; the healing write's own scroll event just re-arms
         one more idle rest, which the transient clock treats as the same rest. */
      const snapTop = Math.round(posAt()) * ROW;
      if (view.scrollTop !== snapTop) { view.scrollTop = snapTop; styleDrum(); }
      settle();
      reAnchor();
      spec.onIdle?.();
    }, 90);
  };
  /* A TAP ON A ROW is a request to centre it: an eased write of scrollTop, the old snap's tau
     grown with distance so a tapped neighbour glides in like the clock's own picker. Each
     write fires scroll, which re-arms the settle - the rest machinery needs no special case. */
  const glide = (absIdx) => {
    cancelAnimationFrame(raf);
    targetTop = topOf(absIdx);
    const from = view.scrollTop;
    glideT = Math.min(300, Math.max(80, Math.abs(targetTop - from) / ROW * 90));
    const t0 = performance.now();
    const step = (t) => {
      const k = 1 - Math.exp(-(t - t0) / glideT);
      view.scrollTop = from + (targetTop - from) * k;
      if (Math.abs(targetTop - view.scrollTop) < 0.5) {
        view.scrollTop = targetTop;
        styleDrum();
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };

  /* TRUSTED vs FORWARDED. A real finger: mark it, so the rest waits for the lift. The chip's
     second surface (wheelForward) arrives as synthetic pointer events - untrusted - and drags
     the strip by writing scrollTop, since a synthetic gesture moves no native scroller. */
  frame.addEventListener('pointerdown', (e) => {
    virgin = false;
    clearTimeout(settleT);
    cancelAnimationFrame(raf);
    if (e.isTrusted) { touching = true; return; }
    /* 20q, THE DETENTS SUSPEND THEMSELVES FOR THE CHIP: with scroll-snap mandatory live,
       Chrome re-snapped every small programmatic write straight back to the rung it started
       on - a thumb's few-px-per-frame travel never crossed a detent, so a slow drag on the
       chip did not move the drum AT ALL and only a hard flick did ("i cant scroll it easily,
       its hard to engage it"). Detents off for the forwarded drag, the strip follows the
       finger 1:1; the lift restores them and the rest's own healing write lands the nearest
       rung. A real finger on the drum keeps the native detents - the OS owns that gesture. */
    view.style.scrollSnapType = 'none';
    fwd = { lastY: e.clientY };
  });
  frame.addEventListener('pointermove', (e) => {
    if (!fwd || e.isTrusted) return;
    const dy = e.clientY - fwd.lastY;
    fwd.lastY = e.clientY;
    view.scrollTop -= dy;
  });
  const lift = (e) => {
    if (e.isTrusted) {
      if (!touching) return;
      touching = false;
      armSettle();
      return;
    }
    if (!fwd) return;
    fwd = null;
    view.style.scrollSnapType = '';
    armSettle();
  };
  frame.addEventListener('pointerup', lift);
  frame.addEventListener('pointercancel', lift);

  /* The OS scroller owns drags now (touch-action: pan-y); the drum only answers TAPS - a click
     on a rung centres it, shortest way */
  frame.addEventListener('click', (e) => {
    const hit = e.target instanceof Element ? e.target.closest('.wp-item') : null;
    if (!hit) return;
    const a = items.indexOf(hit);
    if (a < 0) return;
    clearTimeout(settleT);
    glide(a);
  });

  view.addEventListener('scroll', () => {
    if (virgin) { virgin = false; styleDrum(); return; }
    styleDrum();
    sync(posAt());
    armSettle();
  }, { passive: true });

  /* First paint belongs to the NEXT frame, after the panel is in the document: scrollTop cannot
     be set on an unmounted scroller, and the strip must open with the current value centred,
     not with copy zero at the top. The positioning scroll event is swallowed by the virgin
     flag - a rest that happens before the hand arrived would close a transient wheel. */
  requestAnimationFrame(() => {
    view.scrollTop = topOf(ANCHOR * N + startIndex);
    styleDrum();
    spec.onFrame?.(posAt() - ANCHOR * N);
  });
  drumKill = () => { clearTimeout(settleT); cancelAnimationFrame(raf); };
  return frame;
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